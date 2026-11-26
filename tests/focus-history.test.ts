import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../src/shared/types';

const toasts: string[] = [];
let handler: ((e: KeyboardEvent) => boolean) | null = null;

vi.mock('../src/content/indicator', () => ({
  showToast: (msg: string) => toasts.push(msg),
  announce: () => {},
}));
vi.mock('../src/content/key-handler', () => ({
  registerKeyHandler: (h: (e: KeyboardEvent) => boolean) => {
    handler = h;
    return () => {};
  },
}));
vi.mock('../src/content/aura-ring', () => ({ transitionTo: () => {} }));
vi.mock('../src/content/hover-manager', () => ({ revealElement: () => {} }));

import { destroyFocusHistory, initFocusHistory, pushFocus } from '../src/content/focus-history';

const settings = {
  keybindings: { focusHistoryBack: 'Alt+KeyO', focusHistoryForward: 'Alt+KeyI' },
} as unknown as Settings;

function press(code: string): void {
  handler?.({ code, altKey: true, ctrlKey: false, metaKey: false, shiftKey: false } as KeyboardEvent);
}

describe('focus history messages', () => {
  beforeEach(() => {
    toasts.length = 0;
    destroyFocusHistory();
    document.body.innerHTML = '<button id="a">a</button><button id="b">b</button>';
    initFocusHistory(settings);
  });

  it('says there is no earlier focus at the start of history, not that an element was removed', () => {
    pushFocus(document.getElementById('a') as HTMLElement);
    press('KeyO');
    expect(toasts).toEqual(['No earlier focus']);
  });

  it('says there is no later focus at the end of history', () => {
    pushFocus(document.getElementById('a') as HTMLElement);
    press('KeyI');
    expect(toasts).toEqual(['No later focus']);
  });
});
