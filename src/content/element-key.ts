// Identity keys for quick-pick slots: the same logical target must get the same key after a SPA re-render
// replaces its DOM node, and after a reload. Keys are hashed before they are stored, so page text never
// reaches extension storage.

// Framework-generated ids (React ":r1:", "ember123", uuids) change between renders, so they are not identity.
const UNSTABLE_ID = /\d{3,}|^:|:r|[0-9a-f]{8,}/i;
const TEST_ID_ATTRS = ['data-testid', 'data-test-id', 'data-qa', 'data-cy'];

function hrefKey(el: HTMLElement): string | null {
  const raw = el.getAttribute('href');
  if (!raw || raw === '#' || raw.startsWith('javascript:')) return null;
  try {
    const url = new URL(raw, location.href);
    const origin = url.origin === location.origin ? '' : url.origin;
    return `h:${origin}${url.pathname}${url.search}${url.hash}`;
  } catch {
    return `h:${raw}`;
  }
}

function attrKey(el: HTMLElement): string | null {
  for (const attr of TEST_ID_ATTRS) {
    const value = el.getAttribute(attr);
    if (value) return `t:${value}`;
  }
  if (el.id && !UNSTABLE_ID.test(el.id)) return `i:${el.id}`;
  const name = el.getAttribute('name');
  if (name) return `n:${el.tagName}:${name}`;
  return null;
}

function accessibleName(el: HTMLElement): string {
  const raw =
    el.getAttribute('aria-label') ||
    el.getAttribute('placeholder') ||
    el.getAttribute('title') ||
    el.textContent ||
    el.getAttribute('alt') ||
    '';
  return raw.replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 60);
}

export function rawElementKey(el: HTMLElement): string {
  const role = el.getAttribute('role') || '';
  const type = el.getAttribute('type') || '';
  return hrefKey(el) || attrKey(el) || `a:${el.tagName}:${role}:${type}:${accessibleName(el)}`;
}

// cyrb53: small, fast, well-distributed. Only keys unique on the page are remembered or pinned, so a hash
// collision is the only way two elements can share one, and at 53 bits that is negligible.
export function hashKey(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export interface ElementKey {
  key: string;
  // False when another element in the same list has the same identity: such a key is only good for this scan.
  unique: boolean;
}

// Keys for a list of elements in DOM order. Repeats of one raw key get a counter (#2, #3) so they stay distinct
// within one scan, and are marked not unique: the counter depends on which look-alikes are in the list, so it
// must never be remembered or pinned.
export function elementKeys(els: HTMLElement[]): ElementKey[] {
  const raws = els.map(rawElementKey);
  const total = new Map<string, number>();
  for (const raw of raws) total.set(raw, (total.get(raw) || 0) + 1);
  const seen = new Map<string, number>();
  return raws.map((raw) => {
    const n = (seen.get(raw) || 0) + 1;
    seen.set(raw, n);
    return { key: hashKey(n === 1 ? raw : `${raw}#${n}`), unique: total.get(raw) === 1 };
  });
}
