import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { destroyKeyHandler, initKeyHandler } from '../src/content/key-handler';
import { destroyScrollEngine, initScrollEngine } from '../src/content/scroll-engine';
import { DEFAULT_SETTINGS } from '../src/shared/constants';

let scrolled = 0;

function press(type: 'keydown' | 'keyup', code = 'KeyJ', repeat = false): void {
  const key = code === 'AltLeft' ? 'Alt' : code.slice(3).toLowerCase();
  document.dispatchEvent(new KeyboardEvent(type, { key, code, altKey: true, repeat, bubbles: true, cancelable: true }));
}

function tapKey(code = 'KeyJ'): void {
  press('keydown', code);
  vi.advanceTimersByTime(60);
  press('keyup', code);
}

function during(ms: number): number {
  const before = scrolled;
  vi.advanceTimersByTime(ms);
  return scrolled - before;
}

function expectAtRest(): void {
  expect(during(500)).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'],
  });
  scrolled = 0;
  document.elementFromPoint = () => null;
  document.documentElement.scrollBy = ((o: ScrollToOptions) => {
    scrolled += o.top ?? 0;
  }) as typeof document.documentElement.scrollBy;
  initKeyHandler(DEFAULT_SETTINGS);
  initScrollEngine(DEFAULT_SETTINGS);
});

afterEach(() => {
  destroyScrollEngine();
  destroyKeyHandler();
  vi.useRealTimers();
});

describe('Alt+J / Alt+K', () => {
  it('scrolls a bit for one tap and comes to rest', () => {
    tapKey();
    vi.advanceTimersByTime(1500);
    expect(scrolled).toBeGreaterThan(80);
    expect(scrolled).toBeLessThan(140);
    expectAtRest();
  });

  it('keeps scrolling while the key is held and glides to a stop on release', () => {
    press('keydown');
    vi.advanceTimersByTime(400);
    for (let i = 0; i < 20; i++) {
      press('keydown', 'KeyJ', true);
      vi.advanceTimersByTime(50);
    }
    expect(during(100)).toBeGreaterThan(300);
    press('keyup');
    expect(during(100)).toBeGreaterThan(0);
    vi.advanceTimersByTime(1500);
    expectAtRest();
  });

  it('does not count key repeats as taps', () => {
    press('keydown');
    for (let i = 0; i < 4; i++) press('keydown', 'KeyJ', true);
    press('keyup');
    vi.advanceTimersByTime(1500);
    expect(scrolled).toBeLessThan(140);
  });

  it('turns around at once on the opposite key', () => {
    for (let i = 0; i < 5; i++) {
      tapKey();
      vi.advanceTimersByTime(60);
    }
    press('keydown', 'KeyK');
    expect(during(100)).toBeLessThan(0);
  });

  it('stops a hold when Alt is released first', () => {
    press('keydown');
    vi.advanceTimersByTime(600);
    press('keyup', 'AltLeft');
    vi.advanceTimersByTime(1500);
    expectAtRest();
  });
});
