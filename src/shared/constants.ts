import type { Keybindings, Layer, Settings } from './types';

export const DEFAULT_KEYBINDINGS: Keybindings = {
  picker: 'Alt+KeyF',
  pickerNewTab: 'Alt+Shift+KeyF',
  tabPicker: 'Alt+KeyT',
  search: 'Alt+Slash',
  scrollDown: 'Alt+KeyJ',
  scrollUp: 'Alt+KeyK',
  scrollLeft: 'Alt+KeyH',
  scrollRight: 'Alt+KeyL',
  scrollFastDown: 'Alt+Shift+KeyJ',
  scrollFastUp: 'Alt+Shift+KeyK',
  historyBack: 'Alt+BracketLeft',
  historyForward: 'Alt+BracketRight',
  sectionPrev: 'Alt+Shift+BracketLeft',
  sectionNext: 'Alt+Shift+BracketRight',
  focusHistoryBack: 'Alt+KeyO',
  focusHistoryForward: 'Alt+KeyI',
  urlUp: 'Alt+KeyU',
  urlRoot: 'Alt+Shift+KeyU',
  focusFirstInput: 'Alt+KeyG',
  yankMode: 'Alt+KeyY',
  clipboardOpen: 'Alt+KeyP',
  caretMode: 'Alt+KeyV',
  marks: 'Alt+KeyM',
  marksJump: 'Alt+Quote',
  quickActions: 'Alt+Space',
  toggleExtension: 'Ctrl+Alt+KeyA',
  searchRegex: 'Alt+KeyR',
  repeatLast: 'Alt+Period',
  help: 'Alt+Shift+Slash',
  quickPick: 'Alt+Digits',
  quickPickPin: 'Alt+Shift+Digits',
};

// The same keys with Ctrl, except where the browser never hands the key over (Ctrl+T) or where it means paste (Ctrl+V).
export const CTRL_KEYBINDINGS: Keybindings = {
  ...(Object.fromEntries(
    Object.entries(DEFAULT_KEYBINDINGS).map(([name, combo]) => [name, combo.replace(/^Alt\+/, 'Ctrl+')]),
  ) as unknown as Keybindings),
  tabPicker: 'Ctrl+Shift+KeyA',
  caretMode: 'Ctrl+Shift+KeyE',
};

export const LAYER_KEYBINDINGS: Record<Layer, Keybindings> = { Alt: DEFAULT_KEYBINDINGS, Ctrl: CTRL_KEYBINDINGS };

export const DEFAULT_SETTINGS: Settings = {
  layer: 'Alt',
  keybindings: DEFAULT_KEYBINDINGS,
  otherKeybindings: CTRL_KEYBINDINGS,
  animDuration: 200,
  auraIntensity: 'normal',
  disabledSites: [],
  quickPick: true,
  showAltHelper: true,
  altHelperDelay: 200,
  scrollBaseVelocity: 12,
  scrollMaxVelocity: 80,
  scrollDecelFactor: 0.9,
  usePhysicalKeys: false,
  hintChars: 'asdfghjklqwertyuiopzxcvbnm',
  lensAutoActivate: true,
  lensStartMode: 'type',
};

// storage.local key prefix of the Lens's per-site memory (content/lens/memory.ts writes, the options page clears).
export const LENS_PREFIX = 'lens:';

export const NAV_SELECTORS = [
  'a[href]',
  'button',
  'input',
  'select',
  'textarea',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable]',
  'details > summary',
  '[role="button"]',
  '[role="link"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="treeitem"]',
  '[role="option"]',
].join(', ');

export const AURA_COLOR = 'hsl(250, 80%, 65%)';

export const AURA_INTENSITY_SHADOWS = {
  subtle: {
    spread1: '0 0 0 1px',
    spread2: '0 0 4px 1px',
    spread3: '0 0 12px 2px',
  },
  normal: {
    spread1: '0 0 0 1px',
    spread2: '0 0 8px 2px',
    spread3: '0 0 20px 4px',
  },
  vibrant: {
    spread1: '0 0 0 2px',
    spread2: '0 0 12px 3px',
    spread3: '0 0 28px 6px',
  },
} as const;
