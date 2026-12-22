// What a target is called. The Lens is driven by typing a target's name, so every target needs one: the text
// the user can read on it when there is any, otherwise its accessible name, otherwise a name inferred from how
// the site's own markup refers to it (icon class, test id, link path), otherwise its kind ("button").
// `shown: false` means the name is not readable on the page, so the Lens has to print it next to the target.

export interface TargetName {
  text: string;
  shown: boolean;
}

const MAX_NAME = 80;
const HAS_WORD = /[\p{L}\p{N}]/u;
const BUTTON_INPUTS = new Set(['button', 'submit', 'reset']);
const TOGGLE_INPUTS = new Set(['checkbox', 'radio']);
const TEST_ID_ATTRS = ['data-testid', 'data-test-id', 'data-test', 'data-qa', 'data-cy', 'data-icon', 'data-action'];
// Icon-font and sprite conventions: the part after the prefix says what the icon is.
const ICON_CLASS = /^(?:fa|fas|far|fab|icon|icons|octicon|bi|mdi|lucide|glyphicon|ti|ri|ion|feather|codicon)[-_](.+)$/i;
const NOISE = new Set([
  'icon',
  'icons',
  'btn',
  'button',
  'svg',
  'img',
  'image',
  'link',
  'js',
  'ui',
  'fa',
  'fw',
  'lg',
  'sm',
  'md',
  'wrapper',
  'container',
  'component',
  'root',
  'outline',
  'solid',
  'fill',
  'regular',
  'html',
  'php',
  'index',
]);
// Generated fragments (hashes, counters, React ids) say nothing about the target.
const GENERATED = /\d{3,}|^[0-9a-f]{6,}$|^[a-z]?\d+$/i;

function clean(text: string | null | undefined): string {
  return (text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
}

function wordy(text: string): boolean {
  return HAS_WORD.test(text);
}

/** Words of an identifier such as "icon-trashCan_2" → "trash can". Empty when nothing meaningful is left. */
export function identifierWords(identifier: string): string {
  const parts = identifier
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/);
  const kept = parts.filter((p) => p.length > 1 && !NOISE.has(p) && !GENERATED.test(p));
  return kept.slice(0, 3).join(' ');
}

const SKIPPED_TAGS = new Set(['svg', 'style', 'script', 'noscript', 'template']);
// Text kept in the DOM for screen readers only: a name, but not one the user can read off the page.
const SCREEN_READER_ONLY =
  /(?:^|[\s_-])(?:sr[-_]only|visually[-_]?hidden|screen[-_]?reader[-\w]*|a11y[-_]hidden)(?:$|[\s_-])/i;

function isUnseen(el: Element): boolean {
  return SKIPPED_TAGS.has(el.tagName.toLowerCase()) || SCREEN_READER_ONLY.test(el.getAttribute('class') || '');
}

function collectText(node: Node, out: string[]): void {
  for (const child of node.childNodes) {
    if (child.nodeType === 3) out.push(child.nodeValue || '');
    else if (child.nodeType === 1 && !isUnseen(child as Element)) collectText(child, out);
  }
}

/** Text a sighted user can read on the element (no SVG titles, styles or screen-reader-only spans). */
function readableText(el: HTMLElement): string {
  const out: string[] = [];
  collectText(el, out);
  return clean(out.join(' '));
}

function screenReaderText(el: HTMLElement): string {
  for (const node of el.querySelectorAll('[class]')) {
    if (SCREEN_READER_ONLY.test(node.getAttribute('class') || '')) return clean(node.textContent);
  }
  return '';
}

function labelText(el: HTMLElement): string {
  const labels = (el as HTMLInputElement).labels;
  const own = labels && labels.length > 0 ? clean(labels[0].textContent) : '';
  return own || clean(el.closest('label')?.textContent);
}

function labelledBy(el: HTMLElement): string {
  const ids = el.getAttribute('aria-labelledby');
  if (!ids) return '';
  const doc = el.ownerDocument;
  return clean(
    ids
      .split(/\s+/)
      .map((id) => doc.getElementById(id)?.textContent || '')
      .join(' '),
  );
}

function hiddenName(el: HTMLElement): string {
  return (
    clean(el.getAttribute('aria-label')) ||
    clean(el.getAttribute('title')) ||
    screenReaderText(el) ||
    clean(el.querySelector('img[alt]')?.getAttribute('alt')) ||
    clean(el.querySelector('svg > title')?.textContent) ||
    clean((el as HTMLImageElement).alt)
  );
}

function iconClassName(el: Element): string {
  for (const cls of el.classList) {
    const m = ICON_CLASS.exec(cls);
    const words = m ? identifierWords(m[1]) : '';
    if (words) return words;
  }
  return '';
}

function iconName(el: HTMLElement): string {
  for (const node of [el, ...el.querySelectorAll('i, svg, span, use')].slice(0, 8)) {
    const fromClass = iconClassName(node);
    if (fromClass) return fromClass;
    const sprite = node.getAttribute('href') || node.getAttribute('xlink:href');
    if (node.tagName.toLowerCase() === 'use' && sprite) return identifierWords(sprite.split('#').pop() || '');
  }
  return '';
}

function attributeName(el: HTMLElement): string {
  for (const attr of TEST_ID_ATTRS) {
    const words = identifierWords(el.getAttribute(attr) || '');
    if (words) return words;
  }
  return identifierWords(el.id) || identifierWords(el.getAttribute('name') || '');
}

function pathName(el: HTMLElement): string {
  const raw = el.getAttribute('href') || el.querySelector('img[src]')?.getAttribute('src') || '';
  if (!raw || raw.startsWith('javascript:') || raw.startsWith('data:')) return '';
  const path = raw.split(/[?#]/)[0].replace(/\/+$/, '');
  const last = path.split('/').pop() || '';
  return identifierWords(last.replace(/\.[a-z0-9]{2,5}$/i, ''));
}

function inferredName(el: HTMLElement): string {
  return iconName(el) || attributeName(el) || pathName(el);
}

const ROLE_KIND: Record<string, string> = {
  link: 'link',
  tab: 'tab',
  checkbox: 'checkbox',
  switch: 'switch',
  radio: 'radio',
  menuitem: 'menu item',
  option: 'option',
  textbox: 'text field',
  searchbox: 'search',
  combobox: 'search',
};
const TAG_KIND: Record<string, string> = {
  A: 'link',
  SELECT: 'select',
  TEXTAREA: 'text field',
  SUMMARY: 'details',
  IMG: 'image',
  VIDEO: 'video',
};

function inputKind(el: HTMLElement): string {
  const type = (el.getAttribute('type') || 'text').toLowerCase();
  if (TOGGLE_INPUTS.has(type) || type === 'file' || type === 'range' || type === 'color') return type;
  return type === 'search' ? 'search' : 'text field';
}

export function kindName(el: HTMLElement): string {
  const role = el.getAttribute('role') || '';
  if (ROLE_KIND[role]) return ROLE_KIND[role];
  if (el.tagName === 'INPUT') return inputKind(el);
  if (el.isContentEditable) return 'text field';
  return TAG_KIND[el.tagName] || 'button';
}

function isField(el: HTMLElement): boolean {
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return !BUTTON_INPUTS.has((el.getAttribute('type') || '').toLowerCase());
  const role = el.getAttribute('role');
  return el.isContentEditable || role === 'textbox' || role === 'searchbox' || role === 'combobox';
}

function fieldName(el: HTMLElement): TargetName {
  const visible = labelText(el) || labelledBy(el) || clean(el.getAttribute('placeholder'));
  if (wordy(visible)) return { text: visible, shown: true };
  const hidden = hiddenName(el) || attributeName(el);
  return { text: wordy(hidden) ? hidden : kindName(el), shown: false };
}

// A label that stands in for a hidden control (a restyled checkbox) is called what the control is called.
function standInName(label: HTMLLabelElement): TargetName {
  const visible = readableText(label);
  if (wordy(visible)) return { text: visible, shown: true };
  const control = label.control as HTMLElement | null;
  const hidden = control ? hiddenName(control) || attributeName(control) : '';
  return { text: wordy(hidden) ? hidden : kindName(control || label), shown: false };
}

export function nameOf(el: HTMLElement): TargetName {
  if (el.tagName === 'LABEL') return standInName(el as HTMLLabelElement);
  if (isField(el)) return fieldName(el);
  const visible = el.tagName === 'INPUT' ? clean((el as HTMLInputElement).value) : readableText(el);
  if (wordy(visible)) return { text: visible, shown: true };
  const referenced = labelledBy(el);
  if (wordy(referenced)) return { text: referenced, shown: true };
  const hidden = hiddenName(el);
  if (wordy(hidden)) return { text: hidden, shown: false };
  return { text: inferredName(el) || kindName(el), shown: false };
}
