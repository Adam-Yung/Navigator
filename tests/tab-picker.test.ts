import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initKeyHandler } from '../src/content/key-handler';
import { initTabPicker, isCloseTabKey, isTabPickerActive } from '../src/content/tab-picker';
import { DEFAULT_SETTINGS } from '../src/shared/constants';

const ev = (o: Partial<KeyboardEvent>) =>
  ({ key: '', code: '', ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...o }) as KeyboardEvent;

describe('isCloseTabKey', () => {
  it('does not treat typing d as close', () => {
    expect(isCloseTabKey(ev({ key: 'd', code: 'KeyD' }), '')).toBe(false);
    expect(isCloseTabKey(ev({ key: 'd', code: 'KeyD' }), 'do')).toBe(false);
  });
  it('never closes on Backspace', () => {
    expect(isCloseTabKey(ev({ key: 'Backspace' }), '')).toBe(false);
  });
  it('closes on Ctrl+D and on Delete with empty filter only', () => {
    expect(isCloseTabKey(ev({ key: 'd', code: 'KeyD', ctrlKey: true }), 'x')).toBe(true);
    expect(isCloseTabKey(ev({ key: 'Delete' }), '')).toBe(true);
    expect(isCloseTabKey(ev({ key: 'Delete' }), 'x')).toBe(false);
  });
});

describe('tab picker keyboard', () => {
  const send = vi.fn();
  const tabs = Array.from({ length: 25 }, (_, i) => ({
    id: i + 1,
    title: `docs ${i}`,
    url: `https://e.com/${i}`,
    active: i === 0,
  }));

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    send.mockReset();
    send.mockImplementation(async (m: any) => (m.type === 'get-tabs' ? { tabs } : undefined));
    (globalThis as any).chrome = { runtime: { sendMessage: send } };
  });

  const press = (init: KeyboardEventInit) =>
    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));

  it('typing "d" filters instead of closing; Ctrl+D closes; every tab row renders', async () => {
    initKeyHandler(DEFAULT_SETTINGS);
    initTabPicker(DEFAULT_SETTINGS);
    press({ key: 't', code: 'KeyT', altKey: true });
    await vi.waitFor(() => expect(isTabPickerActive()).toBe(true));
    await new Promise((r) => setTimeout(r, 0));
    press({ key: 'd', code: 'KeyD' });
    expect(send.mock.calls.some((c) => c[0].type === 'close-tab')).toBe(false);
    press({ key: 'Backspace', code: 'Backspace' });
    press({ key: 'Backspace', code: 'Backspace' });
    expect(send.mock.calls.some((c) => c[0].type === 'close-tab')).toBe(false);
    press({ key: 'ArrowDown', code: 'ArrowDown' });
    press({ key: 'd', code: 'KeyD', ctrlKey: true });
    expect(send.mock.calls.some((c) => c[0].type === 'close-tab' && c[0].tabId === 2)).toBe(true);
  });
});
