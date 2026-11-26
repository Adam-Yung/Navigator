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
  | { ok: false; reason: 'conflict'; other: keyof Keybindings };

// A bare key would hijack normal typing on every page: the content script only skips its handlers for
// editable fields when Alt is not held, so a binding needs Alt, Ctrl or Meta to be safe and reachable.
export function checkCombo(current: keyof Keybindings, combo: string, bindings: Keybindings): ComboCheck {
  const mods = combo.split('+');
  if (!mods.includes('Alt') && !mods.includes('Ctrl') && !mods.includes('Meta')) {
    return { ok: false, reason: 'needs-modifier' };
  }
  for (const [k, v] of Object.entries(bindings)) {
    if (k !== current && v === combo) return { ok: false, reason: 'conflict', other: k as keyof Keybindings };
  }
  return { ok: true };
}

export function pinSlotName(index: number): string {
  return `Alt+${slotLabel(index)}`;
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
