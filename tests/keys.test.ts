import { describe, expect, it } from 'vitest';
import { buildComboString } from '../src/shared/keys';

function makeKeyEvent(overrides: Partial<KeyboardEvent> = {}): KeyboardEvent {
  return {
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    shiftKey: false,
    code: 'KeyA',
    ...overrides,
  } as KeyboardEvent;
}

describe('buildComboString', () => {
  it('returns just the code for a plain key', () => {
    expect(buildComboString(makeKeyEvent({ code: 'KeyN' }))).toBe('KeyN');
  });

  it('prepends Ctrl when ctrlKey is true', () => {
    expect(buildComboString(makeKeyEvent({ ctrlKey: true, code: 'KeyN' }))).toBe('Ctrl+KeyN');
  });

  it('prepends Alt when altKey is true', () => {
    expect(buildComboString(makeKeyEvent({ altKey: true, code: 'KeyE' }))).toBe('Alt+KeyE');
  });

  it('prepends Meta when metaKey is true', () => {
    expect(buildComboString(makeKeyEvent({ metaKey: true, code: 'KeyA' }))).toBe('Meta+KeyA');
  });

  it('prepends Shift when shiftKey is true', () => {
    expect(buildComboString(makeKeyEvent({ shiftKey: true, code: 'Enter' }))).toBe('Shift+Enter');
  });

  it('combines multiple modifiers in order', () => {
    const e = makeKeyEvent({ ctrlKey: true, altKey: true, shiftKey: true, code: 'KeyN' });
    expect(buildComboString(e)).toBe('Ctrl+Alt+Shift+KeyN');
  });

  it('handles all four modifiers', () => {
    const e = makeKeyEvent({ ctrlKey: true, altKey: true, metaKey: true, shiftKey: true, code: 'KeyA' });
    expect(buildComboString(e)).toBe('Ctrl+Alt+Meta+Shift+KeyA');
  });

  it('works with Escape code', () => {
    expect(buildComboString(makeKeyEvent({ code: 'Escape' }))).toBe('Escape');
  });
});

import { logicalLetter } from '../src/shared/keys';

describe('logicalLetter', () => {
  it('uses the typed letter on AZERTY', () => {
    expect(logicalLetter({ code: 'KeyQ', key: 'a' }, false)).toBe('a');
    expect(logicalLetter({ code: 'KeyQ', key: 'A' }, false)).toBe('a');
  });
  it('falls back to the code when macOS Option rewrites the key', () => {
    expect(logicalLetter({ code: 'KeyH', key: '˙' }, false)).toBe('h');
  });
  it('uses the code when physical keys are on', () => {
    expect(logicalLetter({ code: 'KeyQ', key: 'a' }, true)).toBe('q');
  });
  it('is null for non-letters', () => {
    expect(logicalLetter({ code: 'Digit1', key: '1' }, false)).toBeNull();
  });
});
