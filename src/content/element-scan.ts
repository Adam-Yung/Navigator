import { NAV_SELECTORS } from '../shared/constants';
import type { IndexedElement } from '../shared/types';
import { viewportSize } from './viewport';

function queryShadowRoots(root: Document | ShadowRoot, selector: string): HTMLElement[] {
  const results: HTMLElement[] = [];
  const elements = root.querySelectorAll('*');
  for (const el of elements) {
    if (el.shadowRoot) {
      results.push(...el.shadowRoot.querySelectorAll<HTMLElement>(selector));
      results.push(...queryShadowRoots(el.shadowRoot, selector));
    }
  }
  return results;
}

function isShown(style: CSSStyleDeclaration): boolean {
  return style.display !== 'none' && style.visibility !== 'hidden';
}

// A role=dialog counts only when it floats above the page (positioned, high z-index) and covers part of it:
// many sites keep permanently mounted, non-modal "dialogs" in the layout.
function isFloatingDialog(el: HTMLElement, vpArea: number): boolean {
  const style = getComputedStyle(el);
  if (!isShown(style) || parseFloat(style.opacity) < 0.1) return false;
  if (style.position !== 'fixed' && style.position !== 'absolute') return false;
  if ((parseInt(style.zIndex, 10) || 0) <= 100) return false;
  const rect = el.getBoundingClientRect();
  const area = rect.width * rect.height;
  return area > vpArea * 0.1 && area < vpArea * 0.95;
}

export function detectActiveModal(): HTMLElement | null {
  const { vw, vh } = viewportSize();
  const vpArea = vw * vh;

  const dialog = document.querySelector<HTMLElement>('dialog[open]');
  if (dialog && isSubstantialModal(dialog, vpArea)) return dialog;

  const ariaModal = document.querySelector<HTMLElement>('[aria-modal="true"]');
  if (ariaModal && isShown(getComputedStyle(ariaModal)) && isSubstantialModal(ariaModal, vpArea)) return ariaModal;

  for (const el of document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]')) {
    if (isFloatingDialog(el, vpArea)) return el;
  }
  return null;
}

function isSubstantialModal(el: HTMLElement, vpArea: number): boolean {
  const rect = el.getBoundingClientRect();
  const area = rect.width * rect.height;
  if (area < vpArea * 0.05 || area > vpArea * 0.98) return false;
  if (rect.width < 100 || rect.height < 100) return false;
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  if (parseFloat(style.opacity) < 0.1) return false;
  return true;
}

function resolveScanRoot(scopeOverride?: HTMLElement | null | 'document'): HTMLElement | Document {
  if (scopeOverride === undefined) return detectActiveModal() || document;
  if (scopeOverride === 'document' || scopeOverride === null) return document;
  return scopeOverride;
}

// The extension's own UI that lives in the page's light DOM (the rest is in closed shadow roots the scan cannot
// see). Exact ids, because "navigator-" is also a common prefix in sites' own markup.
const OWN_LIGHT_DOM_UI = '#navigator-welcome, #navigator-toggle-feedback';

function isOwnUI(el: HTMLElement): boolean {
  return !!el.closest(OWN_LIGHT_DOM_UI);
}

function toIndexed(el: HTMLElement, offsetX: number, offsetY: number, vw: number, vh: number): IndexedElement | null {
  if (isOwnUI(el) || !isVisible(el)) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  const left = rect.left + offsetX;
  const top = rect.top + offsetY;
  if (top + rect.height <= 0 || left + rect.width <= 0 || top >= vh || left >= vw) return null;
  return { el, cx: left + rect.width / 2, cy: top + rect.height / 2, rect };
}

// Always a fresh scan: there is no cache, because nothing can tell when the page changed cheaply enough
// to keep one correct (see docs/decisions/quick-pick.md).
export function scanVisibleElements(scopeOverride?: HTMLElement | null | 'document'): IndexedElement[] {
  const root = resolveScanRoot(scopeOverride);
  const isScoped = root !== document;
  const { vw, vh } = viewportSize();
  const result: IndexedElement[] = [];
  const push = (el: HTMLElement, ox = 0, oy = 0) => {
    const indexed = toIndexed(el, ox, oy, vw, vh);
    if (indexed) result.push(indexed);
  };

  for (const el of root.querySelectorAll<HTMLElement>(NAV_SELECTORS)) push(el);
  if (isScoped) return result;

  for (const el of queryShadowRoots(document, NAV_SELECTORS)) push(el);
  for (const iframe of document.querySelectorAll('iframe')) {
    const doc = sameOriginDocument(iframe);
    if (!doc) continue;
    const frameRect = iframe.getBoundingClientRect();
    for (const el of doc.querySelectorAll<HTMLElement>(NAV_SELECTORS)) push(el, frameRect.left, frameRect.top);
  }
  return result;
}

// Every usable target in the page, on screen or not (light DOM and open shadow roots); for finding a pinned
// quick-pick element that has scrolled away.
export function queryAllTargets(): HTMLElement[] {
  const all = [...document.querySelectorAll<HTMLElement>(NAV_SELECTORS), ...queryShadowRoots(document, NAV_SELECTORS)];
  return all.filter((el) => !isOwnUI(el) && isVisible(el));
}

function sameOriginDocument(iframe: HTMLIFrameElement): Document | null {
  try {
    return iframe.contentDocument;
  } catch {
    return null;
  }
}

function isOnScreen(r: DOMRect, vw: number, vh: number): boolean {
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
}

function allRoots(root: Document | ShadowRoot, out: (Document | ShadowRoot)[] = []): (Document | ShadowRoot)[] {
  out.push(root);
  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot) allRoots(el.shadowRoot, out);
  }
  return out;
}

export function queryDeepAll(selector: string, maxResults = 500): HTMLElement[] {
  const results: HTMLElement[] = [];
  const { vw, vh } = viewportSize();
  for (const root of allRoots(document)) {
    for (const el of root.querySelectorAll<HTMLElement>(selector)) {
      if (results.length >= maxResults) return results;
      if (isOnScreen(el.getBoundingClientRect(), vw, vh)) results.push(el);
    }
  }
  return results;
}

export function collectDeepTextNodes(): Text[] {
  const nodes: Text[] = [];
  function walk(root: Node): void {
    if (root.nodeType === Node.TEXT_NODE) {
      if (root.textContent?.trim()) nodes.push(root as Text);
      return;
    }
    const shadowRoot = (root as Element).shadowRoot;
    if (shadowRoot) walk(shadowRoot);
    for (const child of root.childNodes) {
      walk(child);
    }
  }
  walk(document.body);
  return nodes;
}

function isVisible(el: HTMLElement): boolean {
  if ((el as HTMLInputElement).disabled) return false;
  if (el.getAttribute('aria-hidden') === 'true') return false;

  if (el.checkVisibility) {
    return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  }

  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  if (style.opacity === '0') return false;

  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;

  return true;
}
