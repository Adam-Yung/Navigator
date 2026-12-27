import type { Layer } from './types';

export function isMac(): boolean {
  return /mac/i.test((navigator as any).userAgentData?.platform ?? navigator.platform ?? '');
}

/** AltGr is held: the key types a character. Macs have no AltGr, and Firefox there reports Option under its name. */
export function isAltGraph(e: KeyboardEvent): boolean {
  return !!e.getModifierState?.('AltGraph') && !isMac();
}

export function buildComboString(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.metaKey) parts.push('Meta');
  if (e.shiftKey) parts.push('Shift');
  parts.push(e.code);
  return parts.join('+');
}

/** The combo with any digit key written as `Digits`, the form the quick-pick bindings use. */
export function anyDigit(combo: string): string {
  return combo.replace(/Digit[0-9]$/, 'Digits');
}

/** Slot index (1..9 then 0) when the key matches a `Digits` binding, else -1. AltGr is typing. */
export function digitSlot(e: KeyboardEvent, binding: string): number {
  if (!/^Digit[0-9]$/.test(e.code) || isAltGraph(e)) return -1;
  if (anyDigit(buildComboString(e)) !== binding) return -1;
  return (Number(e.code.slice(5)) + 9) % 10;
}

const CODE_TO_DISPLAY: Record<string, string> = {
  Digits: '1–0',
  Space: 'Space',
  Slash: '/',
  BracketLeft: '[',
  BracketRight: ']',
  Quote: "'",
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  Semicolon: ';',
  Comma: ',',
  Period: '.',
  Backslash: '\\',
  Escape: 'Esc',
  Enter: 'Enter',
  Tab: 'Tab',
};

function codeToKeyName(part: string): string {
  if (part.startsWith('Key')) return part.slice(3);
  if (/^Digit[0-9]$/.test(part)) return part.slice(5);
  return CODE_TO_DISPLAY[part] || part;
}

// Shift+/ is known as "?".
const QUESTION = /Shift\+Slash$/;

/** Short form for the extension's own panels, where the layer's modifier is understood. */
export function comboToDisplayKey(combo: string, layer: Layer = 'Alt'): string {
  const modifiers: string[] = [];
  let key = '';

  for (const part of combo.replace(QUESTION, '?').split('+')) {
    if (part === layer) continue;
    if (part === 'Ctrl' || part === 'Alt' || part === 'Meta' || part === 'Shift') {
      modifiers.push(part === 'Meta' ? 'Cmd' : part);
      continue;
    }
    key = codeToKeyName(part);
  }

  if (modifiers.length > 0) {
    return `${modifiers.join('+')}+${key}`;
  }
  return key;
}

export function comboToFullDisplay(combo: string): string {
  const parts = combo.replace(QUESTION, '?').split('+');
  return parts.map(codeToKeyName).join('+');
}

/**
 * Letter a key press stands for. By default the typed letter (e.key) so AZERTY/Dvorak users get the letter they
 * see; the physical position (e.code) when usePhysicalKeys is on, or when e.key is not an ASCII letter (macOS
 * Option rewrites it).
 */
export function logicalLetter(e: Pick<KeyboardEvent, 'key' | 'code'>, usePhysicalKeys: boolean): string | null {
  if (!usePhysicalKeys && /^[a-zA-Z]$/.test(e.key ?? '')) return e.key.toLowerCase();
  const m = /^Key([A-Z])$/.exec(e.code);
  return m ? m[1].toLowerCase() : null;
}
