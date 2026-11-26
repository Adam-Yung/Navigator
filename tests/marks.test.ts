import { describe, expect, it } from 'vitest';
import { markLetter } from '../src/content/marks';

const ev = (init: KeyboardEventInit) => new KeyboardEvent('keydown', init);

describe('markLetter', () => {
  it('reads the letter from code, with Option held on macOS', () => {
    expect(markLetter(ev({ key: 'å', code: 'KeyA', altKey: true }))).toBe('a');
    expect(markLetter(ev({ key: 'b', code: 'KeyB' }))).toBe('b');
  });
  it('follows the typed letter on AZERTY unless physical keys are on', () => {
    expect(markLetter(ev({ key: 'a', code: 'KeyQ' }))).toBe('a');
    expect(markLetter(ev({ key: 'a', code: 'KeyQ' }), true)).toBe('q');
  });
  it('ignores ctrl/meta chords and non-letters', () => {
    expect(markLetter(ev({ code: 'KeyA', ctrlKey: true }))).toBeNull();
    expect(markLetter(ev({ code: 'Digit1' }))).toBeNull();
  });
});
