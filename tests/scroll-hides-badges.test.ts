import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { destroyAltHoldHelper, initAltHoldHelper } from '../src/content/alt-hold-helper';
import { destroyKeyHandler, initKeyHandler } from '../src/content/key-handler';
import { destroyScrollEngine, initScrollEngine } from '../src/content/scroll-engine';
import { DEFAULT_SETTINGS } from '../src/shared/constants';

vi.mock('../src/content/quick-pick', () => ({
  computeQuickPick: () => ({ slots: [{ kind: 'visible', pinned: false, item: { box: { left: 10, top: 10 } } }] }),
}));
vi.mock('../src/content/quick-pick-store', () => ({ loadQuickPickStore: () => {}, watchQuickPickStore: () => {} }));

let root: ShadowRoot;
const attachShadow = Element.prototype.attachShadow;
const badges = () => root.querySelectorAll('.qp-badge').length;
const barHidden = () => root.querySelector('.helper-bar')?.classList.contains('hidden');

function keydown(key: string, code: string): void {
  document.dispatchEvent(new KeyboardEvent('keydown', { key, code, altKey: true, bubbles: true, cancelable: true }));
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'],
  });
  // The badges live in a closed shadow root; keep a handle on it.
  Element.prototype.attachShadow = function (init) {
    root = attachShadow.call(this, init);
    return root;
  };
  document.elementFromPoint = () => null;
  document.documentElement.scrollBy = (() => {}) as typeof document.documentElement.scrollBy;
  initKeyHandler(DEFAULT_SETTINGS);
  initScrollEngine(DEFAULT_SETTINGS);
  initAltHoldHelper(DEFAULT_SETTINGS);
});

afterEach(() => {
  destroyAltHoldHelper();
  destroyScrollEngine();
  destroyKeyHandler();
  Element.prototype.attachShadow = attachShadow;
  vi.useRealTimers();
});

it.each([
  ['j', 'KeyJ'],
  ['k', 'KeyK'],
])('Alt+%s hides the quick-pick numbers at once and they stay away', (key, code) => {
  keydown('Alt', 'AltLeft');
  vi.advanceTimersByTime(DEFAULT_SETTINGS.altHelperDelay + 10);
  expect(badges()).toBe(1);
  keydown(key, code);
  expect(badges()).toBe(0);
  expect(barHidden()).toBe(true);
  vi.advanceTimersByTime(1000);
  expect(badges()).toBe(0);
});

it('numbers do not pop up mid-scroll when the scroll starts before they were due', () => {
  keydown('Alt', 'AltLeft');
  vi.advanceTimersByTime(50);
  keydown('j', 'KeyJ');
  vi.advanceTimersByTime(1000);
  expect(badges()).toBe(0);
});
