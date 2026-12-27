import { NAV_SELECTORS } from '../shared/constants';
import { slotLabel } from '../shared/quick-pick-record';
import { activateElement } from './activate';
import { type ElementKey, elementKeys } from './element-key';
import { queryAllTargets, scanVisibleElements } from './element-scan';
import { type Box, type RankedCandidate, rankCandidates, readTraits } from './element-scoring';
import { deepActiveElement, isEditableActive } from './key-handler';
import { assignSlots, type Slot, slotKeysOf } from './quick-pick-slots';
import { commitSlots, getRecord, pinKeys, rememberSlots, setPin } from './quick-pick-store';
import { viewportSize } from './viewport';

// Quick-pick glue: scan → rank → stable slots → activate. The badges and the key press both use one
// QuickPickState, so what is drawn is what is clicked (docs/decisions/quick-pick.md).

export type QuickPickSlot = Slot<RankedCandidate>;

export interface QuickPickState {
  slots: (QuickPickSlot | null)[];
  keyOf: Map<HTMLElement, ElementKey>;
}

export type PickOutcome =
  | { kind: 'activated'; el: HTMLElement; name: string }
  | { kind: 'empty' }
  | { kind: 'pinned-missing'; label: string };

// How long after a pick "the element I just picked" beats document focus as the pin target: sites often move
// focus elsewhere on click (messenger focuses the composer).
const RECENT_PICK_MS = 5000;

let lastActivated: { el: HTMLElement; at: number } | null = null;

export function describeElement(el: HTMLElement): string {
  const raw =
    el.getAttribute('aria-label') ||
    el.getAttribute('title') ||
    (el as HTMLInputElement).placeholder ||
    el.textContent ||
    el.getAttribute('alt') ||
    el.tagName.toLowerCase();
  const text = raw.replace(/\s+/g, ' ').trim();
  return text.length > 40 ? `${text.slice(0, 39)}…` : text || el.tagName.toLowerCase();
}

// Iframe elements report rects relative to their frame; cx/cy are already shifted into the top page.
function boxOf(cx: number, cy: number, rect: DOMRect): Box {
  return { left: cx - rect.width / 2, top: cy - rect.height / 2, width: rect.width, height: rect.height };
}

// Page-wide lookup (on screen or not) of keys that are unique on the whole page; a key shared by look-alikes
// is treated as absent rather than guessed.
function findPresent(keys: string[]): Map<string, HTMLElement> {
  const found = new Map<string, HTMLElement>();
  if (keys.length === 0) return found;
  const wanted = new Set(keys);
  const all = queryAllTargets();
  elementKeys(all).forEach(({ key, unique }, i) => {
    if (unique && wanted.has(key)) found.set(key, all[i]);
  });
  return found;
}

export function computeQuickPick(): QuickPickState {
  const { vw, vh } = viewportSize();
  const scanned = scanVisibleElements();
  const keys = elementKeys(scanned.map((s) => s.el));
  const keyOf = new Map(scanned.map((s, i) => [s.el, keys[i]]));
  const cands = scanned.map((s, order) => ({
    el: s.el,
    box: boxOf(s.cx, s.cy, s.rect),
    traits: readTraits(s.el),
    order,
  }));
  const ranked = rankCandidates(cands, vw * vh).map((item) => {
    const { key, unique } = keyOf.get(item.el) as ElementKey;
    return { key, item, stable: unique };
  });

  const pins = pinKeys();
  const visibleKeys = new Set(keys.filter((k) => k.unique).map((k) => k.key));
  const missing = pins.filter((k): k is string => !!k && !visibleKeys.has(k));
  const pinnedPresent = new Set(findPresent(missing).keys());

  const slots = assignSlots({ ranked, previous: getRecord().slots, pins, pinnedPresent });
  rememberSlots(slotKeysOf(slots));
  return { slots, keyOf };
}

function activate(el: HTMLElement): PickOutcome {
  lastActivated = { el, at: Date.now() };
  commitSlots();
  activateElement(el);
  return { kind: 'activated', el, name: describeElement(el) };
}

function activatePinnedAway(idx: number, key: string): PickOutcome {
  const el = findPresent([key]).get(key);
  const label = getRecord().pins[idx]?.label || `number ${slotLabel(idx)}`;
  if (!el) return { kind: 'pinned-missing', label };
  el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' as ScrollBehavior });
  return activate(el);
}

// The page may have re-rendered between drawing the badges and the key press: follow the key, not the node.
function resolveVisible(slot: Extract<QuickPickSlot, { kind: 'visible' }>, idx: number): HTMLElement | null {
  if (slot.item.el.isConnected) return slot.item.el;
  const fresh = computeQuickPick().slots[idx];
  return fresh && fresh.kind === 'visible' && fresh.key === slot.key ? fresh.item.el : null;
}

export function activateSlot(state: QuickPickState, idx: number): PickOutcome {
  const slot = state.slots[idx];
  if (!slot) return { kind: 'empty' };
  if (slot.kind === 'pinned-away') return activatePinnedAway(idx, slot.key);
  const el = resolveVisible(slot, idx);
  return el ? activate(el) : { kind: 'empty' };
}

function focusedTarget(): HTMLElement | null {
  const el = deepActiveElement() as HTMLElement | null;
  if (!el || el === document.body || el === document.documentElement) return null;
  return (el.closest(NAV_SELECTORS) as HTMLElement | null) || el;
}

// The focused element, except right after a quick-pick when focus went nowhere useful or the site moved it into
// a text field by itself (messenger focuses the composer when a chat opens): then the pick is what the user means.
export function pinTarget(): HTMLElement | null {
  const focused = focusedTarget();
  const recent = lastActivated?.el.isConnected && Date.now() - lastActivated.at < RECENT_PICK_MS;
  if (recent && lastActivated && (!focused || (focused !== lastActivated.el && isEditableActive()))) {
    return lastActivated.el;
  }
  return focused;
}

export type PinOutcome =
  | { kind: 'pinned'; name: string }
  | { kind: 'unpinned'; name: string }
  | { kind: 'no-target' }
  | { kind: 'ambiguous'; name: string };

// A pin must name exactly one element on the whole page, or it could later scroll to and click a look-alike.
function pageUniqueKey(target: HTMLElement): string | null {
  const all = queryAllTargets();
  const idx = all.indexOf(target);
  const keys = elementKeys(idx >= 0 ? all : [...all, target]);
  const own = keys[idx >= 0 ? idx : keys.length - 1];
  return own.unique ? own.key : null;
}

export function togglePin(idx: number): PinOutcome {
  const target = pinTarget();
  if (!target) return { kind: 'no-target' };
  const name = describeElement(target);
  const key = pageUniqueKey(target);
  if (!key) return { kind: 'ambiguous', name };
  if (getRecord().pins[idx]?.key === key) {
    setPin(idx, null);
    return { kind: 'unpinned', name };
  }
  setPin(idx, { key, label: name });
  return { kind: 'pinned', name };
}
