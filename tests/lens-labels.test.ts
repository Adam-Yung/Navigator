import { describe, expect, it } from 'vitest';
import { assignLabels } from '../src/content/lens/labels';

const none = (n: number) => new Array<string | undefined>(n).fill(undefined);

function isPrefixFree(labels: string[]): boolean {
  const set = labels.filter(Boolean);
  return set.every((a) => set.every((b) => a === b || !b.startsWith(a)));
}

describe('assignLabels', () => {
  it('gives the best keys to the best-ranked targets', () => {
    expect(assignLabels({ alphabet: 'asdf', blocked: '', prefer: none(3) })).toEqual(['a', 's', 'd']);
  });

  it('never starts a label with a character that would extend the query', () => {
    const labels = assignLabels({ alphabet: 'asdfgh', blocked: 'as', prefer: none(4) });
    expect(labels).toEqual(['d', 'f', 'g', 'h']);
  });

  it('spills into two-key labels that stay prefix-free and unique', () => {
    const labels = assignLabels({ alphabet: 'asdf', blocked: '', prefer: none(9) });
    expect(new Set(labels).size).toBe(9);
    expect(labels.every(Boolean)).toBe(true);
    expect(isPrefixFree(labels)).toBe(true);
    // The first targets still get one key.
    expect(labels[0]).toBe('a');
    expect(labels[1]).toHaveLength(1);
  });

  it('a two-key label may use a blocked character second, never first', () => {
    const labels = assignLabels({ alphabet: 'asdf', blocked: 'a', prefer: none(8) });
    expect(labels.every((l) => l && l[0] !== 'a')).toBe(true);
    expect(labels.some((l) => l[1] === 'a')).toBe(true);
  });

  it('keeps a preferred label when it is still allowed', () => {
    const labels = assignLabels({ alphabet: 'asdf', blocked: '', prefer: [undefined, 'a', undefined] });
    expect(labels).toEqual(['s', 'a', 'd']);
  });

  it('drops a preferred label that is blocked, taken, or outside the alphabet', () => {
    expect(assignLabels({ alphabet: 'asdf', blocked: 'a', prefer: ['a', undefined] })).toEqual(['s', 'd']);
    expect(assignLabels({ alphabet: 'asdf', blocked: '', prefer: ['s', 's'] })).toEqual(['s', 'a']);
    expect(assignLabels({ alphabet: 'asdf', blocked: '', prefer: ['z'] })).toEqual(['a']);
  });

  it('a kept two-key label reserves its prefix', () => {
    const labels = assignLabels({ alphabet: 'asdf', blocked: '', prefer: ['fa', undefined, undefined, undefined] });
    expect(labels[0]).toBe('fa');
    expect(labels.slice(1)).toEqual(['a', 's', 'd']);
    expect(isPrefixFree(labels)).toBe(true);
  });

  it('leaves targets unlabelled when no key is free', () => {
    expect(assignLabels({ alphabet: 'as', blocked: 'as', prefer: none(2) })).toEqual(['', '']);
  });

  it('labels as many as the keys allow and no more', () => {
    const labels = assignLabels({ alphabet: 'as', blocked: '', prefer: none(7) });
    expect(labels.filter(Boolean)).toHaveLength(4);
    expect(isPrefixFree(labels)).toBe(true);
  });
});
