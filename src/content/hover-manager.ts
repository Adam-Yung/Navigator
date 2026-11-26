const MAX_ANCESTORS = 15;
const OPACITY_THRESHOLD = 0.1;
const REVEAL_DEBOUNCE_MS = 100;
const HIDE_DEBOUNCE_MS = 1500;

interface SavedStyle {
  opacity: string;
  visibility: string;
  pointerEvents: string;
  transition: string;
}

let hoveredNodes: HTMLElement[] = [];
const overriddenNodes: Map<HTMLElement, SavedStyle> = new Map();
let lastRevealedEl: HTMLElement | null = null;
let revealTimer: ReturnType<typeof setTimeout> | null = null;
let hideTimer: ReturnType<typeof setTimeout> | null = null;

export function revealElement(el: HTMLElement): void {
  const newChain = getAncestorChain(el);

  const oldSet = new Set(hoveredNodes);
  const newSet = new Set(newChain);

  const toLeave = hoveredNodes.filter((n) => !newSet.has(n));
  const toEnter = newChain.filter((n) => !oldSet.has(n));

  for (let i = toLeave.length - 1; i >= 0; i--) {
    dispatchLeave(toLeave[i], el);
  }

  for (const node of toEnter) {
    dispatchEnter(node, el);
  }

  hoveredNodes = newChain;

  if (hideTimer !== null) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }

  if (el === lastRevealedEl && overriddenNodes.size > 0) {
    scheduleHide();
    return;
  }

  lastRevealedEl = el;

  if (revealTimer !== null) {
    clearTimeout(revealTimer);
  }

  revealTimer = setTimeout(() => {
    revealTimer = null;
    forceVisibilityIfNeeded(el, newChain);
  }, REVEAL_DEBOUNCE_MS);
}

export function cleanup(): void {
  if (revealTimer !== null) {
    clearTimeout(revealTimer);
    revealTimer = null;
  }
  if (hideTimer !== null) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }

  restoreOverrides();

  for (let i = hoveredNodes.length - 1; i >= 0; i--) {
    dispatchLeave(hoveredNodes[i], null);
  }
  hoveredNodes = [];
  lastRevealedEl = null;
}

function needsOverride(computed: CSSStyleDeclaration): boolean {
  return (
    Number.parseFloat(computed.opacity) < OPACITY_THRESHOLD ||
    computed.visibility === 'hidden' ||
    computed.pointerEvents === 'none'
  );
}

function applyOverride(node: HTMLElement): void {
  if (!overriddenNodes.has(node)) {
    overriddenNodes.set(node, {
      opacity: node.style.opacity,
      visibility: node.style.visibility,
      pointerEvents: node.style.pointerEvents,
      transition: node.style.transition,
    });
  }

  const computed = getComputedStyle(node);
  node.style.setProperty('transition', 'none', 'important');
  if (Number.parseFloat(computed.opacity) < OPACITY_THRESHOLD) {
    node.style.setProperty('opacity', '1', 'important');
  }
  if (computed.visibility === 'hidden') {
    node.style.setProperty('visibility', 'visible', 'important');
  }
  if (computed.pointerEvents === 'none') {
    node.style.setProperty('pointer-events', 'auto', 'important');
  }
}

function forceVisibilityIfNeeded(el: HTMLElement, chain: HTMLElement[]): void {
  if (isEffectivelyVisible(el)) {
    scheduleHide();
    return;
  }

  const nodesToOverride = new Set(chain.filter((node) => needsOverride(getComputedStyle(node))));

  for (const node of [...overriddenNodes.keys()]) {
    if (nodesToOverride.has(node)) continue;
    restoreNode(node);
    overriddenNodes.delete(node);
  }

  for (const node of nodesToOverride) applyOverride(node);

  // Without a pending restore the forced styles would outlive the reveal when the same element stays focused.
  scheduleHide();
}

function scheduleHide(): void {
  if (overriddenNodes.size === 0) return;
  if (hideTimer !== null) return;

  hideTimer = setTimeout(() => {
    hideTimer = null;
    restoreOverrides();
  }, HIDE_DEBOUNCE_MS);
}

function restoreOverrides(): void {
  for (const [node] of overriddenNodes) {
    restoreNode(node);
  }
  overriddenNodes.clear();
}

function restoreNode(node: HTMLElement): void {
  const saved = overriddenNodes.get(node);
  if (!saved) return;

  if (saved.transition) {
    node.style.transition = saved.transition;
  } else {
    node.style.removeProperty('transition');
  }

  if (saved.opacity) {
    node.style.opacity = saved.opacity;
  } else {
    node.style.removeProperty('opacity');
  }

  if (saved.visibility) {
    node.style.visibility = saved.visibility;
  } else {
    node.style.removeProperty('visibility');
  }

  if (saved.pointerEvents) {
    node.style.pointerEvents = saved.pointerEvents;
  } else {
    node.style.removeProperty('pointer-events');
  }
}

function isEffectivelyVisible(el: HTMLElement): boolean {
  let current: HTMLElement | null = el;
  let depth = 0;

  while (current && current !== document.documentElement && depth < MAX_ANCESTORS) {
    const computed = getComputedStyle(current);
    if (Number.parseFloat(computed.opacity) < OPACITY_THRESHOLD) return false;
    if (computed.visibility === 'hidden') return false;
    current = current.parentElement;
    depth++;
  }

  return true;
}

function getAncestorChain(el: HTMLElement): HTMLElement[] {
  const chain: HTMLElement[] = [el];
  let current: HTMLElement | null = el.parentElement;
  let depth = 0;

  while (current && current !== document.documentElement && depth < MAX_ANCESTORS) {
    chain.push(current);
    current = current.parentElement;
    depth++;
  }

  return chain;
}

function getCenter(el: HTMLElement): { x: number; y: number } {
  const rect = el.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function dispatchEnter(node: HTMLElement, refEl: HTMLElement): void {
  const { x, y } = getCenter(refEl);

  node.dispatchEvent(
    new PointerEvent('pointerenter', {
      bubbles: false,
      composed: true,
      clientX: x,
      clientY: y,
      pointerType: 'mouse',
    }),
  );

  node.dispatchEvent(
    new MouseEvent('mouseenter', {
      bubbles: false,
      composed: true,
      clientX: x,
      clientY: y,
    }),
  );
}

function dispatchLeave(node: HTMLElement, refEl: HTMLElement | null): void {
  const { x, y } = refEl ? getCenter(refEl) : { x: 0, y: 0 };

  node.dispatchEvent(
    new PointerEvent('pointerleave', {
      bubbles: false,
      composed: true,
      clientX: x,
      clientY: y,
      pointerType: 'mouse',
    }),
  );

  node.dispatchEvent(
    new MouseEvent('mouseleave', {
      bubbles: false,
      composed: true,
      clientX: x,
      clientY: y,
    }),
  );
}
