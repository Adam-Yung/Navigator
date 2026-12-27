import { buildComboString, logicalLetter } from '../../shared/keys';
import type { Settings } from '../../shared/types';
import { activateElement, linkHref } from '../activate';
import { cancelAltHoldTimer } from '../alt-hold-helper';
import { hide as hideAura, transitionTo } from '../aura-ring';
import { revealElement } from '../hover-manager';
import { announce, showToast } from '../indicator';
import { registerKeyHandler, registerKeyupHandler, suppressTyping } from '../key-handler';
import { releaseMode, requestMode } from '../mode-manager';
import { deepActiveElement } from '../typing';
import { assignLabels } from './labels';
import { fold, type Match, matchWords } from './match';
import { boostFor, labelFor, learnedFor, loadLensMemory, recordPick } from './memory';
import { collectTargets, type Target } from './targets';
import {
  destroyLensView,
  flashLensView,
  hideLensView,
  initLensView,
  renderLensView,
  type Verb,
  type ViewItem,
} from './view';

// The Lens: press the picker key, then type what you see. Letters that continue a target's name narrow the
// matches; any other letter is a label and picks. Spec and rationale: docs/features/lens.md, docs/decisions/lens.md.

const VERB_ORDER: Verb[] = ['open', 'tab', 'copy', 'hover'];
const LEARNED_BONUS = 100;
const OFF_SCREEN_PENALTY = 40;
// A unique match fires by itself only once the query is this long: one letter is too easy to hit by accident.
const AUTO_PICK_MIN_QUERY = 2;
// After an automatic pick the user may still be finishing the word: those keys must not reach the page.
const TYPEAHEAD_GUARD_MS = 400;
const KEEP_OPEN_RESCAN_MS = 160;
const RING_LINGER_MS = 500;
const QUERY_CHAR = /^[\p{L}\p{N}]$/u;
const MODIFIER_KEYS = new Set(['Shift', 'Alt', 'Control', 'Meta', 'AltGraph', 'CapsLock']);

interface Entry {
  target: Target;
  label: string;
}

let settings: Settings | null = null;
let active = false;
let verb: Verb = 'open';
let query = '';
// First key of a two-key label, once pressed.
let pending = '';
let labelsOnly = false;
let targets: Target[] = [];
let entries: Entry[] = [];
let primary = -1;
// True while that modifier of the opening chord is still down: letters typed in that time are typing, not shortcuts.
let altLatched = false;
let ctrlLatched = false;
let focusBefore: HTMLElement | null = null;
let fresh = false;
let rescanFrame = 0;
let rescanTimer: ReturnType<typeof setTimeout> | null = null;
let ringTimer: ReturnType<typeof setTimeout> | null = null;
let unregister: (() => void)[] = [];
// Labels handed out on this page, so a target keeps its label between keystrokes and between openings.
let sessionLabels = new WeakMap<HTMLElement, string>();

export function initLens(initialSettings: Settings): void {
  settings = initialSettings;
  initLensView();
  loadLensMemory(location.host).catch(() => {});
  unregister = [registerKeyHandler(handleKey, { mode: 'picker' }), registerKeyupHandler(handleKeyup)];
}

export function updateLensSettings(newSettings: Settings): void {
  settings = newSettings;
}

export function isLensActive(): boolean {
  return active;
}

export function deactivateLens(): void {
  if (active) close(false);
}

export function destroyLens(): void {
  deactivateLens();
  for (const off of unregister) off();
  unregister = [];
  destroyLensView();
  sessionLabels = new WeakMap();
}

// === Matching and ranking ===

// A name the page does not show is known to the user only from its caption, which starts at its first word:
// matching it from a later word would light up targets for letters the user cannot see.
function matchTarget(target: Target, q: string): Match | null {
  return matchWords(target.words, q, target.name.shown ? undefined : 1);
}

interface Ranked {
  target: Target;
  score: number;
}

function rankMatches(q: string): { ranked: Ranked[]; blocked: string } {
  const learned = learnedFor(q);
  const blocked = new Set<string>();
  const ranked: Ranked[] = [];
  for (const target of targets) {
    const m = matchTarget(target, q);
    if (!m) continue;
    for (const ch of m.next) blocked.add(ch);
    const known = target.stable ? boostFor(target.key) + (target.key === learned ? LEARNED_BONUS : 0) : 0;
    ranked.push({ target, score: m.cost - known + (target.onScreen ? 0 : OFF_SCREEN_PENALTY) });
  }
  ranked.sort((a, b) => a.score - b.score || a.target.order - b.target.order);
  return { ranked, blocked: [...blocked].join('') };
}

function rankEverything(): Ranked[] {
  const visible = targets.filter((t) => t.onScreen);
  const ranked = visible.map((target) => ({ target, score: target.stable ? -boostFor(target.key) : 0 }));
  return ranked.sort((a, b) => a.score - b.score || a.target.order - b.target.order);
}

function preferredLabel(target: Target): string | undefined {
  return sessionLabels.get(target.el) ?? (target.stable ? labelFor(target.key) : undefined);
}

function label(ranked: Ranked[], blocked: string): Entry[] {
  const alphabet = fold(settings?.hintChars || 'asdfghjklqwertyuiopzxcvbnm');
  const labels = assignLabels({ alphabet, blocked, prefer: ranked.map((r) => preferredLabel(r.target)) });
  return ranked.map((r, i) => {
    if (labels[i]) sessionLabels.set(r.target.el, labels[i]);
    return { target: r.target, label: labels[i] };
  });
}

function recompute(): void {
  if (labelsOnly) entries = label(rankEverything(), '');
  else if (!query) entries = [];
  else {
    const { ranked, blocked } = rankMatches(query);
    entries = label(ranked, blocked);
  }
  primary = query && entries.length > 0 ? 0 : -1;
  render();
}

// === Rendering ===

function viewItem(entry: Entry, index: number): ViewItem {
  const state = index === primary ? 'primary' : 'match';
  return { target: entry.target, label: entry.label, state, typed: pending.length };
}

function idleItems(): ViewItem[] {
  return targets.filter((t) => t.onScreen).map((target) => ({ target, label: '', state: 'idle' as const, typed: 0 }));
}

function render(): void {
  const waiting = !labelsOnly && !query;
  const shown = entries.map(viewItem).filter((item) => !pending || item.label.startsWith(pending));
  renderLensView({
    items: waiting ? idleItems() : shown.filter((i) => i.target.onScreen),
    away: shown.filter((i) => !i.target.onScreen),
    query,
    verb,
    labelsOnly,
    matchCount: entries.length,
    fresh,
  });
  fresh = false;
}

function rescan(): void {
  targets = collectTargets();
  recompute();
}

function scheduleRescan(): void {
  if (!active || rescanFrame) return;
  rescanFrame = requestAnimationFrame(() => {
    rescanFrame = 0;
    if (active) rescan();
  });
}

// === Open and close ===

function open(startVerb: Verb, chord: KeyboardEvent): void {
  if (!settings) return;
  cancelAltHoldTimer();
  if (ringTimer) clearTimeout(ringTimer);
  hideAura();
  const focused = deepActiveElement() as HTMLElement | null;
  focusBefore = focused && focused !== document.body ? focused : null;
  focusBefore?.blur();

  active = true;
  verb = startVerb;
  query = '';
  pending = '';
  labelsOnly = settings.lensStartMode === 'labels';
  altLatched = chord.altKey;
  ctrlLatched = chord.ctrlKey;
  fresh = true;
  requestMode('picker', () => close(false));
  window.addEventListener('scroll', scheduleRescan, { capture: true, passive: true });
  window.addEventListener('resize', scheduleRescan, { passive: true });
  rescan();
  announce('Lens open: type the name of what you want, or press a label');
}

function close(restoreFocus: boolean): void {
  active = false;
  window.removeEventListener('scroll', scheduleRescan, { capture: true });
  window.removeEventListener('resize', scheduleRescan);
  if (rescanFrame) cancelAnimationFrame(rescanFrame);
  if (rescanTimer) clearTimeout(rescanTimer);
  rescanFrame = 0;
  rescanTimer = null;
  targets = [];
  entries = [];
  query = '';
  pending = '';
  hideLensView();
  releaseMode('picker');
  if (restoreFocus && focusBefore?.isConnected) focusBefore.focus({ preventScroll: true });
  focusBefore = null;
}

// === Acting on a target ===

function showRing(el: HTMLElement): void {
  const rect = el.getBoundingClientRect();
  transitionTo({ el, rect, cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2 });
  if (ringTimer) clearTimeout(ringTimer);
  ringTimer = setTimeout(() => {
    ringTimer = null;
    hideAura();
  }, RING_LINGER_MS);
}

function copyTarget(target: Target): void {
  const href = linkHref(target.el);
  const text = href || (target.el as HTMLInputElement).value || target.name.text;
  navigator.clipboard
    .writeText(text)
    .then(() => showToast(href ? 'Link copied' : 'Text copied', 1500, 'success'))
    .catch(() => showToast('Copy failed', 1500, 'error'));
}

function perform(target: Target, keepOpen: boolean): void {
  const { el } = target;
  if (!target.onScreen)
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' as ScrollBehavior });
  if (verb === 'copy') copyTarget(target);
  else if (verb === 'hover') revealElement(el);
  else if (verb === 'tab') activateElement(el, keepOpen ? 'background-tab' : 'tab');
  else activateElement(el, 'here');
}

function pick(entry: Entry, keepOpen: boolean): void {
  const { target } = entry;
  if (target.stable) recordPick({ key: target.key, label: entry.label || undefined, query });
  if (!keepOpen) {
    close(false);
    perform(target, false);
    if (target.el.isConnected) showRing(target.el);
    return;
  }
  perform(target, true);
  query = '';
  pending = '';
  // The page reacts to the click (a menu opens, a row is checked): look again once it has.
  rescanTimer = setTimeout(() => {
    rescanTimer = null;
    if (active) rescan();
  }, KEEP_OPEN_RESCAN_MS);
  recompute();
}

// === Keys ===

// The character a key stands for. Normally what the layout types (so "é" or "ф" work as they read on the page);
// the physical key when Alt is down (macOS Option rewrites e.key) or the user asked for physical keys.
function typedChar(e: KeyboardEvent): string | null {
  if (!e.altKey && !settings?.usePhysicalKeys) {
    const ch = fold(e.key);
    return QUERY_CHAR.test(ch) ? ch : null;
  }
  const digit = /^Digit([0-9])$/.exec(e.code);
  return logicalLetter(e, true) || (digit ? digit[1] : null);
}

function extendsQuery(ch: string): boolean {
  if (labelsOnly) return false;
  const next = query + ch;
  return targets.some((t) => matchTarget(t, next) !== null);
}

function autoPick(): boolean {
  if (!settings?.lensAutoActivate || query.length < AUTO_PICK_MIN_QUERY || entries.length !== 1) return false;
  if (!entries[0].target.onScreen) return false;
  suppressTyping(TYPEAHEAD_GUARD_MS);
  pick(entries[0], false);
  return true;
}

function pressLabel(ch: string, keepOpen: boolean): boolean {
  const wanted = pending + ch;
  const exact = entries.find((entry) => entry.label === wanted);
  if (exact) {
    pick(exact, keepOpen);
    return true;
  }
  if (pending || !entries.some((entry) => entry.label.startsWith(wanted))) return false;
  pending = wanted;
  render();
  return true;
}

// Returns false for keys that are neither text nor a label (F5, PageDown): those go on to the page.
function handleTyping(e: KeyboardEvent): boolean {
  const typed = typedChar(e);
  // Labels are Latin letters: on a Cyrillic or Greek layout the key's position stands for its label.
  const positional = logicalLetter(e, true);
  if (!typed && !positional) return e.key.length === 1;
  if (typed && !pending && extendsQuery(typed)) {
    query += typed;
    recompute();
    autoPick();
    return true;
  }
  for (const ch of new Set([typed, positional])) {
    if (ch && pressLabel(ch, e.shiftKey)) return true;
  }
  pending = '';
  flashLensView();
  render();
  return true;
}

function erase(): void {
  if (pending) pending = '';
  else query = query.slice(0, -1);
  recompute();
}

function movePrimary(delta: number): void {
  if (entries.length === 0) return;
  primary = (primary + delta + entries.length) % entries.length;
  render();
}

function cycleVerb(delta: number): void {
  verb = VERB_ORDER[(VERB_ORDER.indexOf(verb) + delta + VERB_ORDER.length) % VERB_ORDER.length];
  render();
}

function toggleLabelsOnly(): void {
  labelsOnly = !labelsOnly;
  query = '';
  pending = '';
  recompute();
}

function confirm(keepOpen: boolean): void {
  const entry = entries[primary];
  if (entry) pick(entry, keepOpen);
  else flashLensView();
}

const COMMANDS: Record<string, (e: KeyboardEvent) => void> = {
  Escape: () => close(true),
  Enter: (e) => confirm(e.shiftKey),
  Backspace: erase,
  Tab: (e) => cycleVerb(e.shiftKey ? -1 : 1),
  ArrowDown: () => movePrimary(1),
  ArrowUp: () => movePrimary(-1),
  ArrowRight: () => movePrimary(1),
  ArrowLeft: () => movePrimary(-1),
};

function handleSpace(): void {
  if (!query && !pending) toggleLabelsOnly();
}

// Alt and Ctrl shortcuts (scrolling, other modes) keep working with the Lens open, except while the modifier of the
// opening chord is still held: a fast typist's first letter arrives before it is released.
function passesThrough(e: KeyboardEvent): boolean {
  return e.metaKey || (e.ctrlKey && !ctrlLatched) || (e.altKey && !altLatched);
}

function handleActiveKey(e: KeyboardEvent): boolean {
  if (MODIFIER_KEYS.has(e.key)) return true;
  const combo = buildComboString(e);
  if (combo === settings?.keybindings.picker) {
    if (!e.repeat) toggleLabelsOnly();
    return true;
  }
  if (passesThrough(e)) return false;
  const command = COMMANDS[e.key];
  if (command) command(e);
  else if (e.code === 'Space') handleSpace();
  else return handleTyping(e);
  return true;
}

function handleKey(e: KeyboardEvent): boolean {
  if (!settings) return false;
  if (active) return handleActiveKey(e);
  const combo = buildComboString(e);
  if (combo === settings.keybindings.picker) open('open', e);
  else if (combo === settings.keybindings.pickerNewTab) open('tab', e);
  else return false;
  return true;
}

function handleKeyup(e: KeyboardEvent): void {
  if (e.key === 'Alt') altLatched = false;
  if (e.key === 'Control') ctrlLatched = false;
}
