import { describe, expect, it } from 'vitest';
import { focusedLinkHref } from '../src/content/clipboard-ops';

describe('focusedLinkHref', () => {
  it('returns null with nothing focused', () => {
    document.body.innerHTML = '';
    expect(focusedLinkHref()).toBeNull();
  });
  it('finds the focused link (previously always null)', () => {
    document.body.innerHTML = '<a id="l" href="https://example.com/x">x</a>';
    (document.getElementById('l') as HTMLElement).focus();
    expect(focusedLinkHref()).toBe('https://example.com/x');
  });
});
