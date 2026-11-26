import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { destroyAuraRing, hide, initAuraRing, transitionTo } from '../src/content/aura-ring';

describe('aura-ring resync after transition', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '<button id="t">t</button>';
    initAuraRing();
  });

  afterEach(() => {
    hide();
    destroyAuraRing();
    vi.useRealTimers();
  });

  it('re-reads the tracked element position once the transition ends', () => {
    const el = document.getElementById('t') as HTMLElement;
    let reads = 0;
    el.getBoundingClientRect = () => {
      reads++;
      return { top: 100, left: 10, width: 50, height: 20, right: 60, bottom: 120, x: 10, y: 100 } as DOMRect;
    };

    transitionTo({ el, cx: 35, cy: 110, rect: el.getBoundingClientRect() });
    window.dispatchEvent(new Event('scroll')); // dropped while transitioning
    vi.advanceTimersByTime(50);
    const readsDuringTransition = reads;

    vi.advanceTimersByTime(1000);

    // The ring is in a closed shadow root, so observe the resync through the position read.
    expect(reads).toBeGreaterThan(readsDuringTransition);
  });
});
