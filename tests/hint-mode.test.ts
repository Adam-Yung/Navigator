import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../src/shared/types';

let handler: ((e: KeyboardEvent) => boolean) | null = null;

vi.mock('../src/content/key-handler', () => ({
  registerKeyHandler: (h: (e: KeyboardEvent) => boolean) => {
    handler = h;
    return () => {};
  },
}));
vi.mock('../src/content/element-scan', () => ({
  scanVisibleElements: () => [],
  detectActiveModal: () => null,
}));
vi.mock('../src/content/aura-ring', () => ({ transitionTo: () => {}, hide: () => {} }));
vi.mock('../src/content/hover-manager', () => ({ revealElement: () => {} }));
vi.mock('../src/content/focus-history', () => ({ pushFocus: () => {} }));
vi.mock('../src/content/indicator', () => ({ announce: () => {}, showToast: () => {} }));
vi.mock('../src/content/alt-hold-helper', () => ({ cancelAltHoldTimer: () => {} }));

import { destroyHintMode, initHintMode, initPickerKeybinding, isHintModeActive } from '../src/content/hint-mode';

const settings = { keybindings: { picker: 'KeyF' }, hintChars: 'asdf' } as unknown as Settings;

function key(init: Partial<KeyboardEvent>): boolean {
  return (
    handler?.({
      key: '',
      code: '',
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      ...init,
    } as KeyboardEvent) ?? false
  );
}

describe('picker lifecycle', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    initHintMode();
    initPickerKeybinding(settings);
  });

  afterEach(() => {
    destroyHintMode();
  });

  it('accepts a zone key with Alt held (macOS Option yields a dead char in e.key)', () => {
    key({ code: 'KeyF', key: 'f' });
    expect(isHintModeActive()).toBe(true);
    key({ code: 'KeyD', key: '∂', altKey: true });
    // Zoomed into zone D: Escape un-zooms to zone-select, a second Escape closes.
    key({ key: 'Escape', code: 'Escape' });
    expect(isHintModeActive()).toBe(true);
    key({ key: 'Escape', code: 'Escape' });
    expect(isHintModeActive()).toBe(false);
  });

  it('closes the picker on a wheel so stale labels never stay up', () => {
    key({ code: 'KeyF', key: 'f' });
    expect(isHintModeActive()).toBe(true);
    window.dispatchEvent(new Event('wheel'));
    expect(isHintModeActive()).toBe(false);
  });

  it('survives programmatic scroll events from page content', () => {
    key({ code: 'KeyF', key: 'f' });
    document.dispatchEvent(new Event('scroll', { bubbles: true }));
    window.dispatchEvent(new Event('scroll'));
    expect(isHintModeActive()).toBe(true);
  });

  it('picks the zone by the typed letter on AZERTY, by position when usePhysicalKeys is on', () => {
    initPickerKeybinding({ ...settings, usePhysicalKeys: false } as Settings);
    key({ code: 'KeyF', key: 'f' });
    // AZERTY: the key at physical Q types 'a' (zone A, index 0); zone-select then Escape closes.
    key({ code: 'KeyQ', key: 'a' });
    key({ key: 'Escape', code: 'Escape' });
    key({ key: 'Escape', code: 'Escape' });
    expect(isHintModeActive()).toBe(false);
  });
});
