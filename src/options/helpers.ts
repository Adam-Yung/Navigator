import { anyDigit, comboToFullDisplay } from '../shared/keys';
import { QP_PREFIX, type QuickPickRecord, slotLabel } from '../shared/quick-pick-record';
import type { Keybindings } from '../shared/types';

export type { QuickPickRecord } from '../shared/quick-pick-record';

export interface HostPins {
  storageKey: string;
  host: string;
  pins: { index: number; label: string }[];
}

export type ComboCheck =
  | { ok: true }
  | { ok: false; reason: 'needs-modifier' }
  | { ok: false; reason: 'needs-digit' }
  | { ok: false; reason: 'browser-only' }
  | { ok: false; reason: 'conflict'; other: keyof Keybindings };

const DIGIT_ACTIONS: (keyof Keybindings)[] = ['quickPick', 'quickPickPin'];

/** What a recorded combo is stored as: quick-pick takes the modifiers and stands for all ten digits. */
export function recordedCombo(action: keyof Keybindings, combo: string): string {
  return DIGIT_ACTIONS.includes(action) ? anyDigit(combo) : combo;
}

// New tab, new window, close tab (and quit on macOS) never reach a page or an extension's content script.
export function isBrowserOnly(combo: string, isMac: boolean): boolean {
  return isMac ? /^Meta\+(Shift\+)?Key[NTWQ]$/.test(combo) : /^Ctrl\+(Shift\+)?Key[NTW]$/.test(combo);
}

function sameKeys(a: string, b: string): boolean {
  if (a === '' || b === '') return false;
  return a === b || (a.endsWith('Digits') && a === anyDigit(b)) || (b.endsWith('Digits') && b === anyDigit(a));
}

// A bare key would hijack normal typing on every page: the content script only skips its handlers for
// editable fields when Alt is not held, so a binding needs Alt, Ctrl or Meta to be safe and reachable.
export function checkCombo(
  current: keyof Keybindings,
  combo: string,
  bindings: Keybindings,
  isMac = false,
): ComboCheck {
  const mods = combo.split('+');
  if (!mods.includes('Alt') && !mods.includes('Ctrl') && !mods.includes('Meta')) {
    return { ok: false, reason: 'needs-modifier' };
  }
  if (DIGIT_ACTIONS.includes(current) && !combo.endsWith('Digits')) return { ok: false, reason: 'needs-digit' };
  if (isBrowserOnly(combo, isMac)) return { ok: false, reason: 'browser-only' };
  for (const [k, v] of Object.entries(bindings)) {
    if (k !== current && sameKeys(v, combo)) return { ok: false, reason: 'conflict', other: k as keyof Keybindings };
  }
  return { ok: true };
}

export function pinSlotName(index: number, quickPick: string): string {
  return quickPick ? comboToFullDisplay(quickPick.replace('Digits', slotLabel(index))) : slotLabel(index);
}

export function collectPins(items: Record<string, unknown>): HostPins[] {
  const out: HostPins[] = [];
  for (const [storageKey, value] of Object.entries(items)) {
    if (!storageKey.startsWith(QP_PREFIX)) continue;
    const rec = value as Partial<QuickPickRecord> | null;
    if (!rec || !Array.isArray(rec.pins)) continue;
    const pins: HostPins['pins'] = [];
    rec.pins.forEach((p, index) => {
      if (p) pins.push({ index, label: p.label });
    });
    if (pins.length > 0) out.push({ storageKey, host: storageKey.slice(QP_PREFIX.length), pins });
  }
  return out.sort((a, b) => a.host.localeCompare(b.host));
}

// Slots are kept: they hold the quick-pick memory, which is independent of user pins.
export function withPinCleared(rec: QuickPickRecord, index: number | 'all'): QuickPickRecord {
  const pins = rec.pins.map((p, i) => (index === 'all' || i === index ? null : p));
  return { ...rec, pins };
}
