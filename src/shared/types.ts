export interface IndexedElement {
  el: HTMLElement;
  cx: number;
  cy: number;
  rect: DOMRect;
}

export interface Keybindings {
  picker: string;
  pickerNewTab: string;
  tabPicker: string;
  search: string;
  scrollDown: string;
  scrollUp: string;
  scrollLeft: string;
  scrollRight: string;
  scrollFastDown: string;
  scrollFastUp: string;
  historyBack: string;
  historyForward: string;
  sectionPrev: string;
  sectionNext: string;
  focusHistoryBack: string;
  focusHistoryForward: string;
  urlUp: string;
  urlRoot: string;
  focusFirstInput: string;
  yankMode: string;
  clipboardOpen: string;
  caretMode: string;
  marks: string;
  marksJump: string;
  quickActions: string;
  toggleExtension: string;
  searchRegex: string;
  repeatLast: string;
  help: string;
  /** Modifiers plus `Digits`, which stands for any of the ten digit keys. */
  quickPick: string;
  quickPickPin: string;
}

/** The modifier the shortcuts are built around, and the one to hold for the numbers and the helper bar. */
export type Layer = 'Alt' | 'Ctrl';

export interface Settings {
  layer: Layer;
  /** The set in use, belonging to `layer`. An empty string means the action has no shortcut. */
  keybindings: Keybindings;
  /** The set of the other layer, kept so that switching back and forth loses nothing. */
  otherKeybindings: Keybindings;
  animDuration: number;
  auraIntensity: 'subtle' | 'normal' | 'vibrant';
  disabledSites: string[];
  quickPick: boolean;
  showAltHelper: boolean;
  altHelperDelay: number;
  scrollBaseVelocity: number;
  scrollMaxVelocity: number;
  scrollDecelFactor: number;
  usePhysicalKeys: boolean;
  hintChars: string;
  lensAutoActivate: boolean;
  lensStartMode: 'type' | 'labels';
}
