import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../src/shared/types';

let handler: ((e: KeyboardEvent) => boolean) | null = null;
let keyup: ((e: KeyboardEvent) => void) | null = null;
const picked: { text: string; mode: string }[] = [];
const suppressed: number[] = [];
let lastModel: any = null;
let page: any[] = [];

vi.mock('../src/content/key-handler', () => ({
  registerKeyHandler: (h: (e: KeyboardEvent) => boolean) => {
    handler = h;
    return () => {};
  },
  registerKeyupHandler: (h: (e: KeyboardEvent) => void) => {
    keyup = h;
    return () => {};
  },
  deepActiveElement: () => null,
  suppressTyping: (ms: number) => suppressed.push(ms),
}));
vi.mock('../src/content/lens/targets', () => ({ collectTargets: () => page }));
vi.mock('../src/content/lens/view', () => ({
  initLensView: () => {},
  destroyLensView: () => {},
  hideLensView: () => {},
  flashLensView: () => {},
  renderLensView: (model: unknown) => {
    lastModel = model;
  },
}));
vi.mock('../src/content/activate', () => ({
  activateElement: (el: HTMLElement, mode: string) => picked.push({ text: el.textContent || '', mode }),
  linkHref: () => null,
}));
vi.mock('../src/content/aura-ring', () => ({ transitionTo: () => {}, hide: () => {} }));
vi.mock('../src/content/hover-manager', () => ({ revealElement: () => {} }));
vi.mock('../src/content/indicator', () => ({ announce: () => {}, showToast: () => {} }));
vi.mock('../src/content/alt-hold-helper', () => ({ cancelAltHoldTimer: () => {} }));

import { destroyLens, initLens, isLensActive, updateLensSettings } from '../src/content/lens';
import { tokenize } from '../src/content/lens/match';
import { resetLensMemoryForTests } from '../src/content/lens/memory';

const base = {
  keybindings: { picker: 'Alt+KeyF', pickerNewTab: 'Alt+Shift+KeyF' },
  hintChars: 'asdfghjkl',
  lensAutoActivate: true,
  lensStartMode: 'type',
  usePhysicalKeys: false,
} as unknown as Settings;

function target(text: string, order: number, onScreen = true) {
  const el = document.createElement('a');
  el.textContent = text;
  // jsdom has no layout, so no scrollIntoView.
  el.scrollIntoView = () => {};
  document.body.appendChild(el);
  return {
    el,
    box: { left: 0, top: onScreen ? order * 20 : 5000, width: 80, height: 16 },
    onScreen,
    name: { text, shown: true },
    words: tokenize(text),
    key: `key-${text}`,
    stable: true,
    order,
  };
}

function press(key: string, init: Partial<KeyboardEvent> = {}): boolean {
  const code = /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key === ' ' ? 'Space' : key;
  return (
    handler?.({
      key,
      code,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      repeat: false,
      ...init,
    } as KeyboardEvent) ?? false
  );
}

function openLens(): void {
  press('f', { altKey: true });
  keyup?.({ key: 'Alt' } as KeyboardEvent);
}

const labelOf = (text: string): string =>
  [...lastModel.items, ...lastModel.away].find((i: any) => i.target.name.text === text)?.label ?? '';

describe('lens', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    picked.length = 0;
    suppressed.length = 0;
    lastModel = null;
    resetLensMemoryForTests();
    page = ['Settings', 'Search', 'Sort', 'Projects', 'Pull requests'].map((t, i) => target(t, i));
    initLens(base);
  });

  afterEach(() => {
    destroyLens();
    vi.useRealTimers();
  });

  it('opens on the picker key and shows every on-screen target, unlabelled', () => {
    expect(press('f')).toBe(false);
    openLens();
    expect(isLensActive()).toBe(true);
    expect(lastModel.items).toHaveLength(5);
    expect(lastModel.items.every((i: any) => i.state === 'idle' && i.label === '')).toBe(true);
  });

  it('typing narrows by name; labels never collide with the next letters of a name', () => {
    openLens();
    press('s');
    const shown = lastModel.items.map((i: any) => i.target.name.text);
    expect(shown).toEqual(['Settings', 'Search', 'Sort']);
    const labels = lastModel.items.map((i: any) => i.label);
    // After "s" the names continue with e (settings, search) and o (sort).
    expect(labels.every((l: string) => l && !'eo'.includes(l[0]))).toBe(true);
    expect(new Set(labels).size).toBe(3);
  });

  it('a label key picks; a continuing letter keeps typing', () => {
    openLens();
    press('s');
    const sortLabel = labelOf('Sort');
    press(sortLabel);
    expect(picked).toEqual([{ text: 'Sort', mode: 'here' }]);
    expect(isLensActive()).toBe(false);
  });

  it('picks by itself once two or more letters leave one match, and guards the typeahead', () => {
    openLens();
    press('s');
    press('o');
    expect(picked).toEqual([{ text: 'Sort', mode: 'here' }]);
    expect(suppressed).toHaveLength(1);
  });

  it('does not pick by itself when turned off, or after a single letter', () => {
    updateLensSettings({ ...base, lensAutoActivate: false });
    openLens();
    press('s');
    press('o');
    expect(picked).toEqual([]);
    press('Enter');
    expect(picked).toEqual([{ text: 'Sort', mode: 'here' }]);
  });

  it('matches initials', () => {
    openLens();
    press('p');
    press('r');
    // "pr" is both "PRojects" and "Pull Requests": two matches, so no automatic pick.
    expect(lastModel.items.map((i: any) => i.target.name.text).sort()).toEqual(['Projects', 'Pull requests']);
    expect(picked).toEqual([]);
  });

  it('rejects a key that is neither a name letter nor a label, keeping the query', () => {
    openLens();
    press('s');
    press('z');
    expect(lastModel.query).toBe('s');
    expect(isLensActive()).toBe(true);
  });

  it('Backspace widens again and Escape closes without picking', () => {
    openLens();
    press('s');
    press('Backspace');
    expect(lastModel.query).toBe('');
    expect(lastModel.items).toHaveLength(5);
    expect(press('Escape')).toBe(true);
    expect(isLensActive()).toBe(false);
    expect(picked).toEqual([]);
  });

  it('Enter picks the first match and arrows move it', () => {
    openLens();
    press('s');
    press('ArrowDown');
    press('Enter');
    expect(picked).toEqual([{ text: 'Search', mode: 'here' }]);
  });

  it('learns: the target chosen for a query becomes its first match, with the same label', () => {
    openLens();
    press('s');
    const label = labelOf('Sort');
    press(label);
    openLens();
    press('s');
    expect(lastModel.items[0].target.name.text).toBe('Sort');
    expect(lastModel.items[0].state).toBe('primary');
    expect(labelOf('Sort')).toBe(label);
  });

  it('Shift keeps the Lens open and New tab then opens in the background', () => {
    vi.useFakeTimers();
    press('f', { altKey: true, shiftKey: true, key: 'F' });
    keyup?.({ key: 'Alt' } as KeyboardEvent);
    expect(lastModel.verb).toBe('tab');
    press('s');
    const label = labelOf('Search');
    press(label.toUpperCase(), { shiftKey: true });
    expect(picked).toEqual([{ text: 'Search', mode: 'background-tab' }]);
    expect(isLensActive()).toBe(true);
    expect(lastModel.query).toBe('');
  });

  it('Tab changes the action', () => {
    openLens();
    press('Tab');
    expect(lastModel.verb).toBe('tab');
    press('Tab', { shiftKey: true });
    expect(lastModel.verb).toBe('open');
  });

  it('Space labels everything; then every letter is a label', () => {
    openLens();
    press(' ');
    expect(lastModel.labelsOnly).toBe(true);
    expect(lastModel.items.every((i: any) => i.label.length === 1)).toBe(true);
    press(labelOf('Projects'));
    expect(picked).toEqual([{ text: 'Projects', mode: 'here' }]);
  });

  it('uses two-key labels when one key is not enough', () => {
    page = Array.from({ length: 14 }, (_, i) => target(`Item ${i}`, i));
    openLens();
    press(' ');
    const two = lastModel.items.find((i: any) => i.label.length === 2);
    expect(two).toBeDefined();
    press(two.label[0]);
    expect(lastModel.items.every((i: any) => i.label.startsWith(two.label[0]))).toBe(true);
    press(two.label[1]);
    expect(picked).toEqual([{ text: two.target.name.text, mode: 'here' }]);
  });

  it('offers off-screen matches separately and never picks them unasked', () => {
    page = [target('Sort', 0), target('Pricing', 1, false)];
    openLens();
    press('p');
    press('r');
    expect(lastModel.items).toHaveLength(0);
    expect(lastModel.away.map((i: any) => i.target.name.text)).toEqual(['Pricing']);
    expect(picked).toEqual([]);
    press('Enter');
    expect(picked).toEqual([{ text: 'Pricing', mode: 'here' }]);
  });

  it('letters typed while the opening Alt is still down are typing; afterwards Alt keys pass through', () => {
    press('f', { altKey: true });
    // macOS Option+S yields "ß" in e.key: the physical key is used.
    expect(press('ß', { altKey: true, code: 'KeyS' })).toBe(true);
    expect(lastModel.query).toBe('s');
    keyup?.({ key: 'Alt' } as KeyboardEvent);
    expect(press('j', { altKey: true })).toBe(false);
    expect(lastModel.query).toBe('s');
  });

  it('leaves browser shortcuts and non-character keys alone', () => {
    openLens();
    expect(press('c', { ctrlKey: true })).toBe(false);
    expect(press('F5', { code: 'F5' })).toBe(false);
    expect(press('PageDown', { code: 'PageDown' })).toBe(false);
  });
});
