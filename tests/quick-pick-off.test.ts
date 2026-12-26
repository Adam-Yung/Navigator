import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { destroyAltHoldHelper, initAltHoldHelper, updateAltHoldSettings } from '../src/content/alt-hold-helper';
import { destroyKeyHandler, initKeyHandler } from '../src/content/key-handler';
import { DEFAULT_SETTINGS } from '../src/shared/constants';

const { computeQuickPick, activateSlot, togglePin } = vi.hoisted(() => ({
  computeQuickPick: vi.fn(() => ({
    slots: [{ kind: 'visible', pinned: false, item: { box: { left: 10, top: 10 } } }],
  })),
  activateSlot: vi.fn(() => ({ kind: 'none' })),
  togglePin: vi.fn(() => ({ kind: 'none' })),
}));
vi.mock('../src/content/quick-pick', () => ({ computeQuickPick, activateSlot, togglePin }));
vi.mock('../src/content/quick-pick-store', () => ({ loadQuickPickStore: () => {}, watchQuickPickStore: () => {} }));

const OFF = { ...DEFAULT_SETTINGS, quickPick: false };
let root: ShadowRoot;
const attachShadow = Element.prototype.attachShadow;
const badges = () => root.querySelectorAll('.qp-badge').length;
const bar = () => root.querySelector('.helper-bar') as HTMLElement;

// Returns whether the page and browser still get the key.
function keydown(key: string, code: string, shiftKey = false): boolean {
  const e = new KeyboardEvent('keydown', { key, code, altKey: true, shiftKey, bubbles: true, cancelable: true });
  return document.dispatchEvent(e);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  // The badges live in a closed shadow root; keep a handle on it.
  Element.prototype.attachShadow = function (init) {
    root = attachShadow.call(this, init);
    return root;
  };
  initKeyHandler(DEFAULT_SETTINGS);
  initAltHoldHelper(DEFAULT_SETTINGS);
});

afterEach(() => {
  destroyAltHoldHelper();
  destroyKeyHandler();
  Element.prototype.attachShadow = attachShadow;
  vi.useRealTimers();
});

it('takes Alt+digit by default', () => {
  expect(keydown('1', 'Digit1')).toBe(false);
  expect(activateSlot).toHaveBeenCalledTimes(1);
});

it('leaves Alt+digit and Alt+Shift+digit to the browser when off', () => {
  updateAltHoldSettings(OFF);
  const seen = vi.fn();
  document.body.addEventListener('keydown', seen);
  document.body.dispatchEvent(
    new KeyboardEvent('keydown', { key: '1', code: 'Digit1', altKey: true, bubbles: true, cancelable: true }),
  );
  expect(seen).toHaveBeenCalledTimes(1);
  for (let d = 0; d <= 9; d++) {
    expect(keydown(String(d), `Digit${d}`)).toBe(true);
    expect(keydown(String(d), `Digit${d}`, true)).toBe(true);
  }
  expect(activateSlot).not.toHaveBeenCalled();
  expect(togglePin).not.toHaveBeenCalled();
});

it('still shows the helper bar when off, without numbers or quick-pick hints', () => {
  updateAltHoldSettings(OFF);
  keydown('Alt', 'AltLeft');
  vi.advanceTimersByTime(OFF.altHelperDelay + 10);
  expect(bar().classList.contains('hidden')).toBe(false);
  expect(bar().textContent).toContain('Lens');
  expect(bar().textContent).not.toContain('Quick pick');
  expect(badges()).toBe(0);
  expect(computeQuickPick).not.toHaveBeenCalled();
});

it('clears numbers on screen when switched off, and takes the keys again when switched back on', () => {
  keydown('Alt', 'AltLeft');
  vi.advanceTimersByTime(DEFAULT_SETTINGS.altHelperDelay + 10);
  expect(badges()).toBe(1);
  updateAltHoldSettings(OFF);
  expect(badges()).toBe(0);
  updateAltHoldSettings(DEFAULT_SETTINGS);
  expect(keydown('1', 'Digit1')).toBe(false);
});
