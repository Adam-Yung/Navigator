import { UI } from '../ui-tokens';
import { viewportSize } from '../viewport';
import type { Box, Target } from './targets';

// Everything the Lens draws, in one closed shadow root: an outline per target, a label tag per match, the
// names of targets that have no readable text, and the bar that shows what was typed. The page itself is never
// touched and stays fully readable, because reading it is how the user knows what to type.

export type Verb = 'open' | 'tab' | 'copy' | 'hover';

export interface ViewItem {
  target: Target;
  label: string;
  // 'idle' before anything is typed, 'match' once it matches, 'primary' for the one Enter would pick.
  state: 'idle' | 'match' | 'primary';
  // Label keys already pressed (first key of a two-key label).
  typed: number;
}

export interface ViewModel {
  items: ViewItem[];
  // Matches that are not on screen, best first.
  away: ViewItem[];
  query: string;
  verb: Verb;
  labelsOnly: boolean;
  matchCount: number;
  // Animate the outlines in: only right after opening, never on a keystroke.
  fresh: boolean;
}

const HOST_ID = 'navigator-lens-host';
const TAG_HEIGHT = 18;
const MAX_AWAY_ROWS = 5;
const MAX_CAPTION = 16;

export const VERBS: Record<Verb, { title: string; hint: string; color: string }> = {
  open: { title: 'Open', hint: 'clicks or focuses', color: 'hsl(250, 85%, 70%)' },
  tab: { title: 'New tab', hint: 'links open in a new tab', color: 'hsl(199, 90%, 62%)' },
  copy: { title: 'Copy', hint: 'copies the link or text', color: 'hsl(142, 65%, 55%)' },
  hover: { title: 'Hover', hint: 'reveals menus and tooltips', color: 'hsl(38, 95%, 60%)' },
};

let host: HTMLElement | null = null;
let layer: HTMLElement | null = null;
let bar: HTMLElement | null = null;
let awayList: HTMLElement | null = null;
let flashTimer: ReturnType<typeof setTimeout> | null = null;

function el(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function initLensView(): void {
  document.getElementById(HOST_ID)?.remove();
  host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = `position:fixed;top:0;left:0;width:0;height:0;z-index:${UI.zIndex.labels};pointer-events:none;`;
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = getStyles();
  layer = el('div', 'layer hidden');
  awayList = el('div', 'away hidden');
  bar = el('div', 'bar hidden');
  bar.setAttribute('role', 'status');
  shadow.append(style, layer, awayList, bar);
  document.documentElement.appendChild(host);
}

export function destroyLensView(): void {
  host?.remove();
  host = null;
  layer = null;
  bar = null;
  awayList = null;
}

export function hideLensView(): void {
  for (const node of [layer, bar, awayList]) node?.classList.add('hidden');
  if (layer) layer.replaceChildren();
}

/** A short shake of the bar: the key pressed is neither more of a name nor a label. */
export function flashLensView(): void {
  if (!bar) return;
  bar.classList.remove('reject');
  void bar.offsetWidth;
  bar.classList.add('reject');
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => bar?.classList.remove('reject'), 260);
}

function caption(item: ViewItem): string {
  if (item.target.name.shown) return '';
  // Two words are enough to start typing; a whole sentence would bury the targets around it.
  const text = item.target.name.text.split(' ').slice(0, 2).join(' ');
  return text.length > MAX_CAPTION ? `${text.slice(0, MAX_CAPTION - 1)}…` : text;
}

function tagWidth(label: string, note: string): number {
  const labelPart = label ? label.length * 8 + 10 : 0;
  const notePart = note ? note.length * 6.2 + 10 : 0;
  return Math.max(16, labelPart + notePart);
}

interface Placed {
  left: number;
  top: number;
  width: number;
}

function overlaps(a: Placed, b: Placed): boolean {
  return a.left < b.left + b.width && b.left < a.left + a.width && Math.abs(a.top - b.top) < TAG_HEIGHT;
}

// Where a tag may go, best first. A label sits just left of its target, level with it: by the time labels show,
// the user has typed the start of the name, so the tag may cover that, but never the line above or the rest of
// the name. A name the page does not show goes under its target, where it reads as a caption.
function tagSpots(box: Box, width: number, asCaption: boolean, vw: number, vh: number): Placed[] {
  const clampX = (x: number) => Math.min(Math.max(2, x), Math.max(2, vw - width - 2));
  const clampY = (y: number) => Math.min(Math.max(2, y), Math.max(2, vh - TAG_HEIGHT - 2));
  const level = box.height > 44 ? box.top + 4 : box.top + box.height / 2 - TAG_HEIGHT / 2;
  const beside: Placed = { left: clampX(box.left - width + 2), top: clampY(level), width };
  const inside: Placed = { left: clampX(box.left + 2), top: clampY(level), width };
  const under = [0, 1, 2].map((row) => ({
    left: clampX(box.left - 2),
    top: clampY(box.top + box.height + 1 + row * (TAG_HEIGHT + 1)),
    width,
  }));
  return asCaption ? [...under, beside] : [beside, inside, ...under];
}

function placeTag(spots: Placed[], placed: Placed[]): Placed {
  return spots.find((s) => !placed.some((p) => overlaps(s, p))) || spots[0];
}

function tagNode(item: ViewItem, note: string): HTMLElement {
  const tag = el('div', `tag ${item.state}${item.label ? '' : ' nameonly'}`);
  if (item.label) {
    const keys = el('span', 'keys');
    keys.append(el('span', 'done', item.label.slice(0, item.typed)), item.label.slice(item.typed));
    tag.append(keys);
  }
  if (note) tag.append(el('span', 'note', note));
  return tag;
}

function outlineNode(item: ViewItem): HTMLElement {
  const { left, top, width, height } = item.target.box;
  const node = el('div', `outline ${item.state}`);
  node.style.cssText = `left:${left - 3}px;top:${top - 2}px;width:${width + 6}px;height:${height + 4}px;`;
  return node;
}

function renderItems(model: ViewModel): DocumentFragment {
  const { vw, vh } = viewportSize();
  const frag = document.createDocumentFragment();
  const placed: Placed[] = [];
  const tags: HTMLElement[] = [];
  for (const item of model.items) {
    frag.append(outlineNode(item));
    const note = caption(item);
    if (!item.label && !note) continue;
    const spot = placeTag(tagSpots(item.target.box, tagWidth(item.label, note), !!note, vw, vh), placed);
    placed.push(spot);
    const tag = tagNode(item, note);
    tag.style.cssText = `left:${spot.left}px;top:${spot.top}px;`;
    tags.push(tag);
  }
  // Tags after every outline, so no outline is ever painted over a label.
  frag.append(...tags);
  return frag;
}

function key(text: string): HTMLElement {
  return el('kbd', '', text);
}

function hints(model: ViewModel): HTMLElement {
  const box = el('div', 'hints');
  const add = (keyText: string, what: string) => box.append(key(keyText), el('span', '', what));
  if (model.query) add('↵', 'pick');
  add('⇧', 'keep open');
  add('⇥', 'action');
  if (!model.query) add('␣', model.labelsOnly ? 'type names' : 'label all');
  return box;
}

function placeholderText(verb: Verb): string {
  return verb === 'open' ? 'Type what you see' : `Type what you see · ${VERBS[verb].hint}`;
}

function prompt(model: ViewModel): HTMLElement {
  const box = el('div', 'prompt');
  if (model.labelsOnly) box.append(el('span', 'placeholder', 'Press a label'));
  else if (!model.query) box.append(el('span', 'placeholder', placeholderText(model.verb)));
  else box.append(el('span', 'query', model.query));
  box.append(el('span', 'caret'));
  return box;
}

function countText(model: ViewModel): string {
  if (!model.query && !model.labelsOnly) return `${model.items.length} targets`;
  if (model.matchCount === 0) return 'no match';
  if (model.away.length === 0) return model.matchCount === 1 ? '1 match' : `${model.matchCount} matches`;
  return `${model.items.length} here · ${model.away.length} elsewhere`;
}

function renderBar(model: ViewModel): void {
  if (!bar) return;
  const verb = VERBS[model.verb];
  const chip = el('div', 'verb', verb.title);
  chip.style.setProperty('--verb', verb.color);
  bar.style.setProperty('--verb', verb.color);
  bar.replaceChildren(chip, prompt(model), el('div', 'count', countText(model)), hints(model));
  // The entry animation belongs to opening only; a later class change (the reject shake) must not replay it.
  bar.classList.toggle('enter', model.fresh);
  bar.classList.remove('hidden');
}

function awayRow(item: ViewItem): HTMLElement {
  const row = el('div', `row ${item.state}`);
  const below = item.target.box.top > 0;
  row.append(el('span', 'keys', item.label || '·'), el('span', 'name', item.target.name.text));
  const enter = item.state === 'primary' ? '↵ · ' : '';
  row.append(el('span', 'where', `${enter}${below ? '↓ below' : '↑ above'}`));
  return row;
}

function renderAway(model: ViewModel): void {
  if (!awayList) return;
  // One typed letter matches half the page: the list would bury what is on screen. It appears once the query
  // is specific, or when nothing on screen matches at all.
  const specific = model.query.length >= 2 || model.items.length === 0;
  if (model.away.length === 0 || !specific) {
    awayList.classList.add('hidden');
    return;
  }
  const rows = model.away.slice(0, MAX_AWAY_ROWS).map(awayRow);
  const more = model.away.length - rows.length;
  awayList.replaceChildren(el('div', 'heading', 'Elsewhere on this page'), ...rows);
  if (more > 0) awayList.append(el('div', 'more', `+${more} more — keep typing`));
  awayList.classList.remove('hidden');
}

export function renderLensView(model: ViewModel): void {
  if (!layer) return;
  layer.replaceChildren(renderItems(model));
  layer.classList.toggle('fresh', model.fresh);
  layer.classList.remove('hidden');
  renderBar(model);
  renderAway(model);
}

function getStyles(): string {
  return `
    :host { all: initial; }
    .hidden { display: none !important; }
    .layer { position: fixed; inset: 0; pointer-events: none; }

    .outline {
      position: fixed;
      box-sizing: border-box;
      border-radius: 6px;
      pointer-events: none;
    }
    .outline.idle { border: 1px solid hsla(250, 90%, 66%, 0.26); }
    .outline.match {
      border: 1.5px solid hsla(250, 95%, 68%, 0.8);
      background: hsla(250, 90%, 65%, 0.08);
    }
    .outline.primary {
      border: 2px solid hsl(47, 100%, 62%);
      background: hsla(47, 100%, 60%, 0.14);
      box-shadow: 0 0 0 4px hsla(47, 100%, 60%, 0.18), 0 0 18px hsla(47, 100%, 60%, 0.35);
    }
    .fresh .outline { animation: lens-in 160ms ${UI.anim.easeFastOut} both; }
    .fresh .tag { animation: lens-pop 180ms ${UI.anim.easeSpring} both; }

    .tag {
      position: fixed;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: ${TAG_HEIGHT}px;
      padding: 0 5px;
      box-sizing: border-box;
      border-radius: 5px;
      background: hsl(47, 100%, 62%);
      color: #17122b;
      font: 700 12px/1 ${UI.font.mono};
      letter-spacing: 0.02em;
      text-transform: uppercase;
      white-space: nowrap;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35), 0 3px 10px rgba(0, 0, 0, 0.25), inset 0 0 0 1px rgba(255, 255, 255, 0.35);
      pointer-events: none;
    }
    .tag.primary { background: #fff; box-shadow: 0 0 0 2px hsl(47, 100%, 55%), 0 4px 14px rgba(0, 0, 0, 0.35); }
    .tag .done { opacity: 0.35; }
    .tag .note {
      font: 500 10.5px/1 ${UI.font.base};
      letter-spacing: 0;
      text-transform: none;
      opacity: 0.8;
    }
    .tag.nameonly {
      height: 15px;
      padding: 0 5px;
      background: rgba(18, 16, 38, 0.86);
      color: #d9d6f5;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3), inset 0 0 0 1px hsla(250, 90%, 75%, 0.3);
    }
    .tag.nameonly .note { opacity: 1; font-size: 10px; }

    .bar {
      position: fixed;
      left: 50%;
      bottom: 28px;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 420px;
      max-width: min(760px, calc(100vw - 32px));
      height: 44px;
      padding: 0 14px 0 8px;
      box-sizing: border-box;
      background: rgba(14, 13, 30, 0.94);
      border: 1px solid hsla(250, 80%, 70%, 0.28);
      border-radius: 14px;
      backdrop-filter: blur(18px) saturate(1.4);
      box-shadow: 0 18px 50px rgba(0, 0, 0, 0.45), 0 2px 8px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.06);
      color: ${UI.colors.text};
      font: 13px/1 ${UI.font.base};
    }
    .bar.enter { animation: lens-bar 180ms ${UI.anim.easeFastOut} both; }
    .bar.reject { animation: lens-shake 240ms ease both; border-color: ${UI.colors.danger}; }
    .verb {
      padding: 6px 10px;
      border-radius: 9px;
      background: color-mix(in srgb, var(--verb) 22%, transparent);
      color: var(--verb);
      font-weight: 650;
      font-size: 12px;
      white-space: nowrap;
    }
    .prompt { display: flex; align-items: center; flex: 1; min-width: 90px; font: 600 16px/1 ${UI.font.mono}; }
    .query { color: #fff; letter-spacing: 0.04em; }
    .placeholder { color: ${UI.colors.textDim}; font: 500 14px/1 ${UI.font.base}; }
    .caret { width: 2px; height: 18px; margin-left: 2px; background: var(--verb); border-radius: 1px; animation: lens-blink 1.1s steps(2) infinite; }
    .placeholder + .caret { order: -1; margin: 0 6px 0 0; }
    .count { color: ${UI.colors.textMuted}; font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .hints { display: flex; align-items: center; gap: 5px; color: ${UI.colors.textDim}; font-size: 11px; white-space: nowrap; }
    .hints span { margin-right: 6px; }
    kbd {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 4px;
      box-sizing: border-box;
      border-radius: 5px;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.1);
      color: ${UI.colors.text};
      font: 600 11px/1 ${UI.font.base};
    }

    .away {
      position: fixed;
      left: 50%;
      bottom: 80px;
      transform: translateX(-50%);
      width: min(520px, calc(100vw - 32px));
      padding: 6px;
      box-sizing: border-box;
      background: rgba(14, 13, 30, 0.94);
      border: 1px solid hsla(250, 80%, 70%, 0.22);
      border-radius: 12px;
      backdrop-filter: blur(18px);
      box-shadow: 0 14px 40px rgba(0, 0, 0, 0.4);
      color: ${UI.colors.text};
      font: 13px/1 ${UI.font.base};
    }
    .away .heading { padding: 5px 8px 6px; color: ${UI.colors.textDim}; font-size: 10.5px; letter-spacing: 0.06em; text-transform: uppercase; }
    .away .more { padding: 6px 8px 4px; color: ${UI.colors.textDim}; font-size: 11px; }
    .row { display: flex; align-items: center; gap: 10px; height: 30px; padding: 0 8px; border-radius: 8px; }
    .row.primary { background: hsla(47, 100%, 60%, 0.14); }
    .row .keys {
      min-width: 22px;
      height: 18px;
      padding: 0 5px;
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 5px;
      background: hsl(47, 100%, 62%);
      color: #17122b;
      font: 700 12px/1 ${UI.font.mono};
      text-transform: uppercase;
    }
    .row .name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .row .where { color: ${UI.colors.textDim}; font-size: 11px; }

    @keyframes lens-in { from { opacity: 0; transform: scale(1.04); } to { opacity: 1; transform: scale(1); } }
    @keyframes lens-pop { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: scale(1); } }
    @keyframes lens-bar { from { opacity: 0; transform: translate(-50%, 10px) scale(0.98); } to { opacity: 1; transform: translate(-50%, 0) scale(1); } }
    @keyframes lens-shake {
      0%, 100% { transform: translateX(-50%); }
      25% { transform: translateX(calc(-50% - 6px)); }
      75% { transform: translateX(calc(-50% + 6px)); }
    }
    @keyframes lens-blink { 50% { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) {
      .outline, .tag, .bar { animation: none !important; }
    }
  `;
}
