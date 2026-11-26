import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../src/content/indicator', () => ({
  showToast: () => {},
  announce: () => {},
  hideIndicator: () => {},
  initIndicator: () => {},
}));
vi.mock('../src/content/aura-ring', () => ({ hide: () => {}, getTrackedElement: () => null }));

import { initCheatsheet } from '../src/content/cheatsheet';
import { initClipboardOps } from '../src/content/clipboard-ops';
import { escapeAll } from '../src/content/escape';
import { initKeyHandler, registerKeyHandler } from '../src/content/key-handler';
import { initMarks } from '../src/content/marks';
import { initQuickActions } from '../src/content/quick-actions';
import { DEFAULT_SETTINGS } from '../src/shared/constants';

function press(init: KeyboardEventInit): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  document.dispatchEvent(e);
  return e;
}
const esc = () => press({ key: 'Escape', code: 'Escape' });

describe('Escape pass-through with the real handlers', () => {
  beforeAll(() => {
    initKeyHandler(DEFAULT_SETTINGS);
    initClipboardOps(DEFAULT_SETTINGS);
    initMarks(DEFAULT_SETTINGS);
    initCheatsheet(DEFAULT_SETTINGS);
    initQuickActions(DEFAULT_SETTINGS);
    // Same rule as index.ts: swallow Escape only when something was closed.
    registerKeyHandler((e) => e.key === 'Escape' && escapeAll());
  });

  it('returns false and leaves the event alone when idle', () => {
    expect(escapeAll()).toBe(false);
    expect(esc().defaultPrevented).toBe(false);
  });

  it('is swallowed while marks is open', () => {
    press({ key: 'µ', code: 'KeyM', altKey: true });
    expect(esc().defaultPrevented).toBe(true);
    expect(esc().defaultPrevented).toBe(false);
  });

  it('is swallowed while yank is armed', () => {
    document.body.innerHTML = '';
    press({ key: 'å', code: 'KeyY', altKey: true });
    expect(escapeAll()).toBe(true);
    expect(escapeAll()).toBe(false);
  });

  it('is swallowed while the cheatsheet is open', () => {
    press({ key: '?', code: 'Slash', altKey: true, shiftKey: true });
    expect(esc().defaultPrevented).toBe(true);
    expect(esc().defaultPrevented).toBe(false);
  });

  it('is swallowed while quick actions is open', () => {
    press({ key: ' ', code: 'Space', altKey: true });
    expect(esc().defaultPrevented).toBe(true);
    expect(esc().defaultPrevented).toBe(false);
  });
});
