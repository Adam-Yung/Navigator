import { afterEach, describe, expect, it, vi } from 'vitest';
import { placeBadges } from '../src/content/alt-hold-helper';
import { elementKeys, rawElementKey } from '../src/content/element-key';
import { type Kind, type PickCandidate, type Region, rankCandidates, readTraits } from '../src/content/element-scoring';
import { assignSlots, emptySlots, type SlotKeys, slotKeysOf } from '../src/content/quick-pick-slots';
import { hostsToPrune } from '../src/content/quick-pick-store';
import { yieldsToTyping } from '../src/content/typing';
import { digitSlot } from '../src/shared/keys';
import { normalizeRecord, RANKING } from '../src/shared/quick-pick-record';

const VP = 1280 * 800;

function cand(
  name: string,
  kind: Kind,
  box: [number, number, number, number],
  order: number,
  region: Region = 'other',
  labelled = true,
): PickCandidate {
  const el = document.createElement('div');
  el.dataset.name = name;
  return {
    el,
    box: { left: box[0], top: box[1], width: box[2], height: box[3] },
    traits: { kind, region, labelled, textLength: labelled ? 10 : 0, href: null },
    order,
  };
}
const names = (list: { el: HTMLElement }[]) => list.map((c) => c.el.dataset.name);

function chatList(rows = 8): PickCandidate[] {
  const out: PickCandidate[] = [cand('search', 'search', [20, 70, 300, 36], 0, 'nav')];
  for (let i = 0; i < rows; i++) {
    out.push(cand(`row${i}`, 'link', [8, 120 + i * 72, 360, 72], 1 + i * 2, 'nav'));
    out.push(cand(`more${i}`, 'button', [320, 138 + i * 72, 36, 36], 2 + i * 2, 'nav', false));
  }
  out.push(cand('call', 'button', [900, 10, 36, 36], 99, 'nav', false));
  return out;
}

describe('rankCandidates', () => {
  it('ranks chat rows right after search and drops their "..." controls (messenger shape)', () => {
    const ranked = names(rankCandidates(chatList(), VP));
    expect(ranked.slice(0, 9)).toEqual(['search', 'row0', 'row1', 'row2', 'row3', 'row4', 'row5', 'row6', 'row7']);
    expect(ranked.some((n) => n?.startsWith('more'))).toBe(false);
  });

  it('gives mail subjects the numbers, not the tabs and side icons around them (Gmail shape)', () => {
    const tabs = Array.from({ length: 8 }, (_, i) => cand(`tab${i}`, 'tab', [1184, 60 + i * 56, 56, 56], i, 'aside'));
    const mails = Array.from({ length: 12 }, (_, i) =>
      // 212px wide: a side panel is open next to the list.
      cand(`mail${i}`, 'link', [532, 176 + i * 36, 212, 20], 20 + i, 'main'),
    );
    for (const mail of mails) mail.traits.inRow = true;
    expect(names(rankCandidates([...tabs, ...mails], VP)).slice(0, 10)).toEqual(names(mails.slice(0, 10)));
  });

  it('does not take a stack of short one-line links for rows', () => {
    const tab = cand('tab', 'tab', [100, 10, 80, 30], 0);
    const links = Array.from({ length: 5 }, (_, i) => cand(`l${i}`, 'link', [100, 200 + i * 24, 200, 20], 1 + i));
    expect(names(rankCandidates([...links, tab], VP))[0]).toBe('tab');
  });

  it('does not let header buttons crowd out main-content links', () => {
    const header = Array.from({ length: 12 }, (_, i) => cand(`hb${i}`, 'button', [i * 80, 10, 70, 30], i, 'nav'));
    const main = Array.from({ length: 5 }, (_, i) =>
      cand(`ml${i}`, 'link', [100, 200 + i * 30, 80, 20], 20 + i, 'main'),
    );
    expect(names(rankCandidates([...header, ...main], VP)).slice(0, 5)).toEqual(['ml0', 'ml1', 'ml2', 'ml3', 'ml4']);
  });

  it('is independent of input order and of sub-pixel jitter', () => {
    const a = cand('a', 'link', [10, 100.2, 80, 20], 0);
    const b = cand('b', 'link', [10, 99.6, 80, 20], 1);
    expect(names(rankCandidates([a, b], VP))).toEqual(names(rankCandidates([b, a], VP)));
    expect(names(rankCandidates([a, b], VP))).toEqual(['a', 'b']);
  });

  it('puts footers last and drops tiny or page-sized targets', () => {
    const footer = cand('footer-search', 'search', [10, 700, 200, 30], 0, 'footer');
    const link = cand('link', 'link', [10, 100, 80, 20], 1);
    const tiny = cand('tiny', 'button', [10, 10, 4, 4], 2);
    const huge = cand('huge', 'link', [0, 0, 1280, 800], 3);
    expect(names(rankCandidates([footer, link, tiny, huge], VP))).toEqual(['link', 'footer-search']);
  });

  it('counts a focusable wrapper inside a same-size link once', () => {
    const outer = cand('outer', 'link', [0, 0, 200, 40], 0);
    const inner = cand('inner', 'control', [0, 0, 200, 40], 1);
    outer.el.appendChild(inner.el);
    expect(names(rankCandidates([outer, inner], VP))).toEqual(['outer']);
  });
});

describe('rankCandidates on live-site shapes', () => {
  it('drops the "..." control of a single wide chat row (no look-alikes to call it a list)', () => {
    const row = cand('row', 'link', [84, 132, 375, 72], 0, 'nav');
    const more = cand('more', 'button', [430, 150, 36, 36], 1, 'nav', false);
    expect(names(rankCandidates([row, more], VP))).toEqual(['row']);
  });

  it('counts a search result once: title, favicon and URL line share an href', () => {
    const title = cand('title', 'link', [100, 200, 400, 24], 0, 'main');
    const icon = cand('icon', 'link', [70, 200, 16, 16], 1, 'main', false);
    const url = cand('url', 'link', [100, 226, 300, 16], 2, 'main');
    for (const c of [title, icon, url]) c.traits.href = 'https://example.com/a';
    url.box.width = 200;
    expect(names(rankCandidates([icon, title, url], VP))).toEqual(['title']);
  });

  it('ranks headlines above short links and bare counters (HN, GitHub shapes)', () => {
    const nav = cand('new', 'link', [100, 10, 30, 16], 0);
    const story = cand('story', 'link', [100, 40, 400, 16], 1);
    story.traits.textLength = 48;
    const counter = cand('count', 'link', [100, 80, 12, 16], 2, 'main', false);
    expect(names(rankCandidates([nav, story, counter], VP))).toEqual(['story', 'new', 'count']);
  });
});

describe('readTraits', () => {
  it('classifies inputs, regions and icon-only buttons', () => {
    document.body.innerHTML = `
      <header><input id="q" name="q"><button id="icon"><svg></svg></button></header>
      <main><a id="art" href="/x">Article</a><footer><a id="byline" href="/a">Author</a></footer></main>
      <footer><a id="legal" href="/l">Legal</a></footer>`;
    const t = (id: string) => readTraits(document.getElementById(id) as HTMLElement);
    expect(t('q')).toMatchObject({ kind: 'search', region: 'nav' });
    expect(t('icon')).toMatchObject({ kind: 'button', labelled: false });
    expect(t('art').region).toBe('main');
    expect(t('byline').region).toBe('main');
    expect(t('legal').region).toBe('footer');
  });
});

describe('element keys', () => {
  it('survive a re-render that replaces the node', () => {
    const make = () => {
      const a = document.createElement('a');
      a.setAttribute('href', '/t/42/');
      a.setAttribute('aria-label', 'Chat, 3 unread');
      return a;
    };
    expect(elementKeys([make()])).toEqual(elementKeys([make()]));
    expect(rawElementKey(make())).toBe('h:/t/42/');
  });

  it('ignore framework-generated ids and keep repeats distinct', () => {
    const b1 = document.createElement('button');
    b1.id = ':r12:';
    b1.textContent = 'Reply';
    const b2 = document.createElement('button');
    b2.textContent = 'Reply';
    expect(rawElementKey(b1)).toBe(rawElementKey(b2));
    const [k1, k2] = elementKeys([b1, b2]);
    expect(k1.key).not.toBe(k2.key);
    expect([k1.unique, k2.unique]).toEqual([false, false]);
    expect(elementKeys([b2])[0].unique).toBe(true);
  });

  it('are hashed, so page text never reaches storage', () => {
    const a = document.createElement('a');
    a.setAttribute('href', '/private/thread');
    expect(elementKeys([a])[0].key).not.toContain('private');
  });
});

const item = (key: string) => ({ key, item: key });
function run(
  ranked: string[],
  previous: SlotKeys = emptySlots(),
  pins: SlotKeys = emptySlots(),
  present: string[] = [],
) {
  return assignSlots({ ranked: ranked.map(item), previous, pins, pinnedPresent: new Set(present) });
}
const keysOf = (slots: ReturnType<typeof run>) => slots.map((s) => (s ? s.key : null));

describe('assignSlots', () => {
  const base = ['s', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];

  it('follows the ranking on first use and keeps 10 slots', () => {
    expect(keysOf(run(base))).toEqual(base.slice(0, 10));
  });

  it('keeps every element on its number when a new element outranks them', () => {
    const first = slotKeysOf(run(base));
    const second = keysOf(run(['banner', ...base], first));
    expect(second).toEqual(first);
  });

  it('keeps a row on its number when the list reorders', () => {
    const first = slotKeysOf(run(base));
    const reordered = ['s', 'f', 'a', 'b', 'c', 'd', 'e', 'g', 'h', 'i', 'j'];
    expect(keysOf(run(reordered, first))).toEqual(first);
  });

  it('gives a freed slot to the best newcomer', () => {
    const first = slotKeysOf(run(base));
    const next = keysOf(run(['s', 'new', 'a', 'b', 'd', 'e', 'f', 'g', 'h', 'i'], first));
    expect(next[3]).toBe('new');
    expect(next[0]).toBe('s');
  });

  it('renumbers from the ranking when most of the screen changed', () => {
    const first = slotKeysOf(run(base));
    const other = ['s', 'p', 'q', 'r', 't', 'u', 'v', 'w', 'x', 'y'];
    expect(keysOf(run(other, first))).toEqual(other);
  });

  it('renumbers when only toolbars stay and better targets come in (from a mail back to the inbox)', () => {
    const bars = ['s', 'i1', 'i2', 'i3', 'i4', 'i5', 'h1', 'h2', 'h3', 'h4'];
    const inbox = ['s', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9', ...bars.slice(1)];
    expect(keysOf(run(inbox, slotKeysOf(run(bars))))).toEqual(inbox.slice(0, 10));
  });

  it('does not count pins against the numbers to keep', () => {
    const pins = emptySlots();
    for (let i = 0; i < 5; i++) pins[i] = base[i];
    const first = slotKeysOf(run(base, emptySlots(), pins));
    const kept = first.filter(Boolean) as string[];
    const next = [...base.slice(0, 5), 'n1', 'n2', 'n3', ...kept];
    expect(slotKeysOf(run(next, first, pins))).toEqual(first);
  });

  it('never remembers or reuses a look-alike key, so a scroll cannot move a number to the other look-alike', () => {
    const ranked = [
      { key: 's', item: 's' },
      { key: 'reply#2', item: 'B', stable: false },
      { key: 'reply', item: 'A', stable: false },
    ];
    const previous = emptySlots();
    previous[1] = 's';
    const slots = assignSlots({ ranked, previous, pins: emptySlots(), pinnedPresent: new Set() });
    expect(slots.slice(0, 3).map((x) => (x?.kind === 'visible' ? x.item : null))).toEqual(['B', 's', 'A']);
    const remembered = slotKeysOf(slots);
    expect(remembered.slice(0, 3)).toEqual([null, 's', null]);
  });

  it('honours pins, reserves pinned elements that are off screen, frees missing ones', () => {
    const pins = emptySlots();
    pins[0] = 'e';
    pins[1] = 'away';
    pins[2] = 'gone';
    const slots = run(base, emptySlots(), pins, ['away']);
    expect(slots[0]).toMatchObject({ kind: 'visible', key: 'e', pinned: true });
    expect(slots[1]).toEqual({ kind: 'pinned-away', key: 'away' });
    expect(slots[2]).toMatchObject({ kind: 'visible', key: 's' });
    expect(keysOf(slots).filter((k) => k === 'e')).toHaveLength(1);
    expect(slotKeysOf(slots)[0]).toBeNull();
  });
});

describe('hostsToPrune', () => {
  it('drops hosts unused for 90 days and keeps at most 300', () => {
    const now = 1e13;
    const day = 864e5;
    const items: Record<string, unknown> = { settings: {}, 'qp:old': { t: now - 91 * day }, 'qp:new': { t: now } };
    expect(hostsToPrune(items, now)).toEqual(['qp:old']);
    const many: Record<string, unknown> = {};
    for (let i = 0; i < 305; i++) many[`qp:h${i}`] = { t: now - i };
    expect(hostsToPrune(many, now).sort()).toEqual(['qp:h300', 'qp:h301', 'qp:h302', 'qp:h303', 'qp:h304']);
  });
});

describe('normalizeRecord', () => {
  it('coerces junk and short arrays into 10 slots', () => {
    const r = normalizeRecord({
      ranking: RANKING,
      slots: ['a', 3],
      pins: [{ key: 'k', label: 'Search' }, { nope: 1 }],
    });
    expect(r.slots).toHaveLength(10);
    expect(r.slots.slice(0, 2)).toEqual(['a', null]);
    expect(r.pins[0]).toEqual({ key: 'k', label: 'Search' });
    expect(r.pins[1]).toBeNull();
    expect(normalizeRecord('garbage').pins).toHaveLength(10);
  });

  it('forgets numbers given out by an older ranking, and keeps the pins', () => {
    const r = normalizeRecord({ slots: ['a'], pins: [{ key: 'k', label: 'Search' }], t: 5 });
    expect(r.slots[0]).toBeNull();
    expect(r.pins[0]?.key).toBe('k');
  });
});

const key = (init: Partial<KeyboardEvent>) =>
  ({ altKey: true, ctrlKey: false, metaKey: false, ...init }) as KeyboardEvent;

describe('quick-pick keys', () => {
  afterEach(() => vi.unstubAllGlobals());
  const altGraph = { code: 'Digit3', key: '£', getModifierState: (k: string) => k === 'AltGraph' };

  it('takes Option+digit in Firefox on a Mac, which reports Option as AltGraph', () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel' });
    expect(digitSlot(key(altGraph), 'Alt+Digits')).toBe(2);
  });

  it('leaves AltGr+digit to typing everywhere else', () => {
    vi.stubGlobal('navigator', { platform: 'Win32' });
    expect(digitSlot(key(altGraph), 'Alt+Digits')).toBe(-1);
  });

  it('maps Alt+1..9 and Alt+0 by physical key, ignoring AltGr and Meta', () => {
    expect(digitSlot(key({ code: 'Digit1', key: '¡' }), 'Alt+Digits')).toBe(0);
    expect(digitSlot(key({ code: 'Digit0', key: 'º' }), 'Alt+Digits')).toBe(9);
    expect(digitSlot(key({ code: 'Digit3', ctrlKey: true }), 'Alt+Digits')).toBe(-1);
    expect(digitSlot(key({ code: 'Digit3', metaKey: true }), 'Alt+Digits')).toBe(-1);
    expect(digitSlot(key({ code: 'Digit3', altKey: false }), 'Alt+Digits')).toBe(-1);
  });

  it('leaves typed ASCII characters to text fields on macOS only', () => {
    expect(yieldsToTyping(key({ key: '[' }), true, true)).toBe(true);
    expect(yieldsToTyping(key({ key: '£' }), true, true)).toBe(false);
    expect(yieldsToTyping(key({ key: '[' }), false, true)).toBe(false);
    expect(yieldsToTyping(key({ key: '#' }), true, false)).toBe(false);
  });
});

describe('placeBadges', () => {
  it('keeps badges inside the viewport and apart', () => {
    const placed = placeBadges(
      [
        { left: -50, top: -10 },
        { left: 0, top: 0 },
        { left: 2000, top: 2000 },
      ],
      1280,
      800,
    );
    expect(placed[0]).toEqual({ left: 2, top: 2 });
    expect(placed[1].left).toBeGreaterThanOrEqual(22);
    expect(placed[2]).toEqual({ left: 1258, top: 778 });
  });
});
