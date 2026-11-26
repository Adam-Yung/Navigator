import { describe, expect, it } from 'vitest';
import { scrollOptions } from '../src/content/scroll-engine';

describe('scrollOptions', () => {
  it('is instant so site smooth-scroll CSS cannot stutter per-frame steps', () => {
    for (const d of ['up', 'down', 'left', 'right'] as const) {
      expect(scrollOptions(d, 5).behavior).toBe('instant');
    }
  });
  it('maps direction to deltas', () => {
    expect(scrollOptions('down', 5)).toMatchObject({ left: 0, top: 5 });
    expect(scrollOptions('up', 5)).toMatchObject({ left: 0, top: -5 });
    expect(scrollOptions('left', 5)).toMatchObject({ left: -5, top: 0 });
    expect(scrollOptions('right', 5)).toMatchObject({ left: 5, top: 0 });
  });
});
