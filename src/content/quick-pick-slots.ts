// Slot assignment for Alt+1–9, Alt+0: pure, so the stability rules are testable without a browser.
// Rules (docs/decisions/quick-pick.md): pins first, then every element keeps the slot it had while it stays
// on screen, then free slots take the best-ranked newcomers. When most of what matters on the screen changed (scroll,
// navigation) the old numbering means nothing, so it is dropped and slots follow the ranking again.

import { SLOT_COUNT } from '../shared/quick-pick-record';

export { SLOT_COUNT } from '../shared/quick-pick-record';

// Fewer than this share of the previous slots still among the best on screen means "a different screen": renumber.
// Being on screen is not enough: toolbars stay when an app goes from one mail to the inbox, and would keep every number.
const KEEP_RATIO = 0.6;

export type SlotKeys = (string | null)[];

export type Slot<T> =
  | { kind: 'visible'; key: string; item: T; pinned: boolean; stable: boolean }
  | { kind: 'pinned-away'; key: string };

// `stable: false` marks a key that is not unique on the page (two identical "Reply" buttons): it cannot carry a
// number or a pin across scans, because after a scroll it could name the other look-alike.
export interface RankedEntry<T> {
  key: string;
  item: T;
  stable?: boolean;
}

export interface SlotInput<T> {
  ranked: RankedEntry<T>[];
  previous: SlotKeys;
  pins: SlotKeys;
  // Pinned keys that exist in the page but are off screen; their slot stays reserved so the key scrolls to them.
  pinnedPresent: Set<string>;
}

export function emptySlots(): SlotKeys {
  return new Array(SLOT_COUNT).fill(null);
}

function placePins<T>(input: SlotInput<T>, byKey: Map<string, T>, slots: (Slot<T> | null)[], used: Set<string>): void {
  input.pins.forEach((key, i) => {
    if (!key) return;
    const item = byKey.get(key);
    if (item !== undefined) {
      slots[i] = { kind: 'visible', key, item, pinned: true, stable: true };
      used.add(key);
    } else if (input.pinnedPresent.has(key)) {
      slots[i] = { kind: 'pinned-away', key };
    }
  });
}

function keepPrevious<T>(
  input: SlotInput<T>,
  byKey: Map<string, T>,
  slots: (Slot<T> | null)[],
  used: Set<string>,
): void {
  const candidates: [number, string, T][] = [];
  const unpinned = input.ranked.filter((r) => !input.pins.includes(r.key));
  const best = new Set(unpinned.slice(0, SLOT_COUNT).map((r) => r.key));
  let previousCount = 0;
  input.previous.forEach((key, i) => {
    if (!key || input.pins[i]) return;
    previousCount++;
    const item = byKey.get(key);
    if (item !== undefined && !slots[i] && !used.has(key)) candidates.push([i, key, item]);
  });
  if (candidates.filter(([, key]) => best.has(key)).length < Math.ceil(previousCount * KEEP_RATIO)) return;
  for (const [i, key, item] of candidates) {
    slots[i] = { kind: 'visible', key, item, pinned: false, stable: true };
    used.add(key);
  }
}

function fillFree<T>(input: SlotInput<T>, slots: (Slot<T> | null)[], used: Set<string>): void {
  let next = 0;
  for (let i = 0; i < SLOT_COUNT; i++) {
    if (slots[i]) continue;
    while (next < input.ranked.length && used.has(input.ranked[next].key)) next++;
    if (next >= input.ranked.length) return;
    const { key, item, stable = true } = input.ranked[next++];
    slots[i] = { kind: 'visible', key, item, pinned: false, stable };
    used.add(key);
  }
}

export function assignSlots<T>(input: SlotInput<T>): (Slot<T> | null)[] {
  const byKey = new Map<string, T>();
  for (const { key, item, stable = true } of input.ranked) if (stable && !byKey.has(key)) byKey.set(key, item);
  const slots: (Slot<T> | null)[] = new Array(SLOT_COUNT).fill(null);
  const used = new Set<string>();
  placePins(input, byKey, slots, used);
  keepPrevious(input, byKey, slots, used);
  fillFree(input, slots, used);
  return slots;
}

// What to remember for next time: visible, unpinned, stable slots only (pins are stored separately).
export function slotKeysOf<T>(slots: (Slot<T> | null)[]): SlotKeys {
  return slots.map((s) => (s && s.kind === 'visible' && !s.pinned && s.stable ? s.key : null));
}
