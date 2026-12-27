import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrameKey } from '../src/content/frame-relay';
import { DEFAULT_SETTINGS } from '../src/shared/constants';

const press = (code: string, init: KeyboardEventInit = {}) =>
  new KeyboardEvent('keydown', { code, key: code.replace(/^(Key|Digit)/, ''), cancelable: true, ...init });

describe('a frame inside a page', () => {
  let sent: FrameKey[];
  let enabled: boolean;
  let frame: typeof import('../src/content/frame-keys');

  async function start(settings = {}): Promise<void> {
    vi.resetModules();
    sent = [];
    (globalThis as any).chrome = {
      runtime: {
        sendMessage: async (m: { key: FrameKey }) => {
          sent.push(m.key);
          return { enabled };
        },
      },
      storage: {
        sync: { get: async () => ({ settings: { ...DEFAULT_SETTINGS, ...settings } }) },
        onChanged: { addListener: () => {} },
      },
    };
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    frame = await import('../src/content/frame-keys');
    await frame.initFrameKeys();
    await new Promise((r) => setTimeout(r));
    sent.length = 0;
  }

  const down = (e: KeyboardEvent) => {
    frame.onFrameKeydown(e);
    return e.defaultPrevented;
  };

  beforeEach(() => {
    enabled = true;
    document.body.innerHTML = '';
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete (globalThis as any).chrome;
  });

  it('passes on a quick-pick key and keeps it from the frame', async () => {
    await start();
    expect(down(press('Digit3', { altKey: true }))).toBe(true);
    expect(sent).toMatchObject([{ type: 'keydown', init: { code: 'Digit3', altKey: true } }]);
  });

  it('never passes on what is typed', async () => {
    await start();
    document.body.innerHTML = '<input id="f">';
    document.getElementById('f')?.focus();
    expect(down(press('KeyS'))).toBe(false);
    expect(down(press('Digit3'))).toBe(false);
    expect(down(press('KeyC', { ctrlKey: true }))).toBe(false);
    expect(sent).toEqual([]);
  });

  it('leaves the keys alone where Navigator is off, except the on/off shortcut', async () => {
    enabled = false;
    await start();
    expect(down(press('Digit3', { altKey: true }))).toBe(false);
    expect(sent).toEqual([]);
    expect(down(press('KeyA', { altKey: true, ctrlKey: true }))).toBe(true);
  });

  it('leaves the digits alone with quick-pick off', async () => {
    await start({ quickPick: false });
    expect(down(press('Digit3', { altKey: true }))).toBe(false);
  });

  it('says the layer key is let go when another key follows it', async () => {
    await start();
    down(press('AltLeft', { key: 'Alt', altKey: true }));
    down(press('KeyX', { altKey: true }));
    expect(sent.map((k) => [k.type, k.init?.code])).toEqual([
      ['keydown', 'AltLeft'],
      ['keyup', 'AltLeft'],
    ]);
  });

  it('lets go of the layer key when the window is left with it held', async () => {
    await start();
    down(press('AltLeft', { key: 'Alt', altKey: true }));
    window.dispatchEvent(new Event('blur'));
    expect(sent.at(-1)).toMatchObject({ type: 'keyup', init: { code: 'AltLeft' } });
  });

  it('leaves the numbers to the page when a pick takes the keyboard there with the layer key still held', async () => {
    await start();
    down(press('AltLeft', { key: 'Alt', altKey: true }));
    down(press('Digit3', { altKey: true }));
    window.dispatchEvent(new Event('blur'));
    expect(sent.map((k) => k.type)).toEqual(['keydown', 'keydown']);
  });

  it('leaves every key alone in a frame whose own site is switched off', async () => {
    await start({ disabledSites: [`${location.origin}/*`] });
    expect(down(press('Digit3', { altKey: true }))).toBe(false);
    expect(down(press('AltLeft', { key: 'Alt', altKey: true }))).toBe(false);
    expect(sent).toEqual([]);
  });

  it('does not pass on a pin, nor the release of a key it did not pass on', async () => {
    await start();
    expect(down(press('Digit3', { altKey: true, shiftKey: true }))).toBe(false);
    frame.onFrameKeyup(new KeyboardEvent('keyup', { key: 'Alt', code: 'AltLeft' }));
    expect(sent).toEqual([]);
  });

  it('ignores keys a page makes up', async () => {
    await start();
    document.dispatchEvent(press('Digit3', { altKey: true }));
    expect(sent).toEqual([]);
  });
});

describe('the page around it', () => {
  it('takes the keyboard back for a shortcut, not for the held layer key', async () => {
    vi.resetModules();
    const { receiveFrameMessage } = await import('../src/content/frame-relay');
    document.body.innerHTML = '<iframe id="f" tabindex="0"></iframe>';
    const iframe = document.getElementById('f') as HTMLIFrameElement;
    vi.spyOn(window, 'focus').mockImplementation(() => {});
    iframe.focus();
    receiveFrameMessage({ type: 'keydown', layerOnly: true, init: { key: 'Alt', code: 'AltLeft', altKey: true } });
    expect(document.activeElement).toBe(iframe);
    receiveFrameMessage({ type: 'keydown', init: { key: '3', code: 'Digit3', altKey: true } });
    expect(document.activeElement).toBe(document.body);
  });

  it('handles the key as if it was pressed in the page', async () => {
    vi.resetModules();
    const { initKeyHandler, registerKeyHandler } = await import('../src/content/key-handler');
    const { receiveFrameMessage } = await import('../src/content/frame-relay');
    initKeyHandler(DEFAULT_SETTINGS);
    const seen = vi.fn(() => true);
    registerKeyHandler(seen);
    expect(receiveFrameMessage({ type: 'keydown', init: { code: 'Digit3', altKey: true } })).toEqual({ enabled: true });
    expect(seen).toHaveBeenCalledTimes(1);
  });
});
