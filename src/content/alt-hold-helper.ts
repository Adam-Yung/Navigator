import { comboToDisplayKey } from '../shared/keys';
import { slotLabel } from '../shared/quick-pick-record';
import type { Settings } from '../shared/types';
import { showToast } from './indicator';
import { deepActiveElement, registerKeyHandler, registerKeyupHandler } from './key-handler';
import {
  activateSlot,
  computeQuickPick,
  type PickOutcome,
  type PinOutcome,
  type QuickPickState,
  togglePin,
} from './quick-pick';
import { loadQuickPickStore, watchQuickPickStore } from './quick-pick-store';
import { UI } from './ui-tokens';
import { viewportSize } from './viewport';

let host: HTMLElement | null = null;
let shadow: ShadowRoot | null = null;
let bar: HTMLElement | null = null;
let badgesContainer: HTMLElement | null = null;
let settings: Settings | null = null;
let holdTimer: ReturnType<typeof setTimeout> | null = null;
let visible = false;
// What the badges show is exactly what the digit activates: one computation, no second scan in between.
let snapshot: QuickPickState | null = null;
let unregisterDown: (() => void) | null = null;
let unregisterUp: (() => void) | null = null;

const IS_MAC = /mac/i.test((navigator as any).userAgentData?.platform ?? navigator.platform ?? '');
const BADGE_SIZE = 20;

export function initAltHoldHelper(initialSettings: Settings): void {
  settings = initialSettings;
  createDOM();
  unregisterDown = registerKeyHandler(handleKeydown);
  unregisterUp = registerKeyupHandler(handleKeyup);
  window.addEventListener('blur', onFocusLost);
  window.addEventListener('focus', onFocusRegained);
  document.addEventListener('visibilitychange', onVisibilityChange);
  loadQuickPickStore(location.host);
  watchQuickPickStore();
}

export function updateAltHoldSettings(newSettings: Settings): void {
  settings = newSettings;
  if (!settings.quickPick) cancelAltHoldTimer();
  if (bar) bar.innerHTML = buildBarHTML();
}

export function destroyAltHoldHelper(): void {
  hideHelper();
  window.removeEventListener('blur', onFocusLost);
  window.removeEventListener('focus', onFocusRegained);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  if (host) {
    host.remove();
    host = null;
  }
  if (unregisterDown) unregisterDown();
  if (unregisterUp) unregisterUp();
}

export function cancelAltHoldTimer(): void {
  cancelTimer();
  if (visible) hideHelper();
}

function buildBarHTML(): string {
  if (!settings) return '';
  const k = settings.keybindings;
  const d = comboToDisplayKey;
  const quickPick = settings.quickPick
    ? `<span class="helper-item"><kbd>1–0</kbd> Quick pick</span>
      <span class="helper-item"><kbd>⇧ 1–0</kbd> Pin focused</span>`
    : '';
  return `
    <div class="helper-row">
      ${quickPick}
      <span class="helper-item"><kbd>${d(k.picker)}</kbd> Lens</span>
      <span class="helper-item"><kbd>${d(k.search)}</kbd> Search</span>
      <span class="helper-item"><kbd>${d(k.tabPicker)}</kbd> Tabs</span>
      <span class="helper-item"><kbd>${d(k.quickActions)}</kbd> Actions</span>
      <span class="helper-item"><kbd>${d(k.caretMode)}</kbd> Select</span>
      <span class="helper-item"><kbd>?</kbd> Help</span>
    </div>
  `;
}

function createDOM(): void {
  const existing = document.getElementById('navigator-alt-helper-host');
  if (existing) existing.remove();

  host = document.createElement('div');
  host.id = 'navigator-alt-helper-host';
  host.style.cssText = `position:fixed;top:0;left:0;width:0;height:0;z-index:${UI.zIndex.panel};pointer-events:none;`;
  shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = getStyles();
  shadow.appendChild(style);

  badgesContainer = document.createElement('div');
  badgesContainer.className = 'badges-container';
  shadow.appendChild(badgesContainer);

  bar = document.createElement('div');
  bar.className = 'helper-bar hidden';
  bar.innerHTML = buildBarHTML();
  shadow.appendChild(bar);
  document.documentElement.appendChild(host);
}

const isAltKey = (e: KeyboardEvent): boolean => e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight';

// Slot index for Alt+1..9 / Alt+0, or -1. Ctrl+Alt is AltGr on Windows layouts (typing), Meta is the OS.
export function quickPickIndex(e: KeyboardEvent): number {
  if (!e.altKey || e.ctrlKey || e.metaKey || !/^Digit[0-9]$/.test(e.code)) return -1;
  const digit = Number(e.code.slice(5));
  return digit === 0 ? 9 : digit - 1;
}

// Narrower than key-handler's isEditableActive: a focused checkbox or button cannot receive typed characters.
function isTextEntry(node: HTMLElement | null): boolean {
  if (!node) return false;
  if (node.isContentEditable || node.tagName === 'TEXTAREA') return true;
  if (node.tagName !== 'INPUT') return ['textbox', 'searchbox', 'combobox'].includes(node.getAttribute('role') || '');
  return !['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'color', 'file'].includes(
    (node as HTMLInputElement).type,
  );
}

// On macOS layouts where Option+digit types an ASCII character ("[" "{" "|" "@" on German or French
// layouts), that character is something the user is typing: leave it to the text field. US layouts give
// "¡™£", which nobody types on purpose, so quick-pick keeps the key.
export function yieldsToTyping(e: KeyboardEvent, editable: boolean, mac = IS_MAC): boolean {
  return mac && editable && /^[\x21-\x7e]$/.test(e.key) && !/^[0-9]$/.test(e.key);
}

function handleKeydown(e: KeyboardEvent): boolean {
  if (isAltKey(e)) {
    if (settings?.showAltHelper && !holdTimer && !visible) armHold(settings.altHelperDelay, true);
    return false;
  }
  // Switched off, Alt+digit is like any other key we do not own: the browser gets it (Firefox on Linux switches tabs).
  const idx = settings?.quickPick ? quickPickIndex(e) : -1;
  if (idx < 0 || yieldsToTyping(e, isTextEntry(deepActiveElement() as HTMLElement | null))) {
    cancelAltHoldTimer();
    return false;
  }
  if (!e.repeat) handleQuickPickKey(idx, e.shiftKey);
  return true;
}

function handleQuickPickKey(idx: number, shift: boolean): void {
  cancelTimer();
  if (shift) {
    reportPin(togglePin(idx), idx);
    if (visible) showBadges();
    return;
  }
  const state = visible && snapshot ? snapshot : computeQuickPick();
  hideHelper();
  reportPick(activateSlot(state, idx), idx);
  // Alt is still down: bring the numbers back for the page as it is after the click.
  if (settings?.showAltHelper) armHold(Math.max(settings.altHelperDelay, 350), false);
}

function handleKeyup(e: KeyboardEvent): void {
  if (isAltKey(e)) cancelAltHoldTimer();
}

function onFocusLost(): void {
  cancelAltHoldTimer();
}

function onVisibilityChange(): void {
  if (document.hidden) cancelAltHoldTimer();
}

function onFocusRegained(): void {
  cancelTimer();
}

function armHold(delay: number, withBar: boolean): void {
  cancelTimer();
  holdTimer = setTimeout(() => showHelper(withBar), delay);
}

function showHelper(withBar: boolean): void {
  holdTimer = null;
  visible = true;
  if (bar && withBar) bar.classList.remove('hidden');
  showBadges();
}

function hideHelper(): void {
  visible = false;
  snapshot = null;
  if (bar) bar.classList.add('hidden');
  removeBadges();
}

function reportPick(outcome: PickOutcome, idx: number): void {
  const key = `Alt+${slotLabel(idx)}`;
  if (outcome.kind === 'activated') {
    flash(outcome.el);
    showToast(`${key} · ${outcome.name}`, 1000, 'info');
  } else if (outcome.kind === 'pinned-missing') {
    showToast(`${key} is pinned to “${outcome.label}”, which isn't on this page`, 2200, 'error');
  } else {
    showToast(`Nothing on ${key} here`, 1200, 'info');
  }
}

function reportPin(outcome: PinOutcome, idx: number): void {
  const key = `Alt+${slotLabel(idx)}`;
  if (outcome.kind === 'pinned') showToast(`Pinned “${outcome.name}” to ${key} on ${location.host}`, 2200, 'success');
  else if (outcome.kind === 'unpinned') showToast(`Unpinned “${outcome.name}” from ${key}`, 1800, 'info');
  else if (outcome.kind === 'ambiguous')
    showToast(`Can't pin “${outcome.name}”: the page has several identical ones`, 2600, 'error');
  else showToast('Focus an element first (Tab or the Lens), then Alt+Shift+number to pin it', 2600, 'info');
}

// Badges sit on the element's top-left corner, kept inside the viewport and nudged right when two would overlap
// (a row and the first control inside it often share a corner).
export function placeBadges(
  boxes: { left: number; top: number }[],
  vw: number,
  vh: number,
): { left: number; top: number }[] {
  const placed: { left: number; top: number }[] = [];
  for (const b of boxes) {
    let left = Math.min(Math.max(b.left + 2, 2), vw - BADGE_SIZE - 2);
    const top = Math.min(Math.max(b.top + 2, 2), vh - BADGE_SIZE - 2);
    while (placed.some((p) => Math.abs(p.top - top) < BADGE_SIZE && Math.abs(p.left - left) < BADGE_SIZE)) {
      left += BADGE_SIZE + 2;
    }
    placed.push({ left, top });
  }
  return placed;
}

function showBadges(): void {
  if (!badgesContainer || !settings?.quickPick) return;
  removeBadges();
  snapshot = computeQuickPick();
  const shown = snapshot.slots
    .map((slot, idx) => ({ slot, idx }))
    .filter(
      (s): s is { slot: Extract<NonNullable<typeof s.slot>, { kind: 'visible' }>; idx: number } =>
        s.slot?.kind === 'visible',
    );
  const { vw, vh } = viewportSize();
  const positions = placeBadges(
    shown.map((s) => s.slot.item.box),
    vw,
    vh,
  );
  shown.forEach(({ slot, idx }, i) => {
    const badge = document.createElement('div');
    badge.className = slot.pinned ? 'qp-badge pinned' : 'qp-badge';
    badge.textContent = slotLabel(idx);
    badge.style.top = `${positions[i].top}px`;
    badge.style.left = `${positions[i].left}px`;
    badgesContainer?.appendChild(badge);
  });
}

function removeBadges(): void {
  if (badgesContainer) badgesContainer.innerHTML = '';
}

// A brief outline on the element that was just activated, so the user sees what Alt+N hit.
function flash(el: HTMLElement): void {
  if (!shadow || !el.isConnected) return;
  const r = el.getBoundingClientRect();
  const ring = document.createElement('div');
  ring.className = 'qp-flash';
  ring.style.cssText = `top:${r.top}px;left:${r.left}px;width:${r.width}px;height:${r.height}px;`;
  shadow.appendChild(ring);
  setTimeout(() => ring.remove(), 600);
}

function cancelTimer(): void {
  if (holdTimer) {
    clearTimeout(holdTimer);
    holdTimer = null;
  }
}

function getStyles(): string {
  return `
    .badges-container {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      pointer-events: none;
    }
    .qp-flash {
      position: fixed;
      border-radius: 6px;
      box-shadow: 0 0 0 2px ${UI.colors.accent}, 0 0 16px 2px ${UI.colors.accentGlow};
      pointer-events: none;
      animation: qp-flash 600ms ${UI.anim.easeFastOut} forwards;
    }
    @keyframes qp-flash {
      from { opacity: 1; }
      to   { opacity: 0; }
    }
    .qp-badge.pinned {
      background: rgba(20, 150, 110, 0.95);
    }
    .qp-badge.pinned::after {
      content: '';
      position: absolute;
      top: -3px;
      right: -3px;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #fff;
      box-shadow: 0 0 0 1.5px rgba(20, 150, 110, 1);
    }
    .qp-badge {
      position: fixed;
      width: 20px;
      height: 20px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(100, 80, 255, 0.9);
      color: #fff;
      font: bold 11px ${UI.font.mono};
      border-radius: 5px;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4), 0 0 0 1px rgba(255, 255, 255, 0.1) inset;
      pointer-events: none;
      animation: badge-in ${UI.anim.entryDuration} ${UI.anim.easeSpring} both;
    }
    @keyframes badge-in {
      from { transform: scale(0); opacity: 0; }
      to   { transform: scale(1); opacity: 1; }
    }
    .helper-bar {
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      padding: 8px 24px;
      background: ${UI.colors.bg};
      border-top: 1px solid ${UI.colors.border};
      border-radius: 12px 12px 0 0;
      backdrop-filter: ${UI.backdrop};
      box-shadow: 0 -4px 20px rgba(0,0,0,0.3);
      display: flex;
      flex-direction: row;
      align-items: center;
      justify-content: center;
      gap: 0;
      overflow-x: auto;
      transition: opacity 120ms ${UI.anim.easeFastOut}, transform 120ms ${UI.anim.easeFastOut};
      pointer-events: none;
    }
    .helper-bar.hidden {
      opacity: 0;
      transform: translateY(8px);
    }
    .helper-row {
      display: flex;
      gap: 24px;
      align-items: center;
      flex-wrap: nowrap;
    }
    .helper-item {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: ${UI.colors.textMuted};
      font: ${UI.font.sizeSm} ${UI.font.base};
    }
    kbd {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 4px;
      background: ${UI.colors.accentDim};
      border: 1px solid ${UI.colors.border};
      border-radius: ${UI.radius.badge};
      font: 600 ${UI.font.sizeXs} ${UI.font.mono};
      color: ${UI.colors.text};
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
