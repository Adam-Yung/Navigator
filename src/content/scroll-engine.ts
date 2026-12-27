import { buildComboString } from '../shared/keys';
import type { Settings } from '../shared/types';
import { cancelAltHoldTimer } from './alt-hold-helper';
import { getTrackedElement } from './aura-ring';
import { registerKeyHandler, registerKeyupHandler } from './key-handler';
import { advance, atRest, type Motion, type MotionTuning, restingMotion, tap } from './scroll-motion';

type ScrollDirection = 'up' | 'down' | 'left' | 'right';

interface ScrollState {
  direction: ScrollDirection;
  fast: boolean;
  motion: Motion;
  /** `code` of the key that is down, null once it is released. */
  heldCode: string | null;
  heldSince: number;
  lastTick: number | null;
  /** Part of a pixel not scrolled yet: browsers round, and a slow glide would lose it every frame. */
  remainder: number;
}

let state: ScrollState | null = null;
let rafId: number | null = null;
let settings: Settings | null = null;
let unregisterKeydown: (() => void) | null = null;
let unregisterKeyup: (() => void) | null = null;

let lastMouseX = 0;
let lastMouseY = 0;
let mouseListenerAttached = false;
let safetyTimerId: ReturnType<typeof setTimeout> | null = null;

const SAFETY_TIMEOUT_MS = 2000;
// Longer than a tap, shorter than the system's key repeat delay.
const HOLD_AFTER_MS = 150;
// After a stalled frame, move on from where the page is instead of jumping to catch up.
const MAX_STEP_MS = 50;
const FAST_MULTIPLIER = 4;

// --- Public API (same shape as before) ---

export function initScrollEngine(initialSettings: Settings): void {
  settings = initialSettings;
  unregisterKeydown = registerKeyHandler(handleScrollKeydown);
  unregisterKeyup = registerKeyupHandler(handleScrollKeyup);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('blur', onWindowBlur);
}

export function updateScrollSettings(newSettings: Settings): void {
  settings = newSettings;
}

export function destroyScrollEngine(): void {
  stopScrolling();
  if (unregisterKeydown) unregisterKeydown();
  if (unregisterKeyup) unregisterKeyup();
  unregisterKeydown = null;
  unregisterKeyup = null;
  document.removeEventListener('visibilitychange', onVisibilityChange);
  window.removeEventListener('blur', onWindowBlur);
  removeMouseListener();
}

export function setScrollContext(_element: HTMLElement | null): void {
  // Reserved for external callers that want to override tier-1 target.
  // Currently tier-1 reads from aura-ring's trackedElement directly.
}

// --- Robustness listeners ---

function onVisibilityChange(): void {
  if (document.hidden) stopScrolling();
}

function onWindowBlur(): void {
  stopScrolling();
}

// --- Mouse tracking (lazy-init) ---

function ensureMouseListener(): void {
  if (mouseListenerAttached) return;
  mouseListenerAttached = true;
  document.addEventListener('mousemove', onMouseMove, { passive: true });
}

function removeMouseListener(): void {
  if (!mouseListenerAttached) return;
  mouseListenerAttached = false;
  document.removeEventListener('mousemove', onMouseMove);
}

function onMouseMove(e: MouseEvent): void {
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
}

// --- Key handlers ---

function matchScrollCombo(
  combo: string,
  kb: Settings['keybindings'],
): { direction: ScrollDirection; fast: boolean } | null {
  const table: [string, ScrollDirection, boolean][] = [
    [kb.scrollDown, 'down', false],
    [kb.scrollUp, 'up', false],
    [kb.scrollLeft, 'left', false],
    [kb.scrollRight, 'right', false],
    [kb.scrollFastDown, 'down', true],
    [kb.scrollFastUp, 'up', true],
  ];
  const hit = table.find(([c]) => c === combo);
  return hit ? { direction: hit[1], fast: hit[2] } : null;
}

function handleScrollKeydown(e: KeyboardEvent): boolean {
  if (!settings) return false;
  const combo = buildComboString(e);

  const match = matchScrollCombo(combo, settings.keybindings);
  if (!match) return false;
  const { direction, fast } = match;

  ensureMouseListener();
  // The quick-pick numbers mark places on the screen, which are wrong as soon as the page moves.
  cancelAltHoldTimer();

  if (state?.direction !== direction) {
    stopScrolling();
    state = newScroll(direction);
  }
  const current = state;
  current.fast = fast;

  // A repeat only says the key is still down; the tap was counted when it went down.
  if (!e.repeat || current.heldCode === null) {
    const now = performance.now();
    if (!e.repeat) tap(current.motion, now, tuning(settings, fast));
    current.heldCode = e.code;
    current.heldSince = now;
  }

  resetSafetyTimer();
  if (rafId === null) rafId = requestAnimationFrame(scrollTick);
  return true;
}

function newScroll(direction: ScrollDirection): ScrollState {
  return {
    direction,
    fast: false,
    motion: restingMotion(),
    heldCode: null,
    heldSince: 0,
    lastTick: null,
    remainder: 0,
  };
}

function tuning(s: Settings, fast: boolean): MotionTuning {
  const multiplier = fast ? FAST_MULTIPLIER : 1;
  return { base: s.scrollBaseVelocity * multiplier, max: s.scrollMaxVelocity * multiplier, glide: s.scrollDecelFactor };
}

function handleScrollKeyup(e: KeyboardEvent): void {
  if (!state) return;
  if (/^(Alt|Control|Meta)/.test(e.code) || e.key === 'Alt' || e.code === state.heldCode) {
    state.heldCode = null;
    clearSafetyTimer();
  }
}

// --- Safety timer ---

function resetSafetyTimer(): void {
  clearSafetyTimer();
  safetyTimerId = setTimeout(() => {
    if (state) state.heldCode = null;
  }, SAFETY_TIMEOUT_MS);
}

function clearSafetyTimer(): void {
  if (safetyTimerId !== null) {
    clearTimeout(safetyTimerId);
    safetyTimerId = null;
  }
}

// --- Scroll loop ---

function scrollTick(now: number): void {
  rafId = null;
  if (!state || !settings) return;

  const elapsed = state.lastTick === null ? 1000 / 60 : Math.min(now - state.lastTick, MAX_STEP_MS);
  state.lastTick = now;
  const holding = state.heldCode !== null && now - state.heldSince >= HOLD_AFTER_MS;
  const distance = advance(state.motion, elapsed, holding, tuning(settings, state.fast)) + state.remainder;

  // A key still down may become a hold, so the scroll is not over yet.
  if (state.heldCode === null && atRest(state.motion)) {
    stopScrolling();
    return;
  }

  const pixels = Math.trunc(distance);
  state.remainder = distance - pixels;
  if (pixels > 0) resolveScrollTarget(state.direction).scrollBy(scrollOptions(state.direction, pixels));

  rafId = requestAnimationFrame(scrollTick);
}

// The engine animates per frame itself; without 'instant' a page's `scroll-behavior: smooth` turns every
// frame into its own eased scroll and the motion stutters.
export function scrollOptions(direction: ScrollDirection, v: number): ScrollToOptions {
  const dx = direction === 'right' ? v : direction === 'left' ? -v : 0;
  const dy = direction === 'down' ? v : direction === 'up' ? -v : 0;
  return { left: dx, top: dy, behavior: 'instant' };
}

// --- 3-tier scroll target resolution ---

function resolveScrollTarget(direction: ScrollDirection): Element {
  // Tier 1: last focused element's scrollable ancestor
  const focused = getTrackedElement();
  if (focused) {
    const ancestor = findScrollableAncestor(focused, direction);
    if (ancestor && hasScrollRoom(ancestor, direction)) return ancestor;
  }

  // Tier 2: element under mouse cursor
  const hovered = document.elementFromPoint(lastMouseX, lastMouseY);
  if (hovered) {
    const ancestor = findScrollableAncestor(hovered, direction);
    if (ancestor && hasScrollRoom(ancestor, direction)) return ancestor;
  }

  // Tier 3: page fallback
  return document.scrollingElement ?? document.documentElement;
}

function findScrollableAncestor(start: Element, direction: ScrollDirection): Element | null {
  let node: Element | null = start;
  while (node && node !== document.documentElement) {
    if (isScrollable(node, direction) && hasScrollRoom(node, direction)) {
      return node;
    }
    node = node.parentElement;
  }
  const root = document.scrollingElement ?? document.documentElement;
  if (isScrollable(root, direction) && hasScrollRoom(root, direction)) return root;
  return null;
}

function isScrollable(el: Element, direction: ScrollDirection): boolean {
  const style = getComputedStyle(el);
  if (direction === 'up' || direction === 'down') {
    const overflowY = style.overflowY;
    if (overflowY === 'hidden' || overflowY === 'visible') return false;
    return el.scrollHeight > el.clientHeight;
  }
  const overflowX = style.overflowX;
  if (overflowX === 'hidden' || overflowX === 'visible') return false;
  return el.scrollWidth > el.clientWidth;
}

function hasScrollRoom(el: Element, direction: ScrollDirection): boolean {
  switch (direction) {
    case 'down':
      return el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    case 'up':
      return el.scrollTop > 0;
    case 'left':
      return el.scrollLeft > 0;
    case 'right':
      return el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
  }
}

function stopScrolling(): void {
  state = null;
  clearSafetyTimer();
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}
