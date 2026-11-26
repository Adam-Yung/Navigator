export function buildComboString(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.metaKey) parts.push('Meta');
  if (e.shiftKey) parts.push('Shift');
  parts.push(e.code);
  return parts.join('+');
}

const CODE_TO_DISPLAY: Record<string, string> = {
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
  if (part.startsWith('Digit')) return part.slice(5);
  return CODE_TO_DISPLAY[part] || part;
}

export function comboToDisplayKey(combo: string): string {
  const modifiers: string[] = [];
  let key = '';

  for (const part of combo.split('+')) {
    if (part === 'Alt') continue;
    if (part === 'Ctrl' || part === 'Meta' || part === 'Shift') {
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
  const parts = combo.split('+');
  return parts
    .map((part) => {
      if (part === 'Ctrl' || part === 'Alt' || part === 'Meta' || part === 'Shift') return part;
      if (part.startsWith('Key')) return part.slice(3);
      if (part.startsWith('Digit')) return part.slice(5);
      return CODE_TO_DISPLAY[part] || part;
    })
    .join('+');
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
