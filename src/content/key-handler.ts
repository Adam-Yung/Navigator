import { buildComboString } from '../shared/keys';
import type { Settings } from '../shared/types';
import { getActiveMode, isIdle, type Mode } from './mode-manager';

type KeyCallback = (e: KeyboardEvent) => boolean;

let settings: Settings | null = null;
let extensionEnabled = true;
interface Registered {
  fn: KeyCallback;
  mode?: Mode;
}
const handlers: Registered[] = [];

export function initKeyHandler(initialSettings: Settings): void {
  settings = initialSettings;
  document.addEventListener('keydown', handleKeydown, true);
  document.addEventListener('keyup', handleKeyup, true);
  window.addEventListener('blur', onWindowBlur);
}

export function updateKeyHandlerSettings(newSettings: Settings): void {
  settings = newSettings;
}

export function setExtensionEnabled(enabled: boolean): void {
  extensionEnabled = enabled;
}

const toggleListeners: ((enabled: boolean) => void)[] = [];

export function onExtensionToggled(listener: (enabled: boolean) => void): void {
  toggleListeners.push(listener);
}

// Single entry point for the combo, the quick action and the runtime message.
export function toggleExtension(): boolean {
  extensionEnabled = !extensionEnabled;
  for (const listener of toggleListeners) listener(extensionEnabled);
  return extensionEnabled;
}

export function isExtensionEnabled(): boolean {
  return extensionEnabled;
}

/** A handler tagged with `mode` is offered keys first while that mode is active, ahead of always-on handlers. */
export function registerKeyHandler(handler: KeyCallback, opts: { mode?: Mode } = {}): () => void {
  const entry: Registered = { fn: handler, mode: opts.mode };
  handlers.push(entry);
  return () => {
    const idx = handlers.indexOf(entry);
    if (idx !== -1) handlers.splice(idx, 1);
  };
}

export function destroyKeyHandler(): void {
  document.removeEventListener('keydown', handleKeydown, true);
  document.removeEventListener('keyup', handleKeyup, true);
  window.removeEventListener('blur', onWindowBlur);
  handlers.length = 0;
}

const keyupHandlers: ((e: KeyboardEvent) => void)[] = [];

export function registerKeyupHandler(handler: (e: KeyboardEvent) => void): () => void {
  keyupHandlers.push(handler);
  return () => {
    const idx = keyupHandlers.indexOf(handler);
    if (idx !== -1) keyupHandlers.splice(idx, 1);
  };
}

// Walks into open shadow roots so a field inside a web component counts.
export function deepActiveElement(): Element | null {
  let el: Element | null = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

export function isEditableActive(): boolean {
  const el = deepActiveElement();
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if ((el as HTMLElement).isContentEditable) return true;
  const role = el.getAttribute('role');
  return role === 'textbox' || role === 'searchbox' || role === 'combobox';
}

export function isModalModeActive(): boolean {
  return !isIdle();
}

// Windows reports AltGr as Ctrl+Alt, so a typed character must not be read as the toggle combo.
function isTypingCharacter(e: KeyboardEvent): boolean {
  if (e.getModifierState?.('AltGraph')) return true;
  if (!isEditableActive()) return false;
  const plain = /^Key([A-Z])$/.exec(e.code);
  const isSingleChar = e.key.length === 1;
  return isSingleChar && (!plain || e.key.toLowerCase() !== plain[1].toLowerCase());
}

// The active mode owns its keys: otherwise always-on Alt handlers steal them (Alt+J scrolls instead of jumping to mark j).
function dispatchKey(e: KeyboardEvent): boolean {
  const mode = getActiveMode();
  const owners = mode === 'idle' ? [] : handlers.filter((h) => h.mode === mode);
  for (const h of owners) if (h.fn(e)) return true;
  for (const h of handlers) {
    if (!owners.includes(h) && h.fn(e)) return true;
  }
  return false;
}

let typingSuppressedUntil = 0;

/**
 * Swallows plain character keys and Enter for a moment. The Lens acts as soon as a name is unique, while the user may
 * still be typing the rest of the word: those letters must not land in the page or in the field just focused.
 */
export function suppressTyping(ms: number): void {
  typingSuppressedUntil = Date.now() + ms;
}

function isSuppressedTyping(e: KeyboardEvent): boolean {
  if (Date.now() >= typingSuppressedUntil) return false;
  // Enter too: after finishing the word it would press the link or button just picked a second time.
  return (e.key.length === 1 || e.key === 'Enter') && !e.ctrlKey && !e.metaKey && !e.altKey;
}

// In a text field Alt shortcuts always work, but Ctrl is how text is edited: undo, paste, bold, select, delete a word.
// Those stay with the field whatever they are bound to.
const EDITING_KEYS = /^(Key[A-EH-LNU-Z]|Bracket(Left|Right)|Arrow\w+|Backspace|Delete|Home|End|Enter)$/;
const EDITING_KEYS_WITH_SHIFT = /^(Key[BH-LUVXZ]|Bracket(Left|Right)|Arrow\w+|Backspace|Delete|Home|End|Enter)$/;

function belongsToField(e: KeyboardEvent): boolean {
  if (e.altKey) return false;
  if (!e.ctrlKey || e.metaKey) return true;
  return (e.shiftKey ? EDITING_KEYS_WITH_SHIFT : EDITING_KEYS).test(e.code);
}

function handleKeydown(e: KeyboardEvent): void {
  if (!settings) return;

  if (buildComboString(e) === settings.keybindings.toggleExtension && !isTypingCharacter(e)) {
    e.preventDefault();
    e.stopPropagation();
    toggleExtension();
    return;
  }

  if (!extensionEnabled) return;
  if (isSuppressedTyping(e)) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  if (belongsToField(e) && isEditableActive() && !isModalModeActive()) return;

  if (dispatchKey(e)) {
    e.preventDefault();
    e.stopPropagation();
  }
}

function handleKeyup(e: KeyboardEvent): void {
  for (const handler of keyupHandlers) {
    handler(e);
  }
}

function onWindowBlur(): void {
  for (const [key, code] of [
    ['Alt', 'AltLeft'],
    ['Control', 'ControlLeft'],
  ]) {
    handleKeyup(new KeyboardEvent('keyup', { key, code, bubbles: true }));
  }
}
