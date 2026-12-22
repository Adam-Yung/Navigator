// The Lens matcher: a query matches a name when it can be read off the name's words, each query letter either
// continuing the current word or starting the next one ("pr" and "pullr" both match "Pull requests", "req" matches
// its second word). The same walk also yields which letters could come next, which is what keeps labels and
// typing apart: a label is never a letter that would extend the query (docs/decisions/lens.md).

const MAX_WORDS = 8;
// A match may start at any of the first few words; later words are reachable only by continuing from those.
const MAX_START_WORDS = 6;
const WORD = /[\p{L}\p{N}]+/gu;
const CAMEL_BOUNDARY = /([\p{Ll}\p{N}])(\p{Lu})/gu;
const DIACRITICS = /\p{M}+/gu;

/** Lowercase, accent-free form of one typed or read character sequence. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(DIACRITICS, '').toLowerCase();
}

export function tokenize(name: string): string[] {
  const spaced = name.replace(CAMEL_BOUNDARY, '$1 $2');
  const words = fold(spaced).match(WORD) || [];
  return words.slice(0, MAX_WORDS);
}

interface State {
  word: number;
  // Letters of `word` consumed so far.
  at: number;
  cost: number;
}

export interface Match {
  // Lower is better: 0 is a match from the first letter of the name with no skipped letters.
  cost: number;
  // Every character that would keep this name matching if typed next.
  next: string;
}

const START_COST = 10;
const HOP_COST = 3;
const EXACT_BONUS = 6;

function startStates(words: string[], maxStart: number): State[] {
  const count = Math.min(words.length, maxStart);
  return Array.from({ length: count }, (_, word) => ({ word, at: 0, cost: word * START_COST }));
}

function keep(best: Map<number, State>, state: State): void {
  const id = state.word * 64 + state.at;
  const held = best.get(id);
  if (!held || state.cost < held.cost) best.set(id, state);
}

function step(words: string[], states: State[], ch: string): State[] {
  const best = new Map<number, State>();
  for (const s of states) {
    if (words[s.word][s.at] === ch) keep(best, { word: s.word, at: s.at + 1, cost: s.cost });
    const hop = s.at > 0 && words[s.word + 1]?.[0] === ch;
    if (hop) keep(best, { word: s.word + 1, at: 1, cost: s.cost + HOP_COST });
  }
  return [...best.values()];
}

function nextChars(words: string[], states: State[]): string {
  const out = new Set<string>();
  for (const s of states) {
    const same = words[s.word][s.at];
    if (same) out.add(same);
    const hop = s.at > 0 ? words[s.word + 1]?.[0] : undefined;
    if (hop) out.add(hop);
  }
  return [...out].join('');
}

function isWholeName(words: string[], s: State): boolean {
  return s.word === words.length - 1 && s.at === words[s.word].length;
}

/**
 * `query` must already be folded and free of spaces. An empty query matches everything. `maxStart` limits how many
 * leading words a match may start at.
 */
export function matchWords(words: string[], query: string, maxStart = MAX_START_WORDS): Match | null {
  if (words.length === 0) return null;
  let states = startStates(words, maxStart);
  for (const ch of query) {
    states = step(words, states, ch);
    if (states.length === 0) return null;
  }
  let cost = Number.POSITIVE_INFINITY;
  for (const s of states) cost = Math.min(cost, isWholeName(words, s) ? s.cost - EXACT_BONUS : s.cost);
  return { cost, next: nextChars(words, states) };
}
