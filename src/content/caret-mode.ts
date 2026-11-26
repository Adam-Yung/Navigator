import { buildComboString, logicalLetter } from '../shared/keys';
import type { Settings } from '../shared/types';
import { hide as hideAura } from './aura-ring';
import { collectDeepTextNodes, queryDeepAll } from './element-scan';
import { activateSearchWithCallback } from './element-search';
import { getLastPickedElement } from './hint-mode';
import { revealElement } from './hover-manager';
import { announce, showToast } from './indicator';
import { registerKeyHandler } from './key-handler';
import { releaseMode, requestMode } from './mode-manager';
import { UI } from './ui-tokens';
import { viewportSize } from './viewport';

type CaretState = 'inactive' | 'caret' | 'visual';

let host: HTMLElement | null = null;
let shadow: ShadowRoot | null = null;
let badge: HTMLElement | null = null;
let caretEl: HTMLElement | null = null;
let active = false;
let state: CaretState = 'inactive';
let settings: Settings | null = null;
let unregisterKey: (() => void) | null = null;
let targetElement: HTMLElement | null = null;
let caretRaf: number | null = null;
let countBuffer = '';
let lastSearchMatches: HTMLElement[] = [];
let lastSearchIndex = 0;
let gPending = false;

function matchesMotion(e: KeyboardEvent, logicalKey: string): boolean {
  return logicalLetter(e, !!settings?.usePhysicalKeys) === logicalKey;
}

export function initCaretMode(initialSettings: Settings): void {
  settings = initialSettings;
  createDOM();
  unregisterKey = registerKeyHandler(handleKey, { mode: 'caret' });
}

export function updateCaretModeSettings(newSettings: Settings): void {
  settings = newSettings;
}

export function deactivateCaretMode(): void {
  if (!active) return;
  countBuffer = '';
  active = false;
  releaseMode('caret');
  state = 'inactive';
  targetElement = null;
  cachedTextNodes = null;
  window.getSelection()?.removeAllRanges();
  updateBadge();
  hideCaretIndicator();
}

export function jumpCaretToElement(el: HTMLElement): void {
  const focused = document.activeElement as HTMLElement | null;
  if (focused && focused !== document.body && focused !== document.documentElement) {
    focused.blur();
  }

  const sel = window.getSelection();
  if (!sel) return;

  targetElement = el;
  sel.removeAllRanges();

  const textNode = findFirstTextNode(el);
  if (textNode) {
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.collapse(true);
    sel.addRange(range);
  } else {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(true);
    sel.addRange(range);
  }

  requestMode('caret', deactivateCaretMode);
  active = true;
  state = 'caret';
  countBuffer = '';
  updateBadge();
  showCaretIndicator();
  updateCaretPosition();
  animateCaretEntry();
  revealElement(el);
  announce('Caret mode: jumped to element');
}

export function isCaretModeActive(): boolean {
  return active;
}

export function destroyCaretMode(): void {
  deactivateCaretMode();
  if (host) {
    host.remove();
    host = null;
    shadow = null;
    badge = null;
    caretEl = null;
  }
  if (unregisterKey) unregisterKey();
}

function createDOM(): void {
  const existing = document.getElementById('navigator-caret-host');
  if (existing) existing.remove();

  host = document.createElement('div');
  host.id = 'navigator-caret-host';
  host.style.cssText = `position:fixed;top:0;left:0;width:0;height:0;z-index:${UI.zIndex.indicator};pointer-events:none;`;
  shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = getStyles();
  shadow.appendChild(style);

  badge = document.createElement('div');
  badge.className = 'caret-badge hidden';
  shadow.appendChild(badge);

  caretEl = document.createElement('div');
  caretEl.className = 'caret-indicator hidden';
  shadow.appendChild(caretEl);

  document.documentElement.appendChild(host);
}

function consumeCount(): number {
  const n = countBuffer ? Math.min(parseInt(countBuffer, 10), 999) : 1;
  countBuffer = '';
  return n;
}

function noMods(e: KeyboardEvent): boolean {
  return !e.ctrlKey && !e.altKey && !e.metaKey;
}

function bareKey(e: KeyboardEvent): boolean {
  return noMods(e) && !e.shiftKey;
}

function handleKey(e: KeyboardEvent): boolean {
  if (!settings) return false;

  if (!active) {
    if (buildComboString(e) !== settings.keybindings.caretMode) return false;
    activate();
    return true;
  }
  return handleActiveKey(e);
}

function handleActiveKey(e: KeyboardEvent): boolean {
  if (e.key === 'Escape' || (e.key === 'q' && bareKey(e))) {
    countBuffer = '';
    deactivateCaretMode();
    return true;
  }

  if (handleCountDigit(e) || handleYankOrVisual(e) || handleSearchNav(e) || handleJumpKeys(e)) return true;
  gPending = false;

  if (handleMotionKey(e) || handleSearchStart(e)) return true;

  countBuffer = '';
  return true;
}

function handleCountDigit(e: KeyboardEvent): boolean {
  if (!noMods(e)) return false;
  const isDigit = /^[1-9]$/.test(e.key) || (e.key === '0' && countBuffer.length > 0);
  if (!isDigit) return false;
  countBuffer += e.key;
  return true;
}

function toggleVisual(): void {
  if (state === 'caret') {
    state = 'visual';
    updateBadge();
    announce('Visual selection mode');
  } else if (state === 'visual') {
    state = 'caret';
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) sel.collapseToEnd();
    updateBadge();
    announce('Caret mode');
  }
}

function handleYankOrVisual(e: KeyboardEvent): boolean {
  if (matchesMotion(e, 'y')) {
    copySelection();
    return true;
  }
  if (matchesMotion(e, 'v') && bareKey(e)) {
    toggleVisual();
    return true;
  }
  return false;
}

function stepSearchMatch(delta: 1 | -1): void {
  const n = lastSearchMatches.length;
  if (n > 0) {
    lastSearchIndex = (lastSearchIndex + delta + n) % n;
    jumpCaretToElement(lastSearchMatches[lastSearchIndex]);
  }
  countBuffer = '';
}

function handleSearchNav(e: KeyboardEvent): boolean {
  if (matchesMotion(e, 'n') && bareKey(e)) {
    stepSearchMatch(1);
    return true;
  }
  if (e.key === 'N' && noMods(e)) {
    stepSearchMatch(-1);
    return true;
  }
  return false;
}

function placeCaretAt(node: Text, offset: number): void {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
  node.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function jumpToDocumentEdge(edge: 'start' | 'end'): void {
  const nodes = getTextNodes();
  if (nodes.length > 0) {
    if (edge === 'end') {
      const last = nodes[nodes.length - 1];
      placeCaretAt(last, last.textContent?.length || 0);
    } else {
      placeCaretAt(nodes[0], 0);
    }
  }
  updateCaretPosition();
}

function handleJumpKeys(e: KeyboardEvent): boolean {
  if (e.key === 'G' && noMods(e)) {
    countBuffer = '';
    gPending = false;
    jumpToDocumentEdge('end');
    return true;
  }
  if (e.key !== 'g' || !bareKey(e)) return false;

  countBuffer = '';
  if (gPending) {
    gPending = false;
    jumpToDocumentEdge('start');
    return true;
  }
  gPending = true;
  setTimeout(() => {
    gPending = false;
  }, 500);
  return true;
}

interface MotionSpec {
  key: string;
  code: string;
  arrow?: string;
  granularity: 'character' | 'word' | 'line';
  direction: 'forward' | 'backward';
}

const MOTIONS: MotionSpec[] = [
  { key: 'w', code: 'KeyW', granularity: 'word', direction: 'forward' },
  { key: 'b', code: 'KeyB', granularity: 'word', direction: 'backward' },
  { key: 'h', code: 'KeyH', arrow: 'ArrowLeft', granularity: 'character', direction: 'backward' },
  { key: 'l', code: 'KeyL', arrow: 'ArrowRight', granularity: 'character', direction: 'forward' },
  { key: 'k', code: 'KeyK', arrow: 'ArrowUp', granularity: 'line', direction: 'backward' },
  { key: 'j', code: 'KeyJ', arrow: 'ArrowDown', granularity: 'line', direction: 'forward' },
];

function handleMotionKey(e: KeyboardEvent): boolean {
  const extend = state === 'visual';

  if (e.key === '0' || e.key === '$') {
    countBuffer = '';
    moveCaret('lineboundary', e.key === '0' ? 'backward' : 'forward', extend);
    updateCaretPosition();
    return true;
  }

  const motion = MOTIONS.find((m) => matchesMotion(e, m.key) || e.key === m.arrow);
  if (!motion) return false;
  const count = consumeCount();
  for (let i = 0; i < count; i++) moveCaret(motion.granularity, motion.direction, extend);
  updateCaretPosition();
  return true;
}

function handleSearchStart(e: KeyboardEvent): boolean {
  if (e.key !== '/' || !bareKey(e)) return false;
  countBuffer = '';
  activateSearchWithCallback((el) => {
    jumpCaretToElement(el);
    hideAura();
    lastSearchMatches = [el];
    lastSearchIndex = 0;
  });
  return true;
}

function activate(): void {
  const focused = document.activeElement as HTMLElement | null;
  if (focused && focused !== document.body && focused !== document.documentElement) {
    focused.blur();
  }

  const sel = window.getSelection();
  if (!sel) return;

  const lastPicked = getLastPickedElement();
  if (lastPicked?.isConnected) {
    targetElement = lastPicked;
  } else {
    targetElement = findElementNearViewportCenter();
  }

  sel.removeAllRanges();

  const textNode = findFirstTextNode(targetElement);
  if (textNode) {
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.collapse(true);
    sel.addRange(range);
  } else {
    const range = document.createRange();
    range.selectNodeContents(targetElement);
    range.collapse(true);
    sel.addRange(range);
  }

  requestMode('caret', deactivateCaretMode);
  active = true;
  state = 'caret';
  updateBadge();
  showCaretIndicator();
  updateCaretPosition();
  animateCaretEntry();
  announce('Caret mode: h/j/k/l move, v toggles visual, w/b words, y copies');
}

function hasOwnText(el: HTMLElement): boolean {
  for (const child of el.childNodes) {
    if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) return true;
  }
  return false;
}

function findElementNearViewportCenter(): HTMLElement {
  const { vw, vh } = viewportSize();
  const cx = vw / 2;
  const cy = vh / 2;
  const candidates = queryDeepAll('p, h1, h2, h3, h4, h5, h6, li, td, th, a, button, label, span');
  let best: HTMLElement = document.documentElement;
  let bestScore = -Infinity;

  for (const el of candidates) {
    if (!hasOwnText(el)) continue;
    const rect = el.getBoundingClientRect();
    const dx = rect.left + rect.width / 2 - cx;
    const dy = rect.top + rect.height / 2 - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const ownText = (el.textContent?.trim() || '').length;
    const textBonus = Math.min(ownText, 50) * 0.5;
    const score = -dist + textBonus;
    if (score > bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best;
}

let cachedTextNodes: Text[] | null = null;

function getTextNodes(): Text[] {
  if (!cachedTextNodes) cachedTextNodes = collectDeepTextNodes();
  return cachedTextNodes;
}

function moveCaret(
  granularity: 'character' | 'word' | 'line' | 'lineboundary',
  direction: 'forward' | 'backward',
  extend: boolean,
): void {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;

  const beforeNode = sel.focusNode;
  const beforeOffset = sel.focusOffset;

  sel.modify(extend ? 'extend' : 'move', direction === 'forward' ? 'forward' : 'backward', granularity);

  if (sel.focusNode === beforeNode && sel.focusOffset === beforeOffset) {
    jumpToAdjacentTextNode(direction, extend);
  }
}

function findTextNodeIndex(nodes: Text[], currentNode: Node | null): number {
  if (currentNode?.nodeType === Node.TEXT_NODE) {
    const idx = nodes.indexOf(currentNode as Text);
    if (idx !== -1) return idx;
  }
  return nodes.findIndex((n) => currentNode?.contains(n) || n.parentNode === currentNode);
}

function jumpToAdjacentTextNode(direction: 'forward' | 'backward', extend: boolean): void {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;

  const nodes = getTextNodes();
  if (nodes.length === 0) return;

  const currentIdx = findTextNodeIndex(nodes, sel.focusNode);
  if (currentIdx === -1) return;

  const nextIdx = direction === 'forward' ? currentIdx + 1 : currentIdx - 1;
  if (nextIdx < 0 || nextIdx >= nodes.length) return;

  const targetNode = nodes[nextIdx];
  const offset = direction === 'forward' ? 0 : targetNode.textContent?.length || 0;

  const range = document.createRange();
  range.setStart(targetNode, offset);
  range.collapse(true);

  if (extend) {
    sel.extend(targetNode, offset);
  } else {
    sel.removeAllRanges();
    sel.addRange(range);
  }

  const parentEl = targetNode.parentElement;
  if (parentEl) {
    targetElement = parentEl;
    parentEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

async function copySelection(): Promise<void> {
  const sel = window.getSelection();
  const text = sel?.toString() || '';
  if (!text) {
    showToast('No selection', 1500, 'error');
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast('Copied', 1500, 'success');
  } catch {
    showToast('Copy failed', 1500, 'error');
  }
  deactivateCaretMode();
}

function findFirstTextNode(el: Node): Text | null {
  if (el.nodeType === Node.TEXT_NODE && el.textContent?.trim()) {
    return el as Text;
  }
  const shadowRoot = (el as Element).shadowRoot;
  if (shadowRoot) {
    const found = findFirstTextNode(shadowRoot);
    if (found) return found;
  }
  for (const child of el.childNodes) {
    const found = findFirstTextNode(child);
    if (found) return found;
  }
  return null;
}

// === Visual Caret Indicator ===

function showCaretIndicator(): void {
  if (caretEl) {
    caretEl.style.display = '';
    caretEl.classList.remove('hidden');
  }
}

function animateCaretEntry(): void {
  if (!shadow || !caretEl) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const { vw, vh } = viewportSize();
  const cx = vw / 2;
  const cy = vh / 2;
  const caretTop = parseFloat(caretEl.style.top) || cy;
  const caretLeft = parseFloat(caretEl.style.left) || cx;

  const ghost = document.createElement('div');
  ghost.className = 'caret-entry-ghost';
  ghost.style.top = `${cy - 12}px`;
  ghost.style.left = `${cx}px`;
  shadow.appendChild(ghost);

  ghost.animate(
    [
      { top: `${cy - 12}px`, left: `${cx}px`, transform: 'scaleY(2.5) scaleX(2)', opacity: '1' },
      { top: `${caretTop}px`, left: `${caretLeft}px`, transform: 'scaleY(1) scaleX(1)', opacity: '0.8' },
    ],
    { duration: 300, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' },
  );

  setTimeout(() => ghost.remove(), 350);
}

function hideCaretIndicator(): void {
  if (caretEl) {
    caretEl.classList.add('hidden');
    caretEl.style.display = 'none';
  }
  if (caretRaf) {
    cancelAnimationFrame(caretRaf);
    caretRaf = null;
  }
}

function updateCaretPosition(): void {
  if (!caretEl || !active) return;

  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;

  const range = sel.getRangeAt(0);
  const isCollapsed = range.collapsed;

  if (isCollapsed) {
    const rect = getCaretRect(range);
    if (!rect) return;
    caretEl.style.top = `${rect.top}px`;
    caretEl.style.left = `${rect.left}px`;
    caretEl.style.width = '2px';
    caretEl.style.height = `${rect.height || 18}px`;
    caretEl.classList.remove('selection-mode');
  } else {
    const rects = range.getClientRects();
    if (rects.length === 0) return;
    const last = rects[rects.length - 1];
    caretEl.style.top = `${last.top}px`;
    caretEl.style.left = `${last.right}px`;
    caretEl.style.width = '2px';
    caretEl.style.height = `${last.height || 18}px`;
    caretEl.classList.add('selection-mode');
  }

  scrollCaretIntoView();
}

function getCaretRect(range: Range): DOMRect | null {
  const rects = range.getClientRects();
  if (rects.length > 0) return rects[0];

  const span = document.createElement('span');
  span.textContent = '\u200b';
  range.insertNode(span);
  const rect = span.getBoundingClientRect();
  const parent = span.parentNode;
  if (parent) {
    parent.removeChild(span);
    parent.normalize();
  }
  return rect;
}

function scrollCaretIntoView(): void {
  if (!caretEl) return;
  const top = parseFloat(caretEl.style.top);
  const height = parseFloat(caretEl.style.height) || 18;
  const { vh } = viewportSize();
  const margin = 60;

  if (top < margin) {
    window.scrollBy(0, top - margin);
  } else if (top + height > vh - margin) {
    window.scrollBy(0, top + height - (vh - margin));
  }
}

// === UI ===

function updateBadge(): void {
  if (!badge) return;
  if (state === 'inactive') {
    badge.className = 'caret-badge hidden';
    badge.textContent = '';
  } else {
    badge.textContent = state === 'caret' ? 'CARET' : 'VISUAL';
    badge.className = `caret-badge visible ${state}`;
  }
}

function getStyles(): string {
  return `
    .caret-badge {
      position: fixed;
      bottom: 16px;
      right: 16px;
      padding: 6px 14px;
      background: ${UI.colors.bg};
      border: 1px solid ${UI.colors.border};
      border-radius: ${UI.radius.pill};
      backdrop-filter: ${UI.backdrop};
      box-shadow: ${UI.shadow.subtle};
      font: bold ${UI.font.sizeXs} ${UI.font.mono};
      letter-spacing: 1px;
      color: ${UI.colors.text};
      transition: opacity ${UI.anim.entryDuration} ${UI.anim.easeFastOut},
                  transform ${UI.anim.entryDuration} ${UI.anim.easeFastOut};
      pointer-events: none;
    }
    .caret-badge.hidden {
      opacity: 0;
      transform: scale(0.9);
    }
    .caret-badge.visible {
      opacity: 1;
      transform: scale(1);
    }
    .caret-badge.visual {
      border-color: ${UI.colors.accentGlow};
      color: ${UI.colors.accent};
    }

    .caret-entry-ghost {
      position: fixed;
      width: 3px;
      height: 24px;
      background: ${UI.colors.accent};
      border-radius: 2px;
      pointer-events: none;
      box-shadow: 0 0 20px ${UI.colors.accentGlow}, 0 0 40px rgba(100, 80, 255, 0.3);
      z-index: 10;
    }

    .caret-indicator {
      position: fixed;
      background: ${UI.colors.accent};
      border-radius: 1px;
      pointer-events: none;
      animation: caret-blink 1s step-end infinite;
      box-shadow: 0 0 4px ${UI.colors.accentGlow}, 0 0 8px rgba(100, 80, 255, 0.2);
      transition: top 50ms ease-out, left 50ms ease-out;
    }
    .caret-indicator.hidden {
      opacity: 0;
      display: none;
    }
    .caret-indicator.selection-mode {
      background: ${UI.colors.accent};
      box-shadow: 0 0 6px ${UI.colors.accentGlow}, 0 0 12px rgba(100, 80, 255, 0.3);
    }
    @keyframes caret-blink {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.3; }
    }

    @media (prefers-reduced-motion: reduce) {
      * {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 50ms !important;
      }
    }
  `;
}
