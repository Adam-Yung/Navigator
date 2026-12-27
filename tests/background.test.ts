import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('background: get-tabs', () => {
  let onMessage: (message: any, sender: any, sendResponse: (r: any) => void) => boolean;
  const query = vi.fn();
  const sendMessage = vi.fn();

  beforeEach(async () => {
    vi.resetModules();
    const event = () => ({ addListener: vi.fn() });
    const runtime = { onInstalled: event(), onMessage: event(), openOptionsPage: vi.fn() };
    (globalThis as any).chrome = { runtime, tabs: { query, sendMessage }, storage: {}, action: { onClicked: event() } };
    await import('../src/background/index');
    onMessage = runtime.onMessage.addListener.mock.calls[0][0];
  });

  const ask = () => new Promise<any>((resolve) => onMessage({ type: 'get-tabs' }, {}, resolve));

  it('sends the page only what the Tab Picker shows', async () => {
    const shown = {
      id: 7,
      title: 'Docs',
      url: 'https://e.com/',
      favIconUrl: 'https://e.com/i.png',
      active: true,
      pinned: false,
      audible: false,
    };
    query.mockResolvedValue([{ ...shown, incognito: true, lastAccessed: 1, openerTabId: 3, sessionId: 'x' }]);
    expect(await ask()).toEqual({ tabs: [shown] });
    expect(query).toHaveBeenCalledWith({ currentWindow: true });
  });

  it('answers with an empty list when the query fails', async () => {
    query.mockRejectedValue(new Error('no window'));
    expect(await ask()).toEqual({ tabs: [] });
  });

  it("passes a frame's key to the page around it, and nowhere else", async () => {
    sendMessage.mockResolvedValue({ enabled: true });
    const message = { type: 'frame-key', key: { type: 'focus' } };
    const reply = await new Promise((resolve) => onMessage(message, { tab: { id: 7 }, frameId: 3 }, resolve));
    expect(reply).toEqual({ enabled: true });
    expect(sendMessage).toHaveBeenCalledWith(7, message, { frameId: 0 });
  });
});
