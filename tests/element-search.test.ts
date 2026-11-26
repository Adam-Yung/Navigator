import { afterEach, describe, expect, it, vi } from 'vitest';
import { highlightMatchInElement, matchAndRank } from '../src/content/element-search';
import type { IndexedElement } from '../src/shared/types';

function entry(el: HTMLElement): IndexedElement {
  const rect = el.getBoundingClientRect();
  return { el, cx: 0, cy: 0, rect };
}

function make(texts: string[]): IndexedElement[] {
  return texts.map((t) => {
    const el = document.createElement('span');
    el.textContent = t;
    return entry(el);
  });
}

describe('matchAndRank', () => {
  it('reads each element text exactly once regardless of sort comparisons', () => {
    const items = make(['zeta foo', 'foo', 'alpha foo bar', 'foo long text here', 'nope', 'bar foo']);
    const reads = new Map<HTMLElement, number>();
    const readText = (el: HTMLElement) => {
      reads.set(el, (reads.get(el) ?? 0) + 1);
      return el.textContent ?? '';
    };
    matchAndRank(items, 'foo', null, readText);
    expect(Math.max(...reads.values())).toBe(1);
  });

  it('ranks prefix matches first, then shorter text', () => {
    const items = make(['xx foo', 'foo longer', 'foo', 'nothing']);
    const out = matchAndRank(items, 'FOO', null, (el) => el.textContent ?? '').map((m) => m.el.textContent);
    expect(out).toEqual(['foo', 'foo longer', 'xx foo']);
  });

  it('applies a regex without reordering', () => {
    const items = make(['b1', 'a2', 'c3']);
    const out = matchAndRank(items, '[ab]\\d', /[ab]\d/i, (el) => el.textContent ?? '').map((m) => m.el.textContent);
    expect(out).toEqual(['b1', 'a2']);
  });
});

describe('highlightMatchInElement', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.head.innerHTML = '';
  });

  it('uses the CSS Custom Highlight API without mutating page text nodes', () => {
    class FakeHighlight extends Set<Range> {}
    const registry = new Map<string, unknown>();
    vi.stubGlobal('CSS', { highlights: registry });
    vi.stubGlobal('Highlight', FakeHighlight);

    const el = document.createElement('p');
    el.textContent = 'hello world';
    document.body.appendChild(el);
    const textNode = el.firstChild;

    const cleanup = highlightMatchInElement(el, 'wor', true);

    expect(el.firstChild).toBe(textNode);
    expect(el.childNodes.length).toBe(1);
    expect(el.querySelector('mark')).toBeNull();
    const set = registry.get('navigator-search-active') as FakeHighlight;
    expect(set.size).toBe(1);
    expect(document.head.querySelector('style')?.textContent).toContain('::highlight(navigator-search-active)');

    cleanup?.();
    expect(set.size).toBe(0);
  });

  it('falls back to a <mark> when the API is unavailable', () => {
    const el = document.createElement('p');
    el.textContent = 'hello world';
    document.body.appendChild(el);
    const cleanup = highlightMatchInElement(el, 'wor', true);
    expect(el.querySelector('mark')?.textContent).toBe('wor');
    cleanup?.();
    expect(el.querySelector('mark')).toBeNull();
    expect(el.textContent).toBe('hello world');
  });
});
