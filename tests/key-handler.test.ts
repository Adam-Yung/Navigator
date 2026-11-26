import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const toasts: string[] = [];
vi.mock('../src/content/indicator', () => ({
  showToast: (t: string) => toasts.push(t),
  announce: () => {},
  hideIndicator: () => {},
  initIndicator: () => {},
}));

import { initClipboardOps } from '../src/content/clipboard-ops';
import { initKeyHandler, registerKeyHandler } from '../src/content/key-handler';
import { initMarks, isMarksActive } from '../src/content/marks';
import { getActiveMode } from '../src/content/mode-manager';
import { DEFAULT_SETTINGS } from '../src/shared/constants';

function press(init: KeyboardEventInit): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  document.dispatchEvent(e);
  return e;
}

const stolen: string[] = [];
const written: string[] = [];

describe('mode-owned keys', () => {
  beforeAll(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (t: string) => void written.push(t) },
      configurable: true,
    });
    initKeyHandler(DEFAULT_SETTINGS);
    // Registered first, like the always-on Alt handlers, so it would win by order alone.
    registerKeyHandler((e) => {
      if (!e.altKey || (e.code !== 'KeyJ' && e.code !== 'KeyF')) return false;
      stolen.push(e.code);
      return true;
    });
    initClipboardOps(DEFAULT_SETTINGS);
    initMarks(DEFAULT_SETTINGS);
  });

  beforeEach(() => {
    stolen.length = 0;
    written.length = 0;
    toasts.length = 0;
  });

  it('yank mode gets Alt+KeyF before the always-on handlers', async () => {
    document.body.innerHTML = '<a id="l" href="https://example.com/x">x</a>';
    press({ key: 'å', code: 'KeyY', altKey: true });
    expect(getActiveMode()).toBe('yank');
    document.body.innerHTML = '';
    press({ key: 'ƒ', code: 'KeyF', altKey: true });
    expect(stolen).toEqual([]);
    expect(toasts).toContain('No link to copy');
  });

  it('marks prompt gets Alt+KeyJ instead of it being stolen', () => {
    press({ key: 'µ', code: 'KeyM', altKey: true });
    expect(isMarksActive()).toBe(true);
    press({ key: '∆', code: 'KeyJ', altKey: true });
    expect(stolen).toEqual([]);
    expect(toasts).toContain("Mark 'j' set");
    expect(isMarksActive()).toBe(false);
  });

  it('the always-on handler still works when idle', () => {
    press({ key: '∆', code: 'KeyJ', altKey: true });
    expect(stolen).toEqual(['KeyJ']);
  });
});

describe('AltGr typing', () => {
  it('does not toggle the extension when a Polish layout types a Ctrl+Alt letter', async () => {
    const { isExtensionEnabled } = await import('../src/content/key-handler');
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    const e = press({ key: 'ą', code: 'KeyA', ctrlKey: true, altKey: true });
    expect(isExtensionEnabled()).toBe(true);
    expect(e.defaultPrevented).toBe(false);
  });

  it('does not toggle when AltGraph modifier state is on', async () => {
    const { isExtensionEnabled } = await import('../src/content/key-handler');
    document.body.innerHTML = '';
    const e = new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', ctrlKey: true, altKey: true, cancelable: true });
    e.getModifierState = (k: string) => k === 'AltGraph';
    document.dispatchEvent(e);
    expect(isExtensionEnabled()).toBe(true);
  });
});
