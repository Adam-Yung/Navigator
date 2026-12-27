import { getAPI } from '../shared/browser-api';
import { rawElementKey } from './element-key';
import { queryAllTargets } from './element-scan';
import { pushFocus } from './focus-history';
import { revealElement } from './hover-manager';

// Acting on a chosen element: one place for the Lens, quick-pick and Alt+. (repeat), so a pick always clicks,
// focuses and is remembered the same way.

export type OpenMode = 'here' | 'tab' | 'background-tab';

const SEPARATE_CONTROL = [
  'a[href],button,input,select,textarea,summary,[tabindex]',
  ...[
    'button',
    'link',
    'checkbox',
    'radio',
    'switch',
    'tab',
    'option',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
  ].map((role) => `[role="${role}"]`),
].join(',');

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

function parentOrHost(node: Element): Element | null {
  return node.parentElement ?? (node.getRootNode() as ShadowRoot).host ?? null;
}

function deepElementAt(root: Document | ShadowRoot, x: number, y: number): Element | null {
  let hit = root.elementFromPoint?.(x, y) ?? null;
  while (hit?.shadowRoot) {
    const inner = hit.shadowRoot.elementFromPoint?.(x, y);
    if (!inner || inner === hit) break;
    hit = inner;
  }
  return hit;
}

// A control wider than its label has nothing at its centre. With one child and no text of its own, the child is what
// a user would click.
function soleContent(el: Element): Element {
  const [child, second] = el.children;
  const hasText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
  if (!child || second || hasText || child.matches(SEPARATE_CONTROL)) return el;
  return soleContent(child);
}

// Where a mouse would press: sites often listen on an element inside the control, which events sent to the control
// itself never reach. A separate control in the middle (a row's delete button) is not this pick.
function pressPoint(el: HTMLElement): { at: Element; x: number; y: number } {
  const rect = el.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const hit = deepElementAt(el.getRootNode() as Document | ShadowRoot, x, y);
  for (let node = hit; node; node = parentOrHost(node)) {
    if (node === el) return { at: hit === el ? soleContent(el) : (hit as Element), x, y };
    if (node.matches(SEPARATE_CONTROL)) break;
  }
  return { at: soleContent(el), x, y };
}

function openTab(el: HTMLElement, active: boolean): void {
  const href = linkHref(el);
  if (!href) {
    const init = { ctrlKey: true, metaKey: true, bubbles: true, cancelable: true, composed: true };
    pressPoint(el).at.dispatchEvent(new MouseEvent('click', init));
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

function clickInPlace(el: HTMLElement): void {
  if (el.tagName === 'SELECT') {
    el.focus();
    (el as any).showPicker?.();
    return;
  }
  el.focus();
  if (isEditableElement(el)) return;

  const { at, x, y } = pressPoint(el);
  const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, view: window };
  at.dispatchEvent(new PointerEvent('pointerdown', init));
  at.dispatchEvent(new MouseEvent('mousedown', init));
  if (!el.isConnected) return;
  // Pressing can redraw the inside of a control (ripples, icons): then the control itself takes the rest.
  const up = at.isConnected ? at : el;
  up.dispatchEvent(new PointerEvent('pointerup', init));
  up.dispatchEvent(new MouseEvent('mouseup', init));
  // SVG elements have no click().
  if (up instanceof HTMLElement) up.click();
  else up.dispatchEvent(new MouseEvent('click', init));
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
