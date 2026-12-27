// The quick-pick record format shared by the content script (writer) and the options page (pin list).
// One record per host in storage.local under `qp:<host>`; see docs/features/quick-pick.md.

export const SLOT_COUNT = 10;
export const QP_PREFIX = 'qp:';
/** Raise it when the ranking changes: numbers given out by the old one would otherwise stay for good. Pins are kept. */
export const RANKING = 2;

export interface Pin {
  key: string;
  label: string;
}

export interface QuickPickRecord {
  slots: (string | null)[];
  pins: (Pin | null)[];
  ranking: number;
  t: number;
}

export function slotLabel(idx: number): string {
  return idx === 9 ? '0' : String(idx + 1);
}

export function blankRecord(): QuickPickRecord {
  return { slots: new Array(SLOT_COUNT).fill(null), pins: new Array(SLOT_COUNT).fill(null), ranking: RANKING, t: 0 };
}

function padTo<T>(list: unknown, fill: T): T[] {
  const arr = Array.isArray(list) ? list.slice(0, SLOT_COUNT) : [];
  while (arr.length < SLOT_COUNT) arr.push(fill);
  return arr as T[];
}

// Stored data may come from an older version or another tab mid-write: coerce, never trust its shape.
export function normalizeRecord(raw: unknown): QuickPickRecord {
  if (!raw || typeof raw !== 'object') return blankRecord();
  const r = raw as Partial<QuickPickRecord>;
  const slots = padTo<string | null>(r.ranking === RANKING ? r.slots : null, null).map((s) =>
    typeof s === 'string' ? s : null,
  );
  const pins = padTo<Pin | null>(r.pins, null).map((p) =>
    p && typeof p.key === 'string' ? { key: p.key, label: String(p.label || '') } : null,
  );
  return { slots, pins, ranking: RANKING, t: typeof r.t === 'number' ? r.t : 0 };
}
