import { isAltGraph, isMac } from '../shared/keys';
import type { Layer } from '../shared/types';

// Which key presses belong to the text the user is writing, and which to Navigator. Shared by the page (key-handler.ts)
// and the frames inside it (frame-keys.ts), so a shortcut follows the same rules in both.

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

// Windows reports AltGr as Ctrl+Alt, so a typed character must not be read as the toggle combo.
export function isTypingCharacter(e: KeyboardEvent): boolean {
  if (isAltGraph(e)) return true;
  if (!isEditableActive()) return false;
  const plain = /^Key([A-Z])$/.exec(e.code);
  const isSingleChar = e.key.length === 1;
  return isSingleChar && (!plain || e.key.toLowerCase() !== plain[1].toLowerCase());
}

// In a text field Alt shortcuts always work, but Ctrl is how text is edited: undo, paste, bold, select, delete a word.
// Those stay with the field whatever they are bound to.
const EDITING_KEYS = /^(Key[A-EH-LNU-Z]|Bracket(Left|Right)|Arrow\w+|Backspace|Delete|Home|End|Enter)$/;
const EDITING_KEYS_WITH_SHIFT = /^(Key[BH-LUVXZ]|Bracket(Left|Right)|Arrow\w+|Backspace|Delete|Home|End|Enter)$/;

export function belongsToField(e: KeyboardEvent): boolean {
  if (e.altKey) return false;
  if (!e.ctrlKey || e.metaKey) return true;
  return (e.shiftKey ? EDITING_KEYS_WITH_SHIFT : EDITING_KEYS).test(e.code);
}

// Narrower than isEditableActive: a focused checkbox or button cannot receive typed characters.
export function isTextEntry(node: HTMLElement | null): boolean {
  if (!node) return false;
  if (node.isContentEditable || node.tagName === 'TEXTAREA') return true;
  if (node.tagName !== 'INPUT') return ['textbox', 'searchbox', 'combobox'].includes(node.getAttribute('role') || '');
  return !['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'color', 'file'].includes(
    (node as HTMLInputElement).type,
  );
}

// On macOS layouts where Option+digit types an ASCII character ("[" "{" "|" "@" on German or French
// layouts), that character is something the user is typing: leave it to the text field. US layouts give
// "¡™£", which nobody types on purpose, so quick-pick keeps the key.
export function yieldsToTyping(e: KeyboardEvent, editable: boolean, mac = isMac()): boolean {
  return mac && editable && /^[\x21-\x7e]$/.test(e.key) && !/^[0-9]$/.test(e.key);
}

/** The key to hold for the numbers and the helper bar. */
export function isLayerKey(e: KeyboardEvent, layer: Layer | undefined): boolean {
  if (layer === 'Ctrl') return e.key === 'Control' || /^Control(Left|Right)$/.test(e.code);
  return e.key === 'Alt' || /^Alt(Left|Right)$/.test(e.code);
}
