import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_KEYBINDINGS } from '../src/shared/constants';
import { getSettings, mergeSettings } from '../src/shared/storage';

describe('mergeSettings', () => {
  it('fills keybindings added after the settings were saved', () => {
    const { marks: _m, quickActions: _q, ...old } = DEFAULT_KEYBINDINGS;
    const merged = mergeSettings({ animDuration: 50, keybindings: { ...old, picker: 'Alt+KeyZ' } });
    expect(merged.keybindings.quickActions).toBe(DEFAULT_KEYBINDINGS.quickActions);
    expect(merged.keybindings.marks).toBe(DEFAULT_KEYBINDINGS.marks);
    expect(merged.keybindings.picker).toBe('Alt+KeyZ');
    expect(merged.animDuration).toBe(50);
  });
  it('enables Quick-pick for old settings while preserving an explicit opt-out', () => {
    expect(mergeSettings({ showAltHelper: false }).quickPickEnabled).toBe(true);
    const merged = mergeSettings({ quickPickEnabled: false, showAltHelper: true, lensAutoActivate: false });
    expect(merged.quickPickEnabled).toBe(false);
    expect(merged.showAltHelper).toBe(true);
    expect(merged.lensAutoActivate).toBe(false);
  });
  it('drops the retired autoScroll key and tolerates junk', () => {
    expect('autoScroll' in mergeSettings({ autoScroll: false })).toBe(false);
    expect(mergeSettings(null).keybindings).toEqual(DEFAULT_KEYBINDINGS);
  });
});

describe('getSettings', () => {
  afterEach(() => {
    delete (globalThis as any).chrome;
  });
  it('deep-merges saved keybindings', async () => {
    (globalThis as any).chrome = {
      storage: { sync: { get: async () => ({ settings: { keybindings: { picker: 'Alt+KeyZ' } } }) } },
    };
    const s = await getSettings();
    expect(s.keybindings.picker).toBe('Alt+KeyZ');
    expect(s.keybindings.tabPicker).toBe(DEFAULT_KEYBINDINGS.tabPicker);
  });
});
