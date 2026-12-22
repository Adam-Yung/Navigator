import { getAPI } from '../../shared/browser-api';
import { LENS_PREFIX } from '../../shared/constants';
import { hashKey } from '../element-key';

// What the Lens learns on a site, so the same keys keep reaching the same target: how often each target is
// picked, which label it was picked with, and which target the user chose for a typed query. One record per host
// in storage.local under `lens:<host>`. Only hashes are stored (element keys and queries), never page text; it is
// written only when the user actually picks something, and never in incognito.

const SAVE_DELAY_MS = 400;
const MAX_TARGETS = 300;
const MAX_QUERIES = 200;
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_HOSTS = 300;
const DAY_MS = 24 * 60 * 60 * 1000;
const HALF_LIFE_DAYS = 30;
const MAX_BOOST = 12;

export interface LensRecord {
  // key → [times picked, day last picked]
  f: Record<string, [number, number]>;
  // key → label it was last picked with
  l: Record<string, string>;
  // hashed query → key chosen for it
  q: Record<string, string>;
  t: number;
}

let host = '';
let record: LensRecord = blankRecord();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pruned = false;

export function blankRecord(): LensRecord {
  return { f: {}, l: {}, q: {}, t: 0 };
}

function plainObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function isUsage(v: unknown): v is [number, number] {
  return Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number';
}

// Stored data may come from another version or a half-finished write: coerce, never trust its shape.
export function normalizeRecord(raw: unknown): LensRecord {
  const r = plainObject(raw);
  const strings = (o: unknown) =>
    Object.fromEntries(Object.entries(plainObject(o)).filter(([, v]) => typeof v === 'string')) as Record<
      string,
      string
    >;
  const f = Object.fromEntries(Object.entries(plainObject(r.f)).filter(([, v]) => isUsage(v))) as LensRecord['f'];
  return { f, l: strings(r.l), q: strings(r.q), t: typeof r.t === 'number' ? r.t : 0 };
}

/** Ranking bonus for a target picked `count` times, last on `day`: grows with use, halves every 30 idle days. */
export function boostOf(usage: [number, number] | undefined, today: number): number {
  if (!usage) return 0;
  const [count, day] = usage;
  const decay = 0.5 ** (Math.max(0, today - day) / HALF_LIFE_DAYS);
  return Math.min(MAX_BOOST, Math.log2(1 + count) * 4) * decay;
}

function dropOldest<T>(map: Record<string, T>, max: number, age: (v: T) => number): void {
  const keys = Object.keys(map);
  if (keys.length <= max) return;
  keys.sort((a, b) => age(map[a]) - age(map[b]));
  for (const key of keys.slice(0, keys.length - max)) delete map[key];
}

/** Keeps the record bounded: least recently picked targets go first, with their labels and queries. */
export function trimRecord(r: LensRecord): void {
  dropOldest(r.f, MAX_TARGETS, (u) => u[1] * 1e6 + u[0]);
  for (const key of Object.keys(r.l)) if (!r.f[key]) delete r.l[key];
  for (const [query, key] of Object.entries(r.q)) if (!r.f[key]) delete r.q[query];
  const queries = Object.keys(r.q);
  for (const query of queries.slice(0, Math.max(0, queries.length - MAX_QUERIES))) delete r.q[query];
}

function storageKey(h: string): string {
  return `${LENS_PREFIX}${h}`;
}

function persistent(): boolean {
  const api = getAPI();
  return !!api?.storage?.local && !api?.extension?.inIncognitoContext;
}

export async function loadLensMemory(currentHost: string): Promise<void> {
  host = currentHost;
  record = blankRecord();
  if (!persistent()) return;
  try {
    const result = await getAPI().storage.local.get(storageKey(host));
    record = normalizeRecord(result?.[storageKey(host)]);
  } catch {
    record = blankRecord();
  }
}

// Hosts not used for MAX_AGE_MS, then the least recently used beyond MAX_HOSTS: the store must not become a
// browsing history.
export function hostsToPrune(items: Record<string, unknown>, now: number): string[] {
  const entries = Object.entries(items)
    .filter(([k]) => k.startsWith(LENS_PREFIX))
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
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    Promise.resolve(getAPI().storage.local.set({ [storageKey(host)]: record }))
      .then(pruneOnce)
      .catch(() => {
        // Storage unavailable (extension reloaded under the page): memory still works for this page.
      });
  }, SAVE_DELAY_MS);
}

const today = (): number => Math.floor(Date.now() / DAY_MS);

export function boostFor(key: string): number {
  return boostOf(record.f[key], today());
}

export function labelFor(key: string): string | undefined {
  return record.l[key];
}

export function learnedFor(query: string): string | undefined {
  return query ? record.q[hashKey(query)] : undefined;
}

export interface Pick {
  key: string;
  // Label the target carried when it was picked, if it had one.
  label?: string;
  query: string;
}

export function recordPick(pick: Pick): void {
  const usage = record.f[pick.key];
  record.f[pick.key] = [(usage ? usage[0] : 0) + 1, today()];
  if (pick.label) record.l[pick.key] = pick.label;
  if (pick.query) record.q[hashKey(pick.query)] = pick.key;
  record.t = Date.now();
  trimRecord(record);
  scheduleSave();
}

export function resetLensMemoryForTests(): void {
  host = '';
  record = blankRecord();
  pruned = false;
}
