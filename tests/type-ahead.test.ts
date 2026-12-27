import { describe, expect, it } from 'vitest';
import { initKeyHandler, suppressTyping } from '../src/content/key-handler';
import { DEFAULT_SETTINGS } from '../src/shared/constants';

function press(init: KeyboardEventInit): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  document.dispatchEvent(e);
  return e;
}

describe('type-ahead after an automatic pick', () => {
  it('swallows the letters and the Enter that finish the word, but no shortcuts', () => {
    initKeyHandler(DEFAULT_SETTINGS);
    suppressTyping(1000);
    expect(press({ key: 'a', code: 'KeyA' }).defaultPrevented).toBe(true);
    expect(press({ key: 'Enter', code: 'Enter' }).defaultPrevented).toBe(true);
    expect(press({ key: 'Enter', code: 'Enter', ctrlKey: true }).defaultPrevented).toBe(false);
    expect(press({ key: 'Tab', code: 'Tab' }).defaultPrevented).toBe(false);
  });
});
