import { describe, expect, it } from 'vitest';
import { generateHintLabels, getNavDirection, zoneIndexForKey } from '../src/content/hint-mode';

const CHARS = 'asdfghjklqwertyuiopzxcvbnm'.split('');

function isPrefixFree(labels: string[]): boolean {
  return labels.every((a, i) => labels.every((b, j) => i === j || !b.startsWith(a)));
}

describe('generateHintLabels', () => {
  it('uses single chars in order when they suffice', () => {
    expect(generateHintLabels(3, CHARS)).toEqual(['a', 's', 'd']);
    expect(generateHintLabels(26, CHARS)).toEqual(CHARS);
  });

  it('is prefix-free and unique when there are more elements than chars', () => {
    for (const n of [27, 30, 100, 400, 676, 677, 1500]) {
      const labels = generateHintLabels(n, CHARS);
      expect(labels).toHaveLength(n);
      expect(new Set(labels).size).toBe(n);
      expect(isPrefixFree(labels)).toBe(true);
    }
  });

  it('keeps as many short home-row labels as possible and stays short', () => {
    const labels = generateHintLabels(30, CHARS);
    expect(labels.slice(0, 25)).toEqual(CHARS.slice(0, 25));
    expect(labels.slice(25).every((l) => l.length === 2)).toBe(true);
    expect(Math.max(...generateHintLabels(676, CHARS).map((l) => l.length))).toBe(2);
  });

  it('works with a tiny alphabet', () => {
    const labels = generateHintLabels(5, ['a', 'b']);
    expect(isPrefixFree(labels)).toBe(true);
    expect(new Set(labels).size).toBe(5);
  });

  it('falls back to numbers when no usable alphabet is configured', () => {
    expect(generateHintLabels(3, [])).toEqual(['1', '2', '3']);
    expect(generateHintLabels(0, CHARS)).toEqual([]);
  });
});

describe('getNavDirection', () => {
  it('maps physical codes so macOS Option+H (key = dead char) still navigates', () => {
    expect(getNavDirection({ key: '', code: 'KeyH' })).toBe('left');
    expect(getNavDirection({ key: '', code: 'KeyJ' })).toBe('down');
    expect(getNavDirection({ key: '', code: 'KeyK' })).toBe('up');
    expect(getNavDirection({ key: '', code: 'KeyL' })).toBe('right');
    expect(getNavDirection({ key: '', code: 'ArrowLeft' })).toBe('left');
    expect(getNavDirection({ key: '', code: 'KeyQ' })).toBeNull();
  });
});

describe('zoneIndexForKey', () => {
  const base = { ctrlKey: false, metaKey: false };
  it('maps a/s/d/f/g/h by physical code, also with Alt held', () => {
    expect(zoneIndexForKey({ ...base, key: '', code: 'KeyA' })).toBe(0);
    expect(zoneIndexForKey({ ...base, key: '', code: 'KeyH' })).toBe(5);
    expect(zoneIndexForKey({ ...base, key: '', code: 'KeyZ' })).toBe(-1);
    expect(zoneIndexForKey({ ...base, key: '', code: 'Digit1' })).toBe(-1);
  });
  it('ignores ctrl/meta combos', () => {
    expect(zoneIndexForKey({ key: '', ctrlKey: true, metaKey: false, code: 'KeyA' })).toBe(-1);
    expect(zoneIndexForKey({ key: '', ctrlKey: false, metaKey: true, code: 'KeyA' })).toBe(-1);
  });
});

describe('layout-aware keys', () => {
  const base = { ctrlKey: false, metaKey: false };
  it('uses the typed letter by default and the position when physical', () => {
    expect(zoneIndexForKey({ ...base, key: 'a', code: 'KeyQ' })).toBe(0);
    expect(zoneIndexForKey({ ...base, key: 'a', code: 'KeyQ' }, true)).toBe(-1);
    expect(getNavDirection({ key: 'h', code: 'KeyJ' })).toBe('left');
    expect(getNavDirection({ key: 'h', code: 'KeyJ' }, true)).toBe('down');
  });
});
