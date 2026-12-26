import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { destroyAltHoldHelper, initAltHoldHelper, updateAltHoldSettings } from '../src/content/alt-hold-helper';
import { destroyCheatsheet, initCheatsheet, updateCheatsheetSettings } from '../src/content/cheatsheet';
import { destroyKeyHandler, initKeyHandler, registerKeyHandler } from '../src/content/key-handler';
import { destroyLens, initLens, isLensActive } from '../src/content/lens';
import { activateSlot, computeQuickPick, togglePin } from '../src/content/quick-pick';
import { DEFAULT_SETTINGS } from '../src/shared/constants';

vi.mock('../src/content/quick-pick', () => ({
  computeQuickPick: vi.fn(() => ({
    slots: [{ kind: 'visible', pinned: false, item: { box: { left: 10, top: 10 } } }],
  })),
  activateSlot: vi.fn(() => ({ kind: 'empty' })),
  togglePin: vi.fn(() => ({ kind: 'no-target' })),
}));
vi.mock('../src/content/quick-pick-store', () => ({ loadQuickPickStore: () => {}, watchQuickPickStore: () => {} }));
vi.mock('../src/content/lens/targets', () => ({ collectTargets: () => [] }));
vi.mock('../src/content/indicator', () => ({ announce: () => {}, showToast: () => {} }));

const disabled = { ...DEFAULT_SETTINGS, quickPickEnabled: false };
const root = () => document.getElementById('navigator-alt-helper-host')?.shadowRoot;
const badges = () => root()?.querySelectorAll('.qp-badge').length;
const bar = () => root()?.querySelector('.helper-bar');
const help = () => document.getElementById('navigator-cheatsheet-host')?.shadowRoot?.querySelector('.cheatsheet');

function press(init: KeyboardEventInit): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { altKey: true, bubbles: true, cancelable: true, ...init });
  document.body.dispatchEvent(e);
  return e;
}

function holdAlt(): void {
  press({ key: 'Alt', code: 'AltLeft' });
  vi.advanceTimersByTime(DEFAULT_SETTINGS.altHelperDelay + 1);
}

describe('Quick-pick shortcut setting', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    // Keep the real DOM and dispatcher, but make the closed shadow roots inspectable in jsdom.
    const attach = Element.prototype.attachShadow;
    vi.spyOn(Element.prototype, 'attachShadow').mockImplementation(function (this: Element, init) {
      return attach.call(this, { ...init, mode: 'open' });
    });
    initKeyHandler(DEFAULT_SETTINGS);
    initAltHoldHelper(DEFAULT_SETTINGS);
    initCheatsheet(DEFAULT_SETTINGS);
  });

  afterEach(() => {
    destroyLens();
    destroyCheatsheet();
    destroyAltHoldHelper();
    destroyKeyHandler();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('passes all Alt+digits, shifted digits and repeats through without picking or pinning', () => {
    updateAltHoldSettings(disabled);
    const pageListener = vi.fn();
    document.body.addEventListener('keydown', pageListener);
    for (const shiftKey of [false, true]) {
      for (const repeat of [false, true]) {
        for (let digit = 0; digit <= 9; digit++) {
          expect(press({ code: `Digit${digit}`, key: String(digit), shiftKey, repeat }).defaultPrevented).toBe(false);
        }
      }
    }
    expect(pageListener).toHaveBeenCalledTimes(40);
    document.body.removeEventListener('keydown', pageListener);
    expect(computeQuickPick).not.toHaveBeenCalled();
    expect(activateSlot).not.toHaveBeenCalled();
    expect(togglePin).not.toHaveBeenCalled();
  });

  it('retains the Alt helper and help for Lens and other shortcuts, without numbers or a scan', () => {
    updateAltHoldSettings(disabled);
    updateCheatsheetSettings(disabled);
    holdAlt();
    expect(bar()?.classList.contains('hidden')).toBe(false);
    expect(bar()?.textContent).toContain('Lens');
    expect(bar()?.textContent).not.toContain('Quick pick');
    expect(bar()?.textContent).not.toContain('Pin focused');
    expect(badges()).toBe(0);
    expect(computeQuickPick).not.toHaveBeenCalled();
    expect(help()?.textContent).toContain('Lens');
    expect(help()?.textContent).not.toContain('Quick pick');
    expect(help()?.textContent).not.toContain('Pin / unpin');
  });

  it('cancels pending and visible Quick-pick state when switching off, and supports switching on again', () => {
    press({ key: 'Alt', code: 'AltLeft' });
    updateAltHoldSettings(disabled);
    vi.advanceTimersByTime(1000);
    expect(computeQuickPick).not.toHaveBeenCalled();

    updateAltHoldSettings(DEFAULT_SETTINGS);
    holdAlt();
    expect(badges()).toBe(1);
    updateAltHoldSettings(disabled);
    expect(badges()).toBe(0);
    expect(press({ key: '1', code: 'Digit1' }).defaultPrevented).toBe(false);
    expect(activateSlot).not.toHaveBeenCalled();

    updateAltHoldSettings(DEFAULT_SETTINGS);
    expect(press({ key: '0', code: 'Digit0' }).defaultPrevented).toBe(true);
    expect(activateSlot).toHaveBeenCalledWith(expect.anything(), 9);
    expect(press({ key: '!', code: 'Digit1', shiftKey: true }).defaultPrevented).toBe(true);
    expect(togglePin).toHaveBeenCalledWith(0);
  });

  it('keeps Quick-pick active when only the visual helper is disabled', () => {
    updateAltHoldSettings({ ...DEFAULT_SETTINGS, showAltHelper: false });
    holdAlt();
    expect(badges()).toBe(0);
    expect(computeQuickPick).not.toHaveBeenCalled();
    expect(press({ key: '1', code: 'Digit1' }).defaultPrevented).toBe(true);
    expect(activateSlot).toHaveBeenCalledWith(expect.anything(), 0);
  });

  it('leaves Lens and other registered commands working', () => {
    updateAltHoldSettings(disabled);
    initLens(disabled);
    const other = vi.fn((e: KeyboardEvent) => e.code === 'KeyT');
    registerKeyHandler(other);
    expect(press({ key: 't', code: 'KeyT' }).defaultPrevented).toBe(true);
    expect(other).toHaveBeenCalled();
    expect(press({ key: 'f', code: 'KeyF' }).defaultPrevented).toBe(true);
    expect(isLensActive()).toBe(true);
    expect(activateSlot).not.toHaveBeenCalled();
    expect(togglePin).not.toHaveBeenCalled();
  });
});
