import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, revealElement } from '../src/content/hover-manager';

describe('hover-manager overrides', () => {
  let menu: HTMLElement;
  let item: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="menu" style="opacity:0"><a id="item" href="#">x</a></div>';
    menu = document.getElementById('menu') as HTMLElement;
    item = document.getElementById('item') as HTMLElement;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('forces a hidden menu visible and restores it later even if the same element stays revealed', () => {
    revealElement(item);
    vi.advanceTimersByTime(150);
    expect(menu.style.getPropertyValue('opacity')).toBe('1');

    // Re-revealing the same element (e.g. a filter keystroke) must not strand the override.
    revealElement(item);
    vi.advanceTimersByTime(2000);
    expect(menu.style.opacity).toBe('0');
  });

  it('restores overrides when nothing re-reveals after the forced pass', () => {
    revealElement(item);
    vi.advanceTimersByTime(150);
    expect(menu.style.getPropertyValue('opacity')).toBe('1');
    vi.advanceTimersByTime(2000);
    expect(menu.style.opacity).toBe('0');
  });
});
