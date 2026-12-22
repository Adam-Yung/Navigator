// Label assignment for the Lens. Pure, so the rules are testable without a page:
//  - a label never starts with a character that would extend the typed query (`blocked`), so one key press is
//    never ambiguous between "more of the name" and "pick this one";
//  - a target keeps the label it had (earlier in this session, or last time on this site) whenever that label is
//    still allowed, so labels can be learned;
//  - labels are prefix-free: the best-ranked targets get one key, the overflow gets two.

export interface LabelInput {
  // Label characters, best keys first (home row).
  alphabet: string;
  // Characters that may not start a label right now.
  blocked: string;
  // Per target, in rank order: the label it would like to keep, if any.
  prefer: (string | undefined)[];
}

interface Claims {
  singles: Set<string>;
  doubles: Set<string>;
  prefixes: Set<string>;
}

function unique(chars: string): string[] {
  return [...new Set(chars)];
}

function canClaim(label: string, free: Set<string>, all: Set<string>, c: Claims): boolean {
  const [first, second] = label;
  if (!free.has(first) || c.singles.has(first)) return false;
  if (label.length === 1) return !c.prefixes.has(first);
  return label.length === 2 && all.has(second) && !c.doubles.has(label);
}

function claimPreferred(input: LabelInput, free: Set<string>, all: Set<string>, out: string[]): Claims {
  const claims: Claims = { singles: new Set(), doubles: new Set(), prefixes: new Set() };
  input.prefer.forEach((label, i) => {
    if (!label || !canClaim(label, free, all, claims)) return;
    out[i] = label;
    if (label.length === 1) claims.singles.add(label);
    else {
      claims.doubles.add(label);
      claims.prefixes.add(label[0]);
    }
  });
  return claims;
}

// How many of the pool's worst keys must become two-key prefixes so that `needed` targets all get a label.
function prefixesNeeded(needed: number, pool: number, spare: number, width: number): number {
  for (let k = 0; k <= pool; k++) {
    if (pool - k + spare + k * width >= needed) return k;
  }
  return pool;
}

function* doubleLabels(prefixes: string[], alphabet: string[], taken: Set<string>): Generator<string> {
  for (const p of prefixes) {
    for (const a of alphabet) {
      if (!taken.has(p + a)) yield p + a;
    }
  }
}

/** One label per target ('' when the keys ran out), in the order of `prefer`. */
export function assignLabels(input: LabelInput): string[] {
  const alphabet = unique(input.alphabet);
  const all = new Set(alphabet);
  const blocked = new Set(input.blocked);
  const freeList = alphabet.filter((ch) => !blocked.has(ch));
  const out: string[] = new Array(input.prefer.length).fill('');
  const claims = claimPreferred(input, new Set(freeList), all, out);

  const waiting = out.flatMap((label, i) => (label ? [] : [i]));
  const pool = freeList.filter((ch) => !claims.singles.has(ch) && !claims.prefixes.has(ch));
  const spare = claims.prefixes.size * alphabet.length - claims.doubles.size;
  const k = prefixesNeeded(waiting.length, pool.length, spare, alphabet.length);
  const singles = pool.slice(0, pool.length - k);
  const prefixes = [...pool.slice(pool.length - k), ...claims.prefixes];

  const doubles = doubleLabels(prefixes, alphabet, claims.doubles);
  waiting.forEach((target, n) => {
    out[target] = n < singles.length ? singles[n] : (doubles.next().value ?? '');
  });
  return out;
}
