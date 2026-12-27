import { describe, expect, it } from 'vitest';
import { checkCombo, collectPins, pinSlotName, withPinCleared } from '../src/options/helpers';
import { DEFAULT_KEYBINDINGS } from '../src/shared/constants';

describe('checkCombo', () => {
  it('refuses a combo already bound elsewhere', () => {
    expect(checkCombo('picker', DEFAULT_KEYBINDINGS.tabPicker, DEFAULT_KEYBINDINGS)).toEqual({
      ok: false,
      reason: 'conflict',
      other: 'tabPicker',
    });
  });
  it('refuses a bare key', () => {
    expect(checkCombo('picker', 'KeyJ', DEFAULT_KEYBINDINGS)).toEqual({ ok: false, reason: 'needs-modifier' });
    expect(checkCombo('picker', 'Shift+KeyJ', DEFAULT_KEYBINDINGS).ok).toBe(false);
  });
  it('accepts its own current combo and a free Alt combo', () => {
    expect(checkCombo('picker', DEFAULT_KEYBINDINGS.picker, DEFAULT_KEYBINDINGS).ok).toBe(true);
    expect(checkCombo('picker', 'Alt+KeyZ', DEFAULT_KEYBINDINGS).ok).toBe(true);
  });
});

describe('quick-pick pins', () => {
  const rec = (pins: any[]) => ({ slots: Array(10).fill('k'), pins, t: 1 });
  const pins = Array(10).fill(null);
  pins[0] = { key: 'a', label: 'Login' };
  pins[9] = { key: 'b', label: 'Search' };

  it('lists only hosts with a non-null pin, labelled Alt+N', () => {
    const out = collectPins({ 'qp:b.com': rec(pins), 'qp:a.com': rec(Array(10).fill(null)), other: {} });
    expect(out).toHaveLength(1);
    expect(out[0].host).toBe('b.com');
    expect(out[0].pins.map((p) => pinSlotName(p.index, 'Alt+Digits'))).toEqual(['Alt+1', 'Alt+0']);
  });
  it('clears one pin or all, keeping slots', () => {
    const one = withPinCleared(rec(pins), 0);
    expect(one.pins[0]).toBeNull();
    expect(one.pins[9]).not.toBeNull();
    const all = withPinCleared(rec(pins), 'all');
    expect(all.pins.every((p) => p === null)).toBe(true);
    expect(all.slots).toEqual(rec(pins).slots);
  });
});
