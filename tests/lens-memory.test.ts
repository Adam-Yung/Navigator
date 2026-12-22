import { beforeEach, describe, expect, it } from 'vitest';
import {
  blankRecord,
  boostFor,
  boostOf,
  hostsToPrune,
  type LensRecord,
  labelFor,
  learnedFor,
  normalizeRecord,
  recordPick,
  resetLensMemoryForTests,
  trimRecord,
} from '../src/content/lens/memory';

describe('lens memory', () => {
  beforeEach(() => {
    resetLensMemoryForTests();
  });

  it('remembers the label, the use and the choice for a query', () => {
    expect(boostFor('k1')).toBe(0);
    recordPick({ key: 'k1', label: 'j', query: 'se' });
    expect(labelFor('k1')).toBe('j');
    expect(learnedFor('se')).toBe('k1');
    expect(learnedFor('')).toBeUndefined();
    expect(boostFor('k1')).toBeGreaterThan(0);
  });

  it('a later choice for the same query replaces the earlier one', () => {
    recordPick({ key: 'k1', query: 'se' });
    recordPick({ key: 'k2', query: 'se' });
    expect(learnedFor('se')).toBe('k2');
  });

  it('boost grows with use, is capped, and fades when unused', () => {
    expect(boostOf([1, 100], 100)).toBeLessThan(boostOf([8, 100], 100));
    expect(boostOf([100000, 100], 100)).toBe(12);
    expect(boostOf([8, 100], 130)).toBeCloseTo(boostOf([8, 100], 100) / 2);
    expect(boostOf(undefined, 100)).toBe(0);
  });

  it('coerces stored junk', () => {
    expect(normalizeRecord(null)).toEqual(blankRecord());
    expect(normalizeRecord({ f: { a: [2, 5], b: 'x' }, l: { a: 'j', b: 3 }, q: [], t: 'no' })).toEqual({
      f: { a: [2, 5] },
      l: { a: 'j' },
      q: {},
      t: 0,
    });
  });

  it('trims the least recently used targets with their labels and queries', () => {
    const r: LensRecord = blankRecord();
    for (let i = 0; i < 320; i++) {
      r.f[`k${i}`] = [1, i];
      r.l[`k${i}`] = 'a';
      r.q[`q${i}`] = `k${i}`;
    }
    trimRecord(r);
    expect(Object.keys(r.f)).toHaveLength(300);
    expect(r.f.k0).toBeUndefined();
    expect(r.l.k0).toBeUndefined();
    expect(r.q.q0).toBeUndefined();
    expect(r.f.k319).toBeDefined();
    expect(Object.keys(r.q).length).toBeLessThanOrEqual(200);
  });

  it('prunes hosts that are stale, and only its own keys', () => {
    const now = 200 * 24 * 60 * 60 * 1000;
    const items = {
      'lens:old.example': { t: now - 100 * 24 * 60 * 60 * 1000 },
      'lens:new.example': { t: now - 1000 },
      'qp:old.example': { t: 0 },
    };
    expect(hostsToPrune(items, now)).toEqual(['lens:old.example']);
  });
});
