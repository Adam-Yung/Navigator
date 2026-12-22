import { describe, expect, it } from 'vitest';
import { advance, atRest, type Motion, restingMotion, tap } from '../src/content/scroll-motion';

const TUNING = { base: 12, max: 80, glide: 0.9 };

/** Taps every `gap` ms and returns the distance covered in each gap. */
function tapEvery(m: Motion, gap: number, count: number, start = 0, frame = 1000 / 60): number[] {
  const perGap: number[] = [];
  let t = start;
  for (let i = 0; i < count; i++) {
    tap(m, start + i * gap, TUNING);
    let covered = 0;
    for (; t < start + (i + 1) * gap; t += frame) covered += advance(m, frame, false, TUNING);
    perGap.push(covered);
  }
  return perGap;
}

function coast(m: Motion, frame = 1000 / 60): number {
  let covered = 0;
  while (!atRest(m)) covered += advance(m, frame, false, TUNING);
  return covered;
}

describe('scroll motion', () => {
  it('moves a little for one tap, then stops', () => {
    const m = restingMotion();
    tap(m, 0, TUNING);
    const covered = coast(m);
    expect(covered).toBeGreaterThan(80);
    expect(covered).toBeLessThan(140);
  });

  it('eases in instead of starting at full speed', () => {
    const m = restingMotion();
    tap(m, 0, TUNING);
    const first = advance(m, 1000 / 60, false, TUNING);
    const second = advance(m, 1000 / 60, false, TUNING);
    expect(second).toBeGreaterThan(first);
  });

  it('goes faster with every rapid tap, more than the taps alone add up to', () => {
    const gaps = tapEvery(restingMotion(), 150, 5);
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeGreaterThan(gaps[i - 1]);

    const lone = restingMotion();
    tap(lone, 0, TUNING);
    expect(gaps[4]).toBeGreaterThan(2 * coast(lone));
  });

  it('slows down when the tapping slows', () => {
    const m = restingMotion();
    const rapid = tapEvery(m, 150, 8);
    const slow = tapEvery(m, 500, 5, 8 * 150);
    const speed = (covered: number, gap: number) => covered / gap;
    expect(speed(slow[4], 500)).toBeLessThan(speed(rapid[7], 150) / 3);
  });

  it('never passes the top speed', () => {
    const m = restingMotion();
    tapEvery(m, 40, 50);
    expect(m.speed).toBeLessThanOrEqual(TUNING.max);
    for (let i = 0; i < 200; i++) advance(m, 1000 / 60, true, TUNING);
    expect(m.speed).toBeLessThanOrEqual(TUNING.max);
  });

  it('glides down from a fast scroll when a normal tap or hold follows, without braking', () => {
    const fast = { ...TUNING, base: 48, max: 320 };
    for (const held of [false, true]) {
      const m = restingMotion();
      for (let i = 0; i < 60; i++) advance(m, 1000 / 60, true, fast);
      const before = m.drive;
      tap(m, 1000, TUNING);
      expect(m.drive).toBe(before);
      advance(m, 1000 / 60, held, TUNING);
      expect(m.drive).toBeCloseTo(before * TUNING.glide);
    }
  });

  it('covers the same distance on a 60 Hz and a 120 Hz display', () => {
    const distance = (frame: number) => {
      const m = restingMotion();
      return tapEvery(m, 200, 4, 0, frame).reduce((a, b) => a + b, 0) + coast(m, frame);
    };
    expect(Math.abs(distance(1000 / 120) / distance(1000 / 60) - 1)).toBeLessThan(0.05);
  });
});
