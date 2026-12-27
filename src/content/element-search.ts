import { buildComboString } from '../shared/keys';
import type { IndexedElement, Settings } from '../shared/types';
import { transitionTo } from './aura-ring';
import { jumpCaretToElement } from './caret-mode';
import { queryDeepAll, scanVisibleElements } from './element-scan';
import { pushFocus } from './focus-history';
import { revealElement } from './hover-manager';
import { registerKeyHandler } from './key-handler';
import { releaseMode, requestMode } from './mode-manager';
import { UI } from './ui-tokens';
import { viewportSize } from './viewport';

let host: HTMLElement | null = null;
let shadow: ShadowRoot | null = null;
let panel: HTMLElement | null = null;
let inputEl: HTMLElement | null = null;
let active = false;
let settings: Settings | null = null;
let unregisterKey: (() => void) | null = null;
let query = '';
let matches: IndexedElement[] = [];
let selectedIndex = 0;
let clearHighlights: (() => void)[] = [];
let activeCleanup: (() => void) | null = null;
let lastQuery = '';
let selectCallback: ((el: HTMLElement) => void) | null = null;
let useRegex = false;

export function initElementSearch(initialSettings: Settings): void {
  settings = initialSettings;
  createDOM();
  unregisterKey = registerKeyHandler(handleKey, { mode: 'search' });
}

export function updateElementSearchSettings(newSettings: Settings): void {
  settings = newSettings;
}

export function deactivateElementSearch(): void {
  if (!active) return;
  active = false;
  selectCallback = null;
  releaseMode('search');
  removeAllHighlights();
  teardownHighlightApi();
  if (query.length > 0) lastQuery = query;
  query = '';
  matches = [];
  selectedIndex = 0;
  if (panel) {
    const countEl = panel.querySelector('.search-count');
    if (countEl) countEl.textContent = '';
    if (inputEl) inputEl.textContent = '';
    const scopeEl = panel.querySelector('.search-scope');
    if (scopeEl) scopeEl.textContent = '';
    panel.classList.add('hidden');
  }
}

export function activateSearchWithCallback(cb: (el: HTMLElement) => void): void {
  selectCallback = cb;
  activate();
}

export function isElementSearchActive(): boolean {
  return active;
}

export function destroyElementSearch(): void {
  deactivateElementSearch();
  if (host) {
    host.remove();
    host = null;
    shadow = null;
    panel = null;
  }
  if (unregisterKey) unregisterKey();
}

function createDOM(): void {
  const existing = document.getElementById('navigator-search-host');
  if (existing) existing.remove();

  host = document.createElement('div');
  host.id = 'navigator-search-host';
  host.style.cssText = `position:fixed;top:0;left:0;width:0;height:0;z-index:${UI.zIndex.panel};pointer-events:none;`;
  shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = getStyles();
  shadow.appendChild(style);

  panel = document.createElement('div');
  panel.className = 'search-panel hidden';
  panel.innerHTML = `
    <div class="search-icon">/</div>
    <span class="search-scope"></span>
    <span class="search-input"></span>
    <span class="search-cursor">|</span>
    <span class="search-count"></span>
    <span class="search-hint">Tab/arrows navigate \u00b7 @link: @btn: @input: filter</span>
  `;
  shadow.appendChild(panel);

  inputEl = panel.querySelector('.search-input') as HTMLElement;
  document.documentElement.appendChild(host);
}

function handleKey(e: KeyboardEvent): boolean {
  if (!settings) return false;
  if (active) return handleActiveKey(e);
  if (buildComboString(e) !== settings.keybindings.search) return false;
  activate();
  return true;
}

function confirmSelection(): void {
  if (matches.length === 0) return;
  const target = matches[selectedIndex];
  const cb = selectCallback;
  deactivateElementSearch();
  if (cb) {
    cb(target.el);
    return;
  }
  pushFocus(target.el);
  activateSearchTarget(target.el);
}

function stepSelection(delta: 1 | -1): void {
  if (matches.length === 0) return;
  selectedIndex = (selectedIndex + delta + matches.length) % matches.length;
  highlightCurrent();
}

function handleActiveKey(e: KeyboardEvent): boolean {
  if (e.key === 'Escape') {
    deactivateElementSearch();
    return true;
  }
  if (e.key === 'Enter') {
    confirmSelection();
    return true;
  }
  if (settings && handleSearchShortcut(e, settings)) return true;
  handleNavOrTyping(e);
  return true;
}

function handleNavOrTyping(e: KeyboardEvent): void {
  if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey)) {
    stepSelection(1);
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)) {
    stepSelection(-1);
  } else if (e.key === 'Backspace') {
    if (query.length > 0) {
      query = query.slice(0, -1);
      search();
    }
  } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
    query += e.key;
    search();
  }
}

function handleSearchShortcut(e: KeyboardEvent, s: Settings): boolean {
  const combo = buildComboString(e);
  if (combo === s.keybindings.caretMode && matches.length > 0) {
    const target = matches[selectedIndex].el;
    deactivateElementSearch();
    jumpCaretToElement(target);
    return true;
  }
  if (combo === s.keybindings.searchRegex) {
    useRegex = !useRegex;
    updateRegexIndicator();
    search();
    return true;
  }
  return false;
}

function activate(): void {
  requestMode('search', deactivateElementSearch);
  active = true;
  query = lastQuery;
  matches = [];
  selectedIndex = 0;
  if (panel) panel.classList.remove('hidden');
  updateInput();
  if (query.length > 0) {
    search();
  }
}

// === Search Logic ===

interface ScopeFilter {
  prefix: string;
  selector: (el: HTMLElement) => boolean;
}

const SCOPE_FILTERS: ScopeFilter[] = [
  { prefix: '@link:', selector: (el) => el.tagName === 'A' || el.getAttribute('role') === 'link' },
  {
    prefix: '@btn:',
    selector: (el) =>
      el.tagName === 'BUTTON' ||
      el.getAttribute('role') === 'button' ||
      (el.tagName === 'INPUT' && ['button', 'submit', 'reset'].includes((el as HTMLInputElement).type)),
  },
  {
    prefix: '@input:',
    selector: (el) =>
      el.tagName === 'INPUT' ||
      el.tagName === 'TEXTAREA' ||
      el.tagName === 'SELECT' ||
      el.isContentEditable ||
      el.getAttribute('role') === 'textbox',
  },
];

function parseScope(raw: string): { scope: ScopeFilter | null; text: string } {
  const lower = raw.toLowerCase();
  for (const sf of SCOPE_FILTERS) {
    if (lower.startsWith(sf.prefix)) {
      return { scope: sf, text: raw.slice(sf.prefix.length) };
    }
  }
  return { scope: null, text: raw };
}

function collectCandidates(scope: ScopeFilter | null): IndexedElement[] {
  const filtered = scanVisibleElements();
  if (scope) return filtered.filter((el) => scope.selector(el.el));

  const textSelector = 'p, h1, h2, h3, h4, h5, h6, li, td, th, label, span';
  const existingSet = new Set(filtered.map((e) => e.el));
  for (const el of queryDeepAll(textSelector, 200)) {
    if (existingSet.has(el) || !el.textContent?.trim()) continue;
    const rect = el.getBoundingClientRect();
    filtered.push({ el, cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2, rect });
  }
  return filtered;
}

// Reads each element's text once: innerText forces layout, and the old sort re-read it on every comparison.
export function matchAndRank(
  candidates: IndexedElement[],
  text: string,
  re: RegExp | null,
  readText: (el: HTMLElement) => string = getVisibleText,
): IndexedElement[] {
  const q = text.toLowerCase();
  const rows: Array<{ entry: IndexedElement; lower: string }> = [];
  for (const entry of candidates) {
    const raw = readText(entry.el);
    if (raw.length === 0) continue;
    const lower = raw.toLowerCase();
    const hit = text.length === 0 || (re ? re.test(raw) : lower.includes(q));
    if (hit) rows.push({ entry, lower });
  }
  if (!re && text.length > 0) {
    rows.sort((a, b) => {
      const startsA = a.lower.startsWith(q);
      const startsB = b.lower.startsWith(q);
      if (startsA !== startsB) return startsA ? -1 : 1;
      return a.lower.length - b.lower.length;
    });
  }
  return rows.map((r) => r.entry);
}

function compileRegex(text: string): RegExp | null {
  try {
    return new RegExp(text, 'i');
  } catch {
    return null;
  }
}

function search(): void {
  updateInput();
  removeAllHighlights();

  if (query.length === 0) {
    matches = [];
    updateCount();
    updateScopeIndicator(null);
    return;
  }

  const { scope, text } = parseScope(query);
  updateScopeIndicator(scope);

  const re = useRegex && text.length > 0 ? compileRegex(text) : null;
  if (useRegex && text.length > 0 && !re) {
    matches = [];
    selectedIndex = 0;
    updateCount();
    return;
  }

  matches = matchAndRank(collectCandidates(scope), text, re);
  selectedIndex = 0;
  updateCount();
  highlightAllMatches();
  highlightCurrent();
}

export function getVisibleText(el: HTMLElement): string {
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
    const val = (el as HTMLInputElement).value?.trim();
    if (val) return val;
    return (el as HTMLInputElement).placeholder || '';
  }
  return el.innerText?.trim() || '';
}

// === Highlighting ===

function highlightAllMatches(): void {
  removeAllHighlights();
  const { text } = parseScope(query);
  if (text.length < 2) return;

  const maxHighlights = 20;
  let highlighted = 0;
  for (let i = 0; i < matches.length; i++) {
    if (i === selectedIndex) continue;
    if (highlighted >= maxHighlights) break;
    const cleanup = highlightMatchInElement(matches[i].el, text, false);
    if (cleanup) {
      clearHighlights.push(cleanup);
      highlighted++;
    }
  }
}

function highlightCurrent(): void {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
  if (matches.length > 0 && matches[selectedIndex]) {
    const target = matches[selectedIndex];
    const rect = target.el.getBoundingClientRect();
    const { vh } = viewportSize();
    if (rect.bottom < 0 || rect.top > vh) {
      target.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    transitionTo(target);
    revealElement(target.el);
    const { text } = parseScope(query);
    activeCleanup = highlightMatchInElement(target.el, text, true);
  }
  updateCount();
}

function removeAllHighlights(): void {
  for (const fn of clearHighlights) {
    fn();
  }
  clearHighlights = [];
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
}

function findMatchRange(el: HTMLElement, q: string): Range | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const lowerQuery = q.toLowerCase();
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const idx = node.textContent?.toLowerCase().indexOf(lowerQuery) ?? -1;
    if (idx === -1) continue;
    const range = document.createRange();
    range.setStart(node, idx);
    range.setEnd(node, idx + q.length);
    return range;
  }
  return null;
}

// The CSS Custom Highlight API paints ranges without touching the DOM. The <mark> fallback splits and
// re-normalizes text nodes that frameworks (React/Vue) hold references to, which can corrupt their updates.
interface HighlightRegistry {
  set(name: string, highlight: unknown): void;
  delete(name: string): boolean;
}
interface HighlightLike {
  add(range: Range): void;
  delete(range: Range): boolean;
}

const HIGHLIGHT_NAME = 'navigator-search';
const HIGHLIGHT_ACTIVE_NAME = 'navigator-search-active';
const HIGHLIGHT_STYLE_ID = 'navigator-search-highlight-style';
const highlightSets = new Map<string, HighlightLike>();

function getHighlightRegistry(): HighlightRegistry | null {
  const g = globalThis as unknown as { CSS?: { highlights?: HighlightRegistry }; Highlight?: unknown };
  if (!g.CSS?.highlights || typeof g.Highlight !== 'function') return null;
  return g.CSS.highlights;
}

// ::highlight() only matches in the document's own stylesheets, so the shadow-root style cannot carry it.
function ensureHighlightStyle(): void {
  if (document.getElementById(HIGHLIGHT_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = HIGHLIGHT_STYLE_ID;
  style.textContent = `
    ::highlight(${HIGHLIGHT_NAME}) { background-color: rgba(100, 80, 255, 0.15); color: inherit; }
    ::highlight(${HIGHLIGHT_ACTIVE_NAME}) { background-color: rgba(100, 80, 255, 0.4); color: inherit; }
  `;
  (document.head ?? document.documentElement).appendChild(style);
}

function getHighlightSet(registry: HighlightRegistry, name: string): HighlightLike {
  let set = highlightSets.get(name);
  if (!set) {
    const Ctor = (globalThis as unknown as { Highlight: new () => HighlightLike }).Highlight;
    set = new Ctor();
    highlightSets.set(name, set);
    registry.set(name, set);
  }
  return set;
}

function teardownHighlightApi(): void {
  document.getElementById(HIGHLIGHT_STYLE_ID)?.remove();
  const registry = getHighlightRegistry();
  for (const name of highlightSets.keys()) registry?.delete(name);
  highlightSets.clear();
}

function paintWithHighlightApi(registry: HighlightRegistry, range: Range, isActive: boolean): () => void {
  ensureHighlightStyle();
  const set = getHighlightSet(registry, isActive ? HIGHLIGHT_ACTIVE_NAME : HIGHLIGHT_NAME);
  set.add(range);
  return () => {
    set.delete(range);
  };
}

function paintWithMark(range: Range, isActive: boolean): (() => void) | null {
  const mark = document.createElement('mark');
  mark.setAttribute('data-navigator-search', isActive ? 'active' : 'dim');
  mark.style.cssText = isActive
    ? 'background: rgba(100, 80, 255, 0.4); color: inherit; border-radius: 2px; padding: 0 1px; outline: 1px solid rgba(100, 80, 255, 0.6);'
    : 'background: rgba(100, 80, 255, 0.15); color: inherit; border-radius: 2px; padding: 0 1px;';
  try {
    range.surroundContents(mark);
  } catch {
    return null;
  }
  return () => {
    const parent = mark.parentNode;
    if (!parent) return;
    parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
    parent.normalize();
  };
}

export function highlightMatchInElement(el: HTMLElement, q: string, isActive: boolean): (() => void) | null {
  if (!q || q.length < 2) return null;
  const range = findMatchRange(el, q);
  if (!range) return null;
  const registry = getHighlightRegistry();
  return registry ? paintWithHighlightApi(registry, range, isActive) : paintWithMark(range, isActive);
}

// === Target Activation ===

function activateSearchTarget(el: HTMLElement): void {
  if (el.tagName === 'A' && (el as HTMLAnchorElement).href) {
    el.click();
  } else if (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button') {
    el.click();
  } else if (
    el.tagName === 'INPUT' &&
    ['checkbox', 'radio', 'button', 'submit', 'reset'].includes((el as HTMLInputElement).type)
  ) {
    el.click();
  } else {
    el.focus();
  }
}

// === UI Updates ===

function updateInput(): void {
  if (!inputEl) return;
  const { scope, text } = parseScope(query);
  if (scope) {
    inputEl.textContent = text;
  } else {
    inputEl.textContent = query;
  }
}

function updateScopeIndicator(scope: ScopeFilter | null): void {
  if (!panel) return;
  const scopeEl = panel.querySelector('.search-scope');
  if (scopeEl) {
    scopeEl.textContent = scope ? scope.prefix : '';
  }
}

function updateRegexIndicator(): void {
  if (!panel) return;
  let indicator = panel.querySelector('.search-regex');
  if (useRegex) {
    if (!indicator) {
      indicator = document.createElement('span');
      indicator.className = 'search-regex';
      const hintEl = panel.querySelector('.search-hint');
      if (hintEl) panel.insertBefore(indicator, hintEl);
      else panel.appendChild(indicator);
    }
    indicator.textContent = '[.*]';
  } else if (indicator) {
    indicator.textContent = '';
  }
}

function updateCount(): void {
  if (!panel) return;
  const countEl = panel.querySelector('.search-count');
  if (countEl) {
    const { text } = parseScope(query);
    countEl.textContent =
      matches.length > 0 ? `${selectedIndex + 1}/${matches.length}` : text.length > 0 ? 'No matches' : '';
  }
}

function getStyles(): string {
  return `
    .search-panel {
      position: fixed;
      bottom: 48px;
      left: 50%;
      transform: translateX(-50%) scale(1);
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 18px;
      background: ${UI.colors.bg};
      border: 1px solid ${UI.colors.border};
      border-radius: ${UI.radius.item};
      backdrop-filter: ${UI.backdrop};
      box-shadow: ${UI.shadow.panel};
      transition: opacity ${UI.anim.entryDuration} ${UI.anim.easeFastOut},
                  transform ${UI.anim.entryDuration} ${UI.anim.easeFastOut};
      pointer-events: auto;
    }
    .search-panel.hidden {
      opacity: 0;
      transform: translateX(-50%) scale(0.95);
      pointer-events: none;
    }
    .search-icon {
      color: ${UI.colors.accent};
      font: bold 16px ${UI.font.mono};
    }
    .search-scope {
      color: ${UI.colors.accent};
      font: 600 13px ${UI.font.mono};
      opacity: 0.9;
    }
    .search-input {
      color: ${UI.colors.text};
      font: 14px ${UI.font.mono};
      position: relative;
      padding-right: 4px;
    }
    .search-input::after {
      content: '';
      position: absolute;
      right: 0;
      top: 0;
      bottom: 0;
      width: 2px;
      background: ${UI.colors.accent};
      animation: blink 1s step-end infinite;
    }
    .search-count {
      color: ${UI.colors.textMuted};
      font: ${UI.font.sizeSm} ${UI.font.base};
      margin-left: 8px;
    }
    .search-regex {
      color: ${UI.colors.accent};
      font: bold ${UI.font.sizeXs} ${UI.font.mono};
      margin-left: 6px;
      opacity: 0.9;
    }
    .search-hint {
      color: ${UI.colors.textDim};
      font: ${UI.font.sizeXs} ${UI.font.base};
      margin-left: 8px;
      opacity: 0.7;
    }
    @keyframes blink {
      0%, 100% { opacity: 1; }
      50% { opacity: 0; }
    }

    @media (prefers-reduced-motion: reduce) {
      * {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 50ms !important;
      }
    }
  `;
}
