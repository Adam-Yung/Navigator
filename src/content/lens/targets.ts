import { NAV_SELECTORS } from '../../shared/constants';
import { elementKeys } from '../element-key';
import { detectActiveModal, queryAllTargets, scanVisibleElements } from '../element-scan';
import { viewportSize } from '../viewport';
import { tokenize } from './match';
import { nameOf, type TargetName } from './names';

// What the Lens can act on. Wider than the standard focusable set: it also finds what sites make clickable
// without saying so (pointer cursor, inline handlers, labels standing in for hidden checkboxes), and it drops
// what a mouse could not reach either (covered by a sticky header or an overlay).

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Target {
  el: HTMLElement;
  // Where the target starts on screen (first line of a wrapped link), in top-page viewport coordinates.
  box: Box;
  onScreen: boolean;
  name: TargetName;
  words: string[];
  // Hashed identity (element-key.ts); `stable` is false when look-alikes on the page share it.
  key: string;
  stable: boolean;
  // Reading order: on-screen targets top to bottom, left to right, then the off-screen ones in document order.
  order: number;
}

const MIN_SIZE = 4;
const MAX_ON_SCREEN = 500;
const MAX_OFF_SCREEN = 1500;
const MAX_POINTER_PROBES = 4000;
const HINTED =
  '[onclick], [jsaction], [data-action], [ng-click], [aria-haspopup], [aria-expanded], [role="switch"], ' +
  '[role="menuitemcheckbox"], [role="menuitemradio"], [role="combobox"], [role="textbox"], [role="searchbox"], ' +
  '[role="slider"], [role="row"][tabindex], label';
const POINTER_TAGS = 'div, span, li, td, img, svg, p, i, b, strong, h1, h2, h3, h4, h5, h6, article, section';

interface Raw {
  el: HTMLElement;
  box: Box;
  onScreen: boolean;
}

const area = (b: Box): number => b.width * b.height;

// Where the first readable text of a wrapped inline element is painted. A link around an image and a caption has
// several line boxes; the one holding its text is where the user is looking.
function textStartRect(el: HTMLElement): DOMRect | null {
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(), seen = 0; node && seen < 20; node = walker.nextNode(), seen++) {
    if (!node.nodeValue?.trim()) continue;
    const range = el.ownerDocument.createRange();
    range.selectNodeContents(node);
    const rect = range.getClientRects?.()[0];
    return rect && rect.width > 0 && rect.height > 0 ? rect : null;
  }
  return null;
}

function startBox(el: HTMLElement, dx: number, dy: number): Box {
  const rects = el.getClientRects();
  const first = (rects.length > 1 && textStartRect(el)) || rects[0] || el.getBoundingClientRect();
  return { left: first.left + dx, top: first.top + dy, width: first.width, height: first.height };
}

function inViewport(b: Box, vw: number, vh: number): boolean {
  return b.width > 0 && b.height > 0 && b.top + b.height > 0 && b.left + b.width > 0 && b.top < vh && b.left < vw;
}

function hasTargetAncestor(el: HTMLElement, known: Set<HTMLElement>): boolean {
  let node = el.parentElement;
  for (let depth = 0; node && depth < 10; depth++, node = node.parentElement) {
    if (known.has(node)) return true;
  }
  return false;
}

// A label is a target only when it stands in for a control the user cannot hit directly (a restyled checkbox).
function labelStandsIn(label: HTMLLabelElement, known: Set<HTMLElement>): boolean {
  const control = label.control as HTMLElement | null;
  return !!control && !(control as HTMLInputElement).disabled && !known.has(control);
}

function isLooseTarget(el: HTMLElement, known: Set<HTMLElement>): boolean {
  if (known.has(el) || hasTargetAncestor(el, known)) return false;
  if (el.tagName === 'LABEL') return labelStandsIn(el as HTMLLabelElement, known);
  // A clickable wrapper around a real target is the same click: keep the real one.
  return !el.querySelector(NAV_SELECTORS);
}

function isTopmostPointer(el: HTMLElement): boolean {
  if (getComputedStyle(el).cursor !== 'pointer') return false;
  const parent = el.parentElement;
  return !parent || getComputedStyle(parent).cursor !== 'pointer';
}

function pointerTargets(root: ParentNode, vw: number, vh: number): HTMLElement[] {
  const found: HTMLElement[] = [];
  let probes = 0;
  for (const el of root.querySelectorAll<HTMLElement>(POINTER_TAGS)) {
    const r = el.getBoundingClientRect();
    if (r.width < MIN_SIZE || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
    if (++probes > MAX_POINTER_PROBES) break;
    if (isTopmostPointer(el)) found.push(el);
  }
  return found;
}

function looseTargets(root: ParentNode, known: Set<HTMLElement>, vw: number, vh: number): Raw[] {
  const out: Raw[] = [];
  const candidates = [...root.querySelectorAll<HTMLElement>(HINTED), ...pointerTargets(root, vw, vh)];
  for (const el of new Set(candidates)) {
    if (!isLooseTarget(el, known)) continue;
    const box = startBox(el, 0, 0);
    if (!inViewport(box, vw, vh) || el.getAttribute('aria-hidden') === 'true') continue;
    known.add(el);
    out.push({ el, box, onScreen: true });
  }
  return out;
}

// True when `inner` is `outer` or below it, looking through shadow roots.
function composedContains(outer: Node, inner: Node): boolean {
  let node: Node | null = inner;
  while (node) {
    if (node === outer) return true;
    node = node.parentNode || (node as ShadowRoot).host || null;
  }
  return false;
}

function hitsTarget(el: HTMLElement, x: number, y: number): boolean {
  const hit = document.elementFromPoint(x, y);
  if (!hit) return true;
  if (composedContains(el, hit) || composedContains(hit, el)) return true;
  return (hit.closest('label') as HTMLLabelElement | null)?.control === el;
}

/** Could a mouse click reach it? False when something else is painted over it. */
function isReachable(raw: Raw, vw: number, vh: number): boolean {
  if (typeof document.elementFromPoint !== 'function' || raw.el.ownerDocument !== document) return true;
  const { left, top, width, height } = raw.box;
  const clampX = (x: number) => Math.min(vw - 1, Math.max(0, x));
  const clampY = (y: number) => Math.min(vh - 1, Math.max(0, y));
  if (hitsTarget(raw.el, clampX(left + width / 2), clampY(top + height / 2))) return true;
  return hitsTarget(raw.el, clampX(left + Math.min(4, width / 2)), clampY(top + Math.min(4, height / 2)));
}

// A focusable wrapper around a same-size target (or the reverse) is one target, not two: keep the outer one.
function isNestedDuplicate(raw: Raw, byEl: Map<HTMLElement, Raw>): boolean {
  let node = raw.el.parentElement;
  for (let depth = 0; node && depth < 6; depth++, node = node.parentElement) {
    const outer = byEl.get(node);
    if (outer && area(raw.box) >= area(outer.box) * 0.8) return true;
  }
  return false;
}

function standardTargets(): Raw[] {
  return scanVisibleElements().map((s) => {
    const dx = s.cx - s.rect.width / 2 - s.rect.left;
    const dy = s.cy - s.rect.height / 2 - s.rect.top;
    return { el: s.el, box: startBox(s.el, dx, dy), onScreen: true };
  });
}

function onScreenTargets(vw: number, vh: number): Raw[] {
  const standard = standardTargets();
  const known = new Set(standard.map((r) => r.el));
  const root: ParentNode = detectActiveModal() || document;
  const all = [...standard, ...looseTargets(root, known, vw, vh)];
  const sized = all.filter((r) => r.box.width >= MIN_SIZE && r.box.height >= MIN_SIZE && area(r.box) < vw * vh * 0.8);
  const byEl = new Map(sized.map((r) => [r.el, r]));
  return sized.filter((r) => !isNestedDuplicate(r, byEl) && isReachable(r, vw, vh)).slice(0, MAX_ON_SCREEN);
}

// Only what is really outside the viewport: a target inside it that the on-screen pass rejected (covered, a
// duplicate) was rejected for good.
function offScreenTargets(seen: Set<HTMLElement>, vw: number, vh: number): Raw[] {
  const out: Raw[] = [];
  for (const el of queryAllTargets()) {
    if (out.length >= MAX_OFF_SCREEN) break;
    if (seen.has(el) || el.ownerDocument !== document) continue;
    const box = startBox(el, 0, 0);
    const sized = box.width >= MIN_SIZE && box.height >= MIN_SIZE;
    if (sized && !inViewport(box, vw, vh)) out.push({ el, box, onScreen: false });
  }
  return out;
}

// Tops within 6px share a visual row, so sub-pixel jitter cannot swap two targets that sit side by side.
export function readingOrder<T extends { box: Box }>(items: T[]): T[] {
  const byTop = [...items].sort((a, b) => a.box.top - b.box.top);
  const rowOf = new Map<T, number>();
  let row = -1;
  let rowTop = Number.NEGATIVE_INFINITY;
  for (const item of byTop) {
    if (item.box.top - rowTop > 6) {
      row++;
      rowTop = item.box.top;
    }
    rowOf.set(item, row);
  }
  return byTop.sort((a, b) => (rowOf.get(a) ?? 0) - (rowOf.get(b) ?? 0) || a.box.left - b.box.left);
}

/** A fresh scan of the page (or of the open dialog, which then hides everything behind it). */
export function collectTargets(): Target[] {
  const { vw, vh } = viewportSize();
  const visible = readingOrder(onScreenTargets(vw, vh));
  const away = detectActiveModal() ? [] : offScreenTargets(new Set(visible.map((r) => r.el)), vw, vh);
  const raws = [...visible, ...away];
  const keys = elementKeys(raws.map((r) => r.el));
  return raws.map((raw, order) => {
    const name = nameOf(raw.el);
    return { ...raw, name, words: tokenize(name.text), key: keys[order].key, stable: keys[order].unique, order };
  });
}
