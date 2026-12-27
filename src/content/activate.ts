import { getAPI } from '../shared/browser-api';
import { NAV_SELECTORS } from '../shared/constants';
import { rawElementKey } from './element-key';
import { queryAllTargets } from './element-scan';
import { pushFocus } from './focus-history';
import { revealElement } from './hover-manager';

// Acting on a chosen element: one place for the Lens, quick-pick and Alt+. (repeat), so a pick always clicks,
// focuses and is remembered the same way.

export type OpenMode = 'here' | 'tab' | 'background-tab';

let lastPicked: HTMLElement | null = null;
// Identity of the last pick, not the node: after a re-render Alt+. must find the new node for the same target.
let lastAction: { key: string; mode: OpenMode } | null = null;

export function getLastPickedElement(): HTMLElement | null {
  return lastPicked;
}

export function isEditableElement(el: HTMLElement): boolean {
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type.toLowerCase();
    return !['hidden', 'button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'range', 'color'].includes(type);
  }
  if (el.isContentEditable) return true;
  const role = el.getAttribute('role');
  return role === 'textbox' || role === 'searchbox';
}

export function linkHref(el: HTMLElement): string | null {
  const link = el.closest<HTMLAnchorElement>('a[href]');
  const href = link?.href || '';
  return href && !href.startsWith('javascript:') ? href : null;
}

function openTab(el: HTMLElement, active: boolean): void {
  const href = linkHref(el);
  if (!href) {
    el.dispatchEvent(new MouseEvent('click', { ctrlKey: true, metaKey: true, bubbles: true, cancelable: true }));
    return;
  }
  const fallback = () => window.open(href, '_blank');
  if (!/^https?:/i.test(href)) {
    fallback();
    return;
  }
  try {
    // The background page opens it: only it can open a tab without switching to it.
    Promise.resolve(getAPI().runtime.sendMessage({ type: 'open-tab', url: href, active })).catch(fallback);
  } catch {
    fallback();
  }
}

// A mouse click lands on the innermost element under the pointer, and some sites listen there rather than on the
// link or button around it. A separate control inside `el` (a row's menu button) is never pressed in its place.
function pressPoint(el: HTMLElement, x: number, y: number): Element {
  const root = el.getRootNode() as Document | ShadowRoot;
  const hit = root.elementFromPoint?.(x, y);
  return hit && el.contains(hit) && hit.closest(NAV_SELECTORS) === el ? hit : el;
}

// Events shaped like one left click at one point. The click is dispatched rather than made with el.click(), whose
// event sits at 0,0 with detail 0: next to a press in the middle of the element, that reads as a drag or a key press.
function clickInPlace(el: HTMLElement): void {
  if (el.tagName === 'SELECT') {
    el.focus();
    (el as any).showPicker?.();
    return;
  }
  el.focus();
  if (isEditableElement(el)) return;

  const rect = el.getBoundingClientRect();
  const clientX = rect.left + rect.width / 2;
  const clientY = rect.top + rect.height / 2;
  const view = el.ownerDocument.defaultView;
  const mouse = { bubbles: true, cancelable: true, composed: true, clientX, clientY, view, detail: 1 };
  const pointer = { ...mouse, detail: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  const target = pressPoint(el, clientX, clientY);
  target.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, buttons: 1 }));
  target.dispatchEvent(new MouseEvent('mousedown', { ...mouse, buttons: 1 }));
  if (!el.isConnected) return;
  // The press may have redrawn what is inside the element; the element itself still takes the click.
  const release = target.isConnected ? target : el;
  release.dispatchEvent(new PointerEvent('pointerup', pointer));
  release.dispatchEvent(new MouseEvent('mouseup', mouse));
  (release.isConnected ? release : el).dispatchEvent(new PointerEvent('click', { ...pointer, detail: 1 }));
}

export function activateElement(el: HTMLElement, mode: OpenMode = 'here'): void {
  lastPicked = el;
  lastAction = { key: rawElementKey(el), mode };
  pushFocus(el);
  revealElement(el);
  if (mode === 'here') clickInPlace(el);
  else openTab(el, mode === 'tab');
}

export function repeatLastAction(): void {
  if (!lastAction) return;
  const { key, mode } = lastAction;
  const again = lastPicked?.isConnected ? lastPicked : queryAllTargets().find((el) => rawElementKey(el) === key);
  if (again) activateElement(again, mode);
}
