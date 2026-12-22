import { beforeEach, describe, expect, it } from 'vitest';
import { identifierWords, nameOf } from '../src/content/lens/names';

function make(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body.querySelector('[data-t]') as HTMLElement;
}

describe('nameOf', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('uses the text the user can read', () => {
    expect(nameOf(make('<a data-t href="/x">  Pull\n requests </a>'))).toEqual({ text: 'Pull requests', shown: true });
    expect(nameOf(make('<input data-t type="submit" value="Save changes">'))).toEqual({
      text: 'Save changes',
      shown: true,
    });
  });

  it('prefers readable text over aria-label, but not when the text is only a symbol', () => {
    expect(nameOf(make('<button data-t aria-label="Dismiss">Close</button>')).text).toBe('Close');
    expect(nameOf(make('<button data-t aria-label="Close dialog">×</button>'))).toEqual({
      text: 'Close dialog',
      shown: false,
    });
  });

  it('does not count SVG titles or screen-reader-only spans as readable', () => {
    expect(nameOf(make('<button data-t><svg><title>Delete</title></svg></button>'))).toEqual({
      text: 'Delete',
      shown: false,
    });
    expect(nameOf(make('<button data-t><span class="sr-only">Open menu</span></button>'))).toEqual({
      text: 'Open menu',
      shown: false,
    });
  });

  it('names a field by its label, then its placeholder, then its hidden name', () => {
    expect(nameOf(make('<label for="e">Email address</label><input data-t id="e">'))).toEqual({
      text: 'Email address',
      shown: true,
    });
    expect(nameOf(make('<input data-t placeholder="Search issues">')).text).toBe('Search issues');
    expect(nameOf(make('<input data-t aria-label="Quantity">'))).toEqual({ text: 'Quantity', shown: false });
    expect(nameOf(make('<textarea data-t></textarea>'))).toEqual({ text: 'text field', shown: false });
  });

  it('infers a name from icon classes, sprites, test ids and link paths', () => {
    expect(nameOf(make('<button data-t><i class="fa fa-trash-can"></i></button>')).text).toBe('trash can');
    expect(nameOf(make('<button data-t><svg><use href="/s.svg#icon-bell"></use></svg></button>')).text).toBe('bell');
    expect(nameOf(make('<div data-t data-testid="composeButton"></div>')).text).toBe('compose');
    expect(nameOf(make('<a data-t href="/account/billing/"></a>')).text).toBe('billing');
  });

  it('falls back to the kind of thing it is', () => {
    expect(nameOf(make('<button data-t></button>')).text).toBe('button');
    expect(nameOf(make('<a data-t href="#"></a>')).text).toBe('link');
    expect(nameOf(make('<input data-t type="checkbox">')).text).toBe('checkbox');
  });

  it('names a stand-in label after the control it hides', () => {
    const label = make('<label data-t><input type="checkbox" aria-label="Mark done"><span></span></label>');
    expect(nameOf(label)).toEqual({ text: 'Mark done', shown: false });
  });
});

describe('identifierWords', () => {
  it('drops noise and generated fragments', () => {
    expect(identifierWords('btn-icon-close')).toBe('close');
    expect(identifierWords('ember1234')).toBe('');
    expect(identifierWords('a8f3c91d02')).toBe('');
    expect(identifierWords('userMenu_toggle')).toBe('user menu toggle');
  });
});
