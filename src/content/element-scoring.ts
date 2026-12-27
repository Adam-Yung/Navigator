// Quick-pick ranking: which on-screen elements deserve Alt+1–0, and in what order.
// The DOM is read once per element (readTraits); everything after that is pure so it can be tested without layout.
// Rationale and tier order: docs/decisions/quick-pick.md.

export type Kind = 'search' | 'text' | 'link' | 'tab' | 'button' | 'control';
export type Region = 'main' | 'nav' | 'aside' | 'footer' | 'other';

export interface Traits {
  kind: Kind;
  region: Region;
  labelled: boolean;
  // Inside an element with role="row": one line of a mail list or a grid.
  inRow?: boolean;
  // Length of the visible text: long link text is a headline (a story, a result, a chat preview).
  textLength: number;
  // Resolved href for links, so several links to one place (title, favicon, URL line of one result) count once.
  href: string | null;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PickCandidate {
  el: HTMLElement;
  box: Box;
  traits: Traits;
  order: number;
}

export interface RankedCandidate extends PickCandidate {
  tier: number;
}

const SEARCH_HINT = /search|query|^q$|find/i;
const TEXT_INPUT_TYPES = new Set(['', 'text', 'email', 'url', 'tel', 'password', 'number']);
const LINK_ROLES = new Set(['link', 'treeitem', 'option']);
const BUTTON_INPUT_TYPES = new Set(['button', 'submit', 'reset', 'image']);

function inputKind(el: HTMLInputElement): Kind {
  const type = (el.getAttribute('type') || '').toLowerCase();
  if (type === 'search') return 'search';
  if (BUTTON_INPUT_TYPES.has(type)) return 'button';
  if (!TEXT_INPUT_TYPES.has(type)) return 'control';
  const hint = `${el.name} ${el.placeholder} ${el.getAttribute('aria-label') || ''}`;
  return SEARCH_HINT.test(hint.trim()) ? 'search' : 'text';
}

function readKind(el: HTMLElement): Kind {
  const tag = el.tagName;
  const role = el.getAttribute('role') || '';
  if (tag === 'INPUT') return inputKind(el as HTMLInputElement);
  if (role === 'searchbox' || role === 'combobox') return 'search';
  if (tag === 'TEXTAREA' || role === 'textbox' || el.isContentEditable) return 'text';
  if (tag === 'A' || LINK_ROLES.has(role)) return 'link';
  if (role === 'tab') return 'tab';
  if (tag === 'BUTTON' || tag === 'SUMMARY' || role === 'button') return 'button';
  return 'control';
}

function readRegion(el: HTMLElement): Region {
  if (el.closest('[role="contentinfo"]')) return 'footer';
  const footer = el.closest('footer');
  // A <footer> inside an article or section is that article's byline, not the page footer.
  if (footer && !footer.closest('article, section, main, [role="main"]')) return 'footer';
  if (el.closest('nav, header, [role="navigation"], [role="banner"], [role="menubar"], [role="tablist"]')) return 'nav';
  if (el.closest('aside, [role="complementary"]')) return 'aside';
  if (el.closest('main, [role="main"], article')) return 'main';
  return 'other';
}

export function readTraits(el: HTMLElement): Traits {
  const kind = readKind(el);
  const textLength = (el.textContent || '').replace(/\s+/g, ' ').trim().length;
  const named = kind === 'link' && !!el.getAttribute('aria-label');
  const href = kind === 'link' ? (el as HTMLAnchorElement).href || el.getAttribute('href') : null;
  return {
    kind,
    region: readRegion(el),
    labelled: textLength >= 2 || named,
    inRow: !!el.closest('[role="row"]'),
    textLength,
    href: href || null,
  };
}

const isButtonish = (c: PickCandidate): boolean => c.traits.kind === 'button' || c.traits.kind === 'control';
const area = (b: Box): number => b.width * b.height;

function similarRow(a: Box, b: Box): boolean {
  return (
    Math.abs(a.left - b.left) <= 6 &&
    Math.abs(a.width - b.width) <= 12 &&
    Math.abs(a.height - b.height) <= Math.max(8, a.height * 0.3)
  );
}

// Gmail's subject links are one 20px line of a taller row, so a row the page marks as one may be that low.
function rowShaped({ traits, box }: PickCandidate): boolean {
  return traits.kind === 'link' && box.width >= 120 && box.height >= (traits.inRow ? 14 : 24) && box.height <= 160;
}

// A row is a wide link stacked in a column with at least two look-alikes: a chat, a mail, a channel.
function findRows(cands: PickCandidate[]): Set<PickCandidate> {
  const shaped = cands.filter(rowShaped);
  return new Set(shaped.filter((c) => shaped.filter((o) => similarRow(c.box, o.box)).length >= 3));
}

// A small button whose centre sits in a row's band (or just past its right edge) is that row's "..." menu,
// close or mute control: the user wants the row, so the control gets no slot.
// Hosts for secondary controls: repeated rows, plus any single wide, tall link (a chat list with one chat).
function controlHosts(cands: PickCandidate[], rows: Set<PickCandidate>): Set<PickCandidate> {
  const wide = cands.filter((c) => c.traits.kind === 'link' && c.box.width >= 200 && c.box.height >= 40);
  return new Set([...rows, ...wide]);
}

function isSecondaryControl(c: PickCandidate, rows: Set<PickCandidate>): boolean {
  if (!isButtonish(c) || c.box.width > 48 || c.box.height > 48) return false;
  const cx = c.box.left + c.box.width / 2;
  const cy = c.box.top + c.box.height / 2;
  for (const row of rows) {
    const r = row.box;
    if (area(r) < area(c.box) * 4) continue;
    if (cy >= r.top && cy <= r.top + r.height && cx >= r.left - 8 && cx <= r.left + r.width + 64) return true;
  }
  return false;
}

// A focusable wrapper inside a link (or a link inside a same-size wrapper) is one target, not two.
function isNestedDuplicate(c: PickCandidate, byEl: Map<HTMLElement, PickCandidate>): boolean {
  let node = c.el.parentElement;
  for (let depth = 0; node && depth < 6; depth++, node = node.parentElement) {
    const outer = byEl.get(node);
    if (outer && area(c.box) >= area(outer.box) * 0.8) return true;
  }
  return false;
}

// Of several links to one href, the one with a label and the most area stands for all of them.
function sameHrefLosers(cands: PickCandidate[]): Set<PickCandidate> {
  const best = new Map<string, PickCandidate>();
  const losers = new Set<PickCandidate>();
  const score = (c: PickCandidate) => (c.traits.labelled ? 1e9 : 0) + area(c.box);
  for (const c of cands) {
    const href = c.traits.href;
    if (!href) continue;
    const held = best.get(href);
    if (!held) best.set(href, c);
    else if (score(c) > score(held)) {
      losers.add(held);
      best.set(href, c);
    } else losers.add(c);
  }
  return losers;
}

const LINK_TIER: Record<Region, number> = { main: 55, other: 55, nav: 52, aside: 50, footer: 5 };
const HEADLINE_TIER = 58;
const HEADLINE_CHARS = 24;

function linkTier(c: PickCandidate): number {
  const { region, labelled, textLength } = c.traits;
  if (!labelled) return 30;
  if (textLength >= HEADLINE_CHARS) return HEADLINE_TIER;
  return LINK_TIER[region];
}

export function tierOf(c: PickCandidate, isRow: boolean): number {
  const { kind, region, labelled } = c.traits;
  if (region === 'footer') return 5;
  if (kind === 'search') return 90;
  if (kind === 'text') return 80;
  if (isRow) return 75;
  if (kind === 'tab') return 60;
  if (kind === 'link') return linkTier(c);
  if (kind === 'control') return 40;
  if (!labelled) return 30;
  return region === 'main' || region === 'other' ? 48 : 45;
}

// Visual rows: tops within 6px of a row's first item share it, so sub-pixel layout jitter cannot swap two items
// that sit side by side. Clustering (not rounding to a grid) means no boundary a 1px shift can cross.
function visualRows(cands: PickCandidate[]): Map<PickCandidate, number> {
  const byTop = [...cands].sort((a, b) => a.box.top - b.box.top || a.order - b.order);
  const rowOf = new Map<PickCandidate, number>();
  let row = -1;
  let rowTop = Number.NEGATIVE_INFINITY;
  for (const c of byTop) {
    if (c.box.top - rowTop > 6) {
      row++;
      rowTop = c.box.top;
    }
    rowOf.set(c, row);
  }
  return rowOf;
}

function byReadingOrder(rowOf: Map<PickCandidate, number>) {
  return (a: RankedCandidate, b: RankedCandidate): number => {
    if (a.tier !== b.tier) return b.tier - a.tier;
    const ar = rowOf.get(a) ?? 0;
    const br = rowOf.get(b) ?? 0;
    if (ar !== br) return ar - br;
    if (Math.abs(a.box.left - b.box.left) > 1) return a.box.left - b.box.left;
    return a.order - b.order;
  };
}

// Every eligible candidate, best first. Slot assignment (quick-pick-slots.ts) takes it from here.
export function rankCandidates(cands: PickCandidate[], viewportArea: number): RankedCandidate[] {
  const sized = cands.filter((c) => c.box.width >= 8 && c.box.height >= 8 && area(c.box) < viewportArea * 0.8);
  const byEl = new Map(sized.map((c) => [c.el, c]));
  const rows = findRows(sized);
  const hosts = controlHosts(sized, rows);
  const losers = sameHrefLosers(sized);
  const eligible = sized.filter((c) => !losers.has(c) && !isNestedDuplicate(c, byEl) && !isSecondaryControl(c, hosts));
  const rowIndex = visualRows(eligible);
  const ranked = eligible.map((c) => ({ ...c, tier: tierOf(c, rows.has(c)) }));
  const rowOf = new Map(ranked.map((r, i) => [r as PickCandidate, rowIndex.get(eligible[i]) ?? 0]));
  return ranked.sort(byReadingOrder(rowOf));
}
