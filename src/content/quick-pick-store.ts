import { getAPI } from '../shared/browser-api';
import {
  blankRecord,
  normalizeRecord,
  type Pin,
  QP_PREFIX,
  type QuickPickRecord,
  SLOT_COUNT,
} from '../shared/quick-pick-record';
import type { SlotKeys } from './quick-pick-slots';

// Per-host quick-pick memory. In memory it is updated on every computation, so numbers stay put between presses;
// it is written to storage.local only when the user actually picks or pins on the host, never from just
// holding Alt, and never in incognito. Slots are hashed element keys; pin labels are what the user pinned.

export type { Pin } from '../shared/quick-pick-record';

const SAVE_DELAY_MS = 400;
// Records of hosts not used for this long are dropped, and at most MAX_HOSTS are kept: the store must not turn
// into a browsing history.
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_HOSTS = 300;

let host = '';
let record: QuickPickRecord = blankRecord();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pruned = false;

function storageKey(h: string): string {
  return `${QP_PREFIX}${h}`;
}

function persistent(): boolean {
  const api = getAPI();
  return !!api?.storage?.local && !api?.extension?.inIncognitoContext;
}

export async function loadQuickPickStore(currentHost: string): Promise<void> {
  host = currentHost;
  if (!persistent()) return;
  try {
    const result = await getAPI().storage.local.get(storageKey(host));
    record = normalizeRecord(result?.[storageKey(host)]);
  } catch {
    record = blankRecord();
  }
}

export function getRecord(): QuickPickRecord {
  return record;
}

export function pinKeys(): SlotKeys {
  return record.pins.map((p) => (p ? p.key : null));
}

// Hosts to drop: older than MAX_AGE_MS, then the least recently used beyond MAX_HOSTS.
export function hostsToPrune(items: Record<string, unknown>, now: number): string[] {
  const entries = Object.entries(items)
    .filter(([k]) => k.startsWith(QP_PREFIX))
    .map(([k, v]) => [k, normalizeRecord(v).t] as const)
    .sort((a, b) => b[1] - a[1]);
  return entries.filter(([, t], i) => now - t > MAX_AGE_MS || i >= MAX_HOSTS).map(([k]) => k);
}

async function pruneOnce(): Promise<void> {
  if (pruned) return;
  pruned = true;
  const local = getAPI().storage.local;
  const stale = hostsToPrune(await local.get(null), Date.now()).filter((k) => k !== storageKey(host));
  if (stale.length > 0) await local.remove(stale);
}

function scheduleSave(): void {
  if (!persistent()) return;
  record.t = Date.now();
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const local = getAPI().storage.local;
    Promise.resolve(local.set({ [storageKey(host)]: record }))
      .then(pruneOnce)
      .catch(() => {
        // Storage unavailable (extension reloaded under the page): memory still works for this page.
      });
  }, SAVE_DELAY_MS);
}

// Called on every computation: memory only.
export function rememberSlots(slots: SlotKeys): void {
  record.slots = slots.slice(0, SLOT_COUNT);
}

// Called when the user picked something on this host: now the memory is worth keeping.
export function commitSlots(): void {
  scheduleSave();
}

// Pinning a key moves it: one element never owns two slots.
export function setPin(slot: number, pin: Pin | null): void {
  if (pin) record.pins = record.pins.map((p) => (p && p.key === pin.key ? null : p));
  record.pins[slot] = pin;
  scheduleSave();
}

// Another tab or the options page changed this host's pins: adopt them so this page does not overwrite them.
export function watchQuickPickStore(): void {
  getAPI()?.storage?.onChanged?.addListener((changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== 'local' || !host) return;
    const change = changes[storageKey(host)];
    if (change) record.pins = normalizeRecord(change.newValue).pins;
  });
}
