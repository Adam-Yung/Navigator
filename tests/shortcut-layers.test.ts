import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { destroyKeyHandler, initKeyHandler, registerKeyHandler } from '../src/content/key-handler';
import { checkCombo, isBrowserOnly, recordedCombo } from '../src/options/helpers';
import { CTRL_KEYBINDINGS, DEFAULT_KEYBINDINGS, DEFAULT_SETTINGS } from '../src/shared/constants';
import { comboToDisplayKey, comboToFullDisplay } from '../src/shared/keys';
import { mergeSettings, switchLayer } from '../src/shared/storage';
import type { Keybindings } from '../src/shared/types';

const names = Object.keys(DEFAULT_KEYBINDINGS) as (keyof Keybindings)[];

describe('the two shortcut sets', () => {
  it.each([
    ['Alt', DEFAULT_KEYBINDINGS],
    ['Ctrl', CTRL_KEYBINDINGS],
  ])('%s: every default is accepted by the recorder, free of clashes and reachable', (_layer, set) => {
    for (const name of names) {
      expect([name, checkCombo(name, set[name], set)]).toEqual([name, { ok: true }]);
      expect(isBrowserOnly(set[name], false)).toBe(false);
    }
  });

  it('every shortcut can be changed on the options page', () => {
    const html = readFileSync('src/options/options.html', 'utf8');
    const buttons = [...html.matchAll(/data-key="(\w+)"/g)].map((m) => m[1]);
    expect(buttons.sort()).toEqual([...names].sort());
  });

  it('switching keeps changes made in either set', () => {
    const alt = mergeSettings({ keybindings: { picker: 'Alt+KeyZ' } });
    const ctrl = switchLayer(alt, 'Ctrl');
    expect(ctrl.keybindings).toEqual(CTRL_KEYBINDINGS);
    ctrl.keybindings = { ...ctrl.keybindings, picker: 'Ctrl+KeyG', focusFirstInput: '' };
    const back = switchLayer(mergeSettings(JSON.parse(JSON.stringify(ctrl))), 'Alt');
    expect(back.keybindings.picker).toBe('Alt+KeyZ');
    const again = switchLayer(back, 'Ctrl');
    expect(again.keybindings.picker).toBe('Ctrl+KeyG');
    expect(again.keybindings.focusFirstInput).toBe('');
    expect(switchLayer(again, 'Ctrl')).toBe(again);
  });

  it('settings saved before layers existed stay on Alt', () => {
    const s = mergeSettings({ keybindings: { picker: 'Alt+KeyZ' }, layer: 'junk' });
    expect([s.layer, s.keybindings.picker, s.keybindings.help]).toEqual(['Alt', 'Alt+KeyZ', 'Alt+Shift+Slash']);
    expect(s.otherKeybindings).toEqual(CTRL_KEYBINDINGS);
  });
});

describe('recording', () => {
  it('quick-pick takes any digit and stands for all ten', () => {
    expect(recordedCombo('quickPick', 'Ctrl+Digit4')).toBe('Ctrl+Digits');
    expect(recordedCombo('picker', 'Ctrl+Digit4')).toBe('Ctrl+Digit4');
    expect(checkCombo('quickPick', 'Ctrl+KeyQ', DEFAULT_KEYBINDINGS)).toEqual({ ok: false, reason: 'needs-digit' });
  });
  it('a single digit clashes with quick-pick, in both directions', () => {
    expect(checkCombo('picker', 'Alt+Digit4', DEFAULT_KEYBINDINGS)).toMatchObject({ other: 'quickPick' });
    const set = { ...DEFAULT_KEYBINDINGS, quickPick: '', picker: 'Alt+Digit4' };
    expect(checkCombo('quickPick', 'Alt+Digits', set)).toMatchObject({ other: 'picker' });
  });
  it('refuses keys the browser never hands over, per platform', () => {
    expect(checkCombo('tabPicker', 'Ctrl+KeyT', DEFAULT_KEYBINDINGS)).toEqual({ ok: false, reason: 'browser-only' });
    expect(checkCombo('tabPicker', 'Ctrl+KeyT', DEFAULT_KEYBINDINGS, true).ok).toBe(true);
    expect(checkCombo('tabPicker', 'Meta+KeyT', DEFAULT_KEYBINDINGS, true).ok).toBe(false);
  });
  it('shows the layer modifier only when it is not the understood one', () => {
    expect(comboToDisplayKey('Ctrl+KeyF', 'Ctrl')).toBe('F');
    expect(comboToDisplayKey('Alt+KeyF', 'Ctrl')).toBe('Alt+F');
    expect(comboToFullDisplay('Alt+Shift+Slash')).toBe('Alt+?');
    expect(comboToDisplayKey('Alt+Shift+Slash')).toBe('?');
    expect(comboToFullDisplay('Ctrl+Shift+Digits')).toBe('Ctrl+Shift+1–0');
  });
});

describe('Ctrl shortcuts in a text field', () => {
  const seen: string[] = [];
  const press = (code: string, init: KeyboardEventInit = {}) =>
    document.dispatchEvent(new KeyboardEvent('keydown', { code, key: 'x', ctrlKey: true, bubbles: true, ...init }));

  beforeEach(() => {
    seen.length = 0;
    document.body.innerHTML = '<input id="f">';
    initKeyHandler({ ...DEFAULT_SETTINGS, layer: 'Ctrl', keybindings: CTRL_KEYBINDINGS });
    registerKeyHandler((e) => {
      seen.push(e.code);
      return false;
    });
  });
  afterEach(destroyKeyHandler);

  it('leaves editing keys to the field and takes the rest', () => {
    document.getElementById('f')?.focus();
    for (const c of ['KeyZ', 'KeyV', 'KeyC', 'KeyX', 'KeyA', 'KeyB', 'KeyU', 'KeyY', 'ArrowLeft', 'Backspace'])
      press(c);
    for (const c of ['KeyZ', 'KeyV', 'ArrowLeft', 'BracketLeft']) press(c, { shiftKey: true });
    expect(seen).toEqual([]);
    press('KeyF');
    press('Digit3');
    press('KeyA', { shiftKey: true });
    press('KeyV', { ctrlKey: false, altKey: true });
    expect(seen).toEqual(['KeyF', 'Digit3', 'KeyA', 'KeyV']);
  });

  it('takes everything outside one', () => {
    press('KeyJ');
    press('KeyU');
    expect(seen).toEqual(['KeyJ', 'KeyU']);
  });
});
