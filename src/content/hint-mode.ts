import { AURA_COLOR } from '../shared/constants';
import { buildComboString, logicalLetter } from '../shared/keys';
import type { IndexedElement, Settings } from '../shared/types';
import { escapeHtml } from '../shared/utils';
import { cancelAltHoldTimer } from './alt-hold-helper';
import { hide as hideAura, transitionTo } from './aura-ring';
import { detectActiveModal, scanVisibleElements } from './element-scan';
import { pushFocus } from './focus-history';
import { revealElement } from './hover-manager';
import { announce } from './indicator';
import { registerKeyHandler } from './key-handler';
import { releaseMode, requestMode } from './mode-manager';
import { viewportSize } from './viewport';

function getHintChars(): string[] {
  return (settings?.hintChars || 'asdfghjklqwertyuiopzxcvbnm').split('');
}

type PickerPhase = 'inactive' | 'zone-select' | 'zone-zoomed';
let phase: PickerPhase = 'inactive';
let activeZone = -1;

const ZONE_KEYS = ['a', 's', 'd', 'f', 'g', 'h'];
const ZONE_COLS = 3;
const ZONE_ROWS = 2;

let host: HTMLElement | null = null;
let shadow: ShadowRoot | null = null;
let modalEl: HTMLElement | null = null;
let labelsContainer: HTMLElement | null = null;
let tooltipEl: HTMLElement | null = null;
let tooltipTimer: ReturnType<typeof setTimeout> | null = null;
let typedFilter = '';
let allHints: HintEntry[] = [];
let filteredHints: HintEntry[] = [];
let settings: Settings | null = null;
let unregisterKey: (() => void) | null = null;
let lastPickedElement: HTMLElement | null = null;
let lastAction: { selector: string; newTab: boolean } | null = null;

let multiSelected: Set<HintEntry> = new Set();
let badgeEl: HTMLElement | null = null;
let dimOverlay: HTMLElement | null = null;
let zoneMarkersContainer: HTMLElement | null = null;
let miniMapEl: HTMLElement | null = null;
let spotlightEl: HTMLElement | null = null;

let ringSupressed = false;

interface HintEntry {
  label: string;
  element: IndexedElement;
  labelEl: HTMLElement;
  index: number;
}

export function initHintMode(): void {
  const existing = document.getElementById('navigator-hints-host');
  if (existing) existing.remove();

  host = document.createElement('div');
  host.id = 'navigator-hints-host';
  host.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;z-index:2147483645;pointer-events:none;';
  shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = getHintStyles();
  shadow.appendChild(style);

  dimOverlay = document.createElement('div');
  dimOverlay.className = 'dim-overlay hidden';
  shadow.appendChild(dimOverlay);

  spotlightEl = document.createElement('div');
  spotlightEl.className = 'zone-spotlight hidden';
  shadow.appendChild(spotlightEl);

  zoneMarkersContainer = document.createElement('div');
  zoneMarkersContainer.className = 'zone-markers-container hidden';
  shadow.appendChild(zoneMarkersContainer);

  labelsContainer = document.createElement('div');
  labelsContainer.className = 'labels-container';
  shadow.appendChild(labelsContainer);

  miniMapEl = document.createElement('div');
  miniMapEl.className = 'mini-map hidden';
  for (let i = 0; i < 6; i++) {
    const cell = document.createElement('div');
    cell.className = 'mm-cell';
    cell.dataset.zone = String(i);
    miniMapEl.appendChild(cell);
  }
  shadow.appendChild(miniMapEl);

  modalEl = document.createElement('div');
  modalEl.className = 'hint-modal hidden';
  modalEl.setAttribute('role', 'dialog');
  modalEl.setAttribute('aria-label', 'Element picker');
  modalEl.innerHTML = `
    <div class="hint-input" aria-live="polite"><span class="hint-typed"></span></div>
    <div class="hint-count"></div>
    <div class="hint-preview"></div>
    <div class="hint-help">Type to filter \u2022 Enter to select \u2022 Shift+Enter new tab \u2022 Esc to cancel</div>
  `;
  shadow.appendChild(modalEl);

  tooltipEl = document.createElement('div');
  tooltipEl.className = 'hint-tooltip hidden';
  shadow.appendChild(tooltipEl);

  badgeEl = document.createElement('div');
  badgeEl.className = 'multi-badge hidden';
  shadow.appendChild(badgeEl);

  document.documentElement.appendChild(host);
}

export function initPickerKeybinding(initialSettings: Settings): void {
  settings = initialSettings;
  unregisterKey = registerKeyHandler(handlePickerKeydown, { mode: 'picker' });
}

export function updatePickerSettings(newSettings: Settings): void {
  settings = newSettings;
}

export function activateHintMode(
  _elements: IndexedElement[],
  _selectCb: (element: IndexedElement) => void,
  _cancelCb: () => void,
): void {
  startZoneSelection();
}

export function deactivateHintMode(): void {
  exitPicker();
}

export function isHintModeActive(): boolean {
  return phase !== 'inactive';
}

export function getFilteredElements(): IndexedElement[] {
  return filteredHints.map((h) => h.element);
}

export function getLastPickedElement(): HTMLElement | null {
  return lastPickedElement;
}

export function destroyHintMode(): void {
  exitPicker();
  if (host) {
    host.remove();
    host = null;
    shadow = null;
    labelsContainer = null;
    modalEl = null;
    badgeEl = null;
    dimOverlay = null;
    zoneMarkersContainer = null;
    miniMapEl = null;
    spotlightEl = null;
  }
  if (unregisterKey) unregisterKey();
}

// === Key Handler ===

export type NavDirection = 'left' | 'right' | 'up' | 'down';

const NAV_BY_LETTER: Record<string, NavDirection> = { h: 'left', l: 'right', k: 'up', j: 'down' };
const NAV_BY_ARROW: Record<string, NavDirection> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

// logicalLetter falls back to e.code: on macOS Option+H yields a special character in e.key.
export function getNavDirection(e: Pick<KeyboardEvent, 'key' | 'code'>, usePhysicalKeys = false): NavDirection | null {
  const letter = logicalLetter(e, usePhysicalKeys);
  return (letter && NAV_BY_LETTER[letter]) || NAV_BY_ARROW[e.code] || null;
}

export function zoneIndexForKey(
  e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey'>,
  usePhysicalKeys = false,
): number {
  if (e.ctrlKey || e.metaKey) return -1;
  const letter = logicalLetter(e, usePhysicalKeys);
  return letter ? ZONE_KEYS.indexOf(letter) : -1;
}

function handlePickerKeydown(e: KeyboardEvent): boolean {
  if (!settings) return false;
  if (phase === 'inactive') return handleInactiveKey(e, settings);
  if (phase === 'zone-select') return handleZoneSelectKey(e);
  return handleZoomedKey(e);
}

function handleInactiveKey(e: KeyboardEvent, current: Settings): boolean {
  if (buildComboString(e) !== current.keybindings.picker) return false;
  startZoneSelection();
  return true;
}

function handleZoneSelectKey(e: KeyboardEvent): boolean {
  if (e.key === 'Escape') {
    exitPicker();
    return true;
  }
  if (e.key === 'Enter') {
    zoomToAllElements();
    return true;
  }
  const zoneIdx = zoneIndexForKey(e, !!settings?.usePhysicalKeys);
  if (zoneIdx !== -1) spotlightZone(zoneIdx);
  return true;
}

function zoomToAllElements(): void {
  phase = 'zone-zoomed';
  activeZone = -1;
  hideZoneMarkers();
  if (dimOverlay) dimOverlay.classList.add('hidden');
  updateMiniMap(-1);
  renderLabelsForScope(null);
  if (modalEl) modalEl.classList.remove('hidden');
  updateModal();
}

function handleZoomedKey(e: KeyboardEvent): boolean {
  if (e.key === 'Escape') {
    if (multiSelected.size > 0) clearMultiSelection();
    else unselectZone();
    return true;
  }

  if (e.altKey && !e.ctrlKey && !e.metaKey) {
    const direction = getNavDirection(e, !!settings?.usePhysicalKeys);
    if (direction) {
      navigateZone(direction);
      return true;
    }
  }

  if (e.key === 'Enter') {
    confirmEnter(e.shiftKey);
  } else if (e.key === 'Backspace') {
    deleteTypedChar();
  } else if (!handleDigitKey(e) && !handleShiftLetter(e)) {
    handleTypedChar(e);
  }
  return true;
}

function deleteTypedChar(): void {
  if (typedFilter.length === 0) return;
  typedFilter = typedFilter.slice(0, -1);
  applyFilter();
}

function confirmEnter(newTab: boolean): void {
  if (multiSelected.size > 0) {
    const targets = [...multiSelected];
    exitPickerWithSelection(targets[targets.length - 1].element);
    executeBatchAction(targets.map((h) => h.element));
    return;
  }
  if (filteredHints.length === 0) return;
  const target = filteredHints[0];
  exitPickerWithSelection(target.element);
  activateTarget(target.element, newTab);
}

function handleDigitKey(e: KeyboardEvent): boolean {
  if (e.altKey || e.ctrlKey || e.metaKey || !/^[0-9]$/.test(e.key)) return false;
  const num = e.key === '0' ? 10 : Number.parseInt(e.key, 10);
  const target = filteredHints[num - 1];
  if (!target) return true;
  if (e.shiftKey) {
    toggleMultiSelect(target);
  } else {
    exitPickerWithSelection(target.element);
    activateTarget(target.element, false);
  }
  return true;
}

function handleShiftLetter(e: KeyboardEvent): boolean {
  if (!e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || !/^[a-zA-Z]$/.test(e.key)) return false;
  const matchingHint = filteredHints.find((h) => h.label === typedFilter + e.key.toLowerCase());
  if (!matchingHint) return false;
  toggleMultiSelect(matchingHint);
  return true;
}

function handleTypedChar(e: KeyboardEvent): void {
  if (e.key.length !== 1 || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
  typedFilter += e.key.toLowerCase();
  applyFilter();

  if (filteredHints.length === 1) {
    const target = filteredHints[0];
    exitPickerWithSelection(target.element);
    activateTarget(target.element, false);
    return;
  }
  if (filteredHints.length === 0) {
    flashNoMatch();
    typedFilter = '';
    filteredHints = [...allHints];
    updateVisuals();
    updateModal();
    updateRingPosition();
  }
}

// === Zone Selection ===

function startZoneSelection(): void {
  if (!labelsContainer || !modalEl) return;
  const active = document.activeElement as HTMLElement | null;
  if (active && active !== document.body && active !== document.documentElement) {
    active.blur();
  }
  cancelAltHoldTimer();
  requestMode('picker', exitPicker);
  watchScroll();
  ringSupressed = true;
  announce('Element picker: press A, S, D, F, G, or H to select a zone, or Enter for all');

  const scope = getPickerScope();
  if (scope) {
    activateDirectLabeling(scope);
    return;
  }

  phase = 'zone-select';
  activeZone = -1;

  if (dimOverlay) dimOverlay.classList.remove('hidden');
  showZoneMarkers();
  showMiniMap();
  updateMiniMap(-1);
  updateMiniMapDensity();
}

function activateDirectLabeling(scope: HTMLElement | null): void {
  phase = 'zone-zoomed';
  activeZone = -1;
  ringSupressed = true;
  if (dimOverlay) dimOverlay.classList.remove('hidden');
  showMiniMap();
  renderLabelsForScope(scope);
  if (modalEl) modalEl.classList.remove('hidden');
  updateModal();
}

// === Zone Markers ===

function showZoneMarkers(): void {
  if (!zoneMarkersContainer) return;
  zoneMarkersContainer.innerHTML = '';
  zoneMarkersContainer.classList.remove('hidden');

  const { vw, vh } = viewportSize();
  const zoneW = vw / ZONE_COLS;
  const zoneH = vh / ZONE_ROWS;

  // Draw zone boundary grid lines
  const gridSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  gridSvg.setAttribute('class', 'zone-grid');
  gridSvg.setAttribute('width', String(vw));
  gridSvg.setAttribute('height', String(vh));
  gridSvg.style.cssText = 'position:fixed;inset:0;pointer-events:none;';

  // Vertical lines (2 inner)
  for (let c = 1; c < ZONE_COLS; c++) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', String(c * zoneW));
    line.setAttribute('y1', '0');
    line.setAttribute('x2', String(c * zoneW));
    line.setAttribute('y2', String(vh));
    line.setAttribute('class', 'zone-grid-line');
    gridSvg.appendChild(line);
  }
  // Horizontal line (1 inner)
  for (let r = 1; r < ZONE_ROWS; r++) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', '0');
    line.setAttribute('y1', String(r * zoneH));
    line.setAttribute('x2', String(vw));
    line.setAttribute('y2', String(r * zoneH));
    line.setAttribute('class', 'zone-grid-line');
    gridSvg.appendChild(line);
  }
  zoneMarkersContainer.appendChild(gridSvg);

  // Draw zone keycap markers
  for (let i = 0; i < 6; i++) {
    const col = i % ZONE_COLS;
    const row = Math.floor(i / ZONE_COLS);
    const marker = document.createElement('div');
    marker.className = 'zone-marker';
    marker.textContent = ZONE_KEYS[i].toUpperCase();
    marker.style.left = `${col * zoneW + zoneW / 2 - 24}px`;
    marker.style.top = `${row * zoneH + zoneH / 2 - 24}px`;
    zoneMarkersContainer.appendChild(marker);
  }
}

function hideZoneMarkers(): void {
  if (zoneMarkersContainer) {
    zoneMarkersContainer.classList.add('hidden');
    zoneMarkersContainer.innerHTML = '';
  }
}

// === Mini-map ===

function showMiniMap(): void {
  if (miniMapEl) miniMapEl.classList.remove('hidden');
}

function hideMiniMap(): void {
  if (miniMapEl) miniMapEl.classList.add('hidden');
}

function updateMiniMap(zoneIdx: number): void {
  if (!miniMapEl) return;
  const cells = miniMapEl.querySelectorAll('.mm-cell');
  cells.forEach((cell, i) => {
    if (i === zoneIdx) {
      cell.classList.add('active');
    } else {
      cell.classList.remove('active');
    }
  });
}

function updateMiniMapDensity(): void {
  if (!miniMapEl) return;
  const { vw, vh } = viewportSize();
  const zoneW = vw / ZONE_COLS;
  const zoneH = vh / ZONE_ROWS;

  const all = scanVisibleElements();
  const cells = miniMapEl.querySelectorAll('.mm-cell');

  cells.forEach((cell, i) => {
    const col = i % ZONE_COLS;
    const row = Math.floor(i / ZONE_COLS);
    const zoneLeft = col * zoneW;
    const zoneTop = row * zoneH;
    const zoneRight = zoneLeft + zoneW;
    const zoneBottom = zoneTop + zoneH;

    const count = all.filter((indexed) => {
      const rect = indexed.el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      return cx >= zoneLeft && cx < zoneRight && cy >= zoneTop && cy < zoneBottom;
    }).length;

    const density = Math.min(count / 20, 1);
    (cell as HTMLElement).style.opacity = String(0.3 + density * 0.7);
  });
}

// === Zone Spotlight ===

function showSpotlight(zoneIdx: number): void {
  if (!spotlightEl) return;
  const { vw, vh } = viewportSize();
  const zoneW = vw / ZONE_COLS;
  const zoneH = vh / ZONE_ROWS;
  const col = zoneIdx % ZONE_COLS;
  const row = Math.floor(zoneIdx / ZONE_COLS);

  const l = col * zoneW;
  const t = row * zoneH;
  const r = l + zoneW;
  const b = t + zoneH;

  spotlightEl.innerHTML = '';

  const wrapper = document.createElement('div');
  wrapper.className = 'spot-blur-wrap';
  const overlay = document.createElement('div');
  overlay.className = 'spot-overlay';
  overlay.style.clipPath = `polygon(
    evenodd,
    0 0, ${vw}px 0, ${vw}px ${vh}px, 0 ${vh}px, 0 0,
    ${l}px ${t}px, ${l}px ${b}px, ${r}px ${b}px, ${r}px ${t}px, ${l}px ${t}px
  )`;
  wrapper.appendChild(overlay);
  spotlightEl.appendChild(wrapper);
  spotlightEl.classList.remove('hidden');
}

function hideSpotlight(): void {
  if (spotlightEl) {
    spotlightEl.classList.add('hidden');
    spotlightEl.innerHTML = '';
  }
}

// === Zone Spotlight Mechanics ===

function positionModalForZone(zoneIdx: number): void {
  if (!modalEl) return;
  const bottomRow = zoneIdx >= 0 && Math.floor(zoneIdx / ZONE_COLS) === 1;
  modalEl.style.bottom = bottomRow ? 'auto' : '';
  modalEl.style.top = bottomRow ? '24px' : '';
}

function spotlightZone(zoneIdx: number): void {
  activeZone = zoneIdx;
  phase = 'zone-zoomed';
  announce(`Zone ${ZONE_KEYS[zoneIdx].toUpperCase()} selected`);

  hideZoneMarkers();
  if (dimOverlay) dimOverlay.classList.add('hidden');
  showSpotlight(zoneIdx);
  updateMiniMap(zoneIdx);

  renderLabelsForZone(zoneIdx);
  positionModalForZone(zoneIdx);
  if (modalEl) modalEl.classList.remove('hidden');
  updateModal();
}

function unselectZone(): void {
  phase = 'zone-select';
  activeZone = -1;
  positionModalForZone(-1);

  if (labelsContainer) labelsContainer.innerHTML = '';
  allHints = [];
  filteredHints = [];
  typedFilter = '';
  multiSelected = new Set();
  hideSpotlight();
  if (dimOverlay) dimOverlay.classList.remove('hidden');
  if (modalEl) modalEl.classList.add('hidden');
  if (badgeEl) badgeEl.classList.add('hidden');
  updateMiniMap(-1);
  showZoneMarkers();
  hideTooltip();
  updateModal();
}

// Labels are positioned once; a wheel/trackpad scroll would leave them over the wrong elements, so a scroll
// ends the picker instead of re-scanning under the user's fingers.
function onPickerScroll(): void {
  if (phase !== 'inactive') exitPicker();
}

// User-input events, not 'scroll': that fires for every element (carousels, chat auto-scroll, the scroll
// engine's momentum tail, smooth scrollIntoView) and would close the picker on scrolls the user did not make.
function watchScroll(): void {
  window.addEventListener('wheel', onPickerScroll, { passive: true });
  window.addEventListener('touchmove', onPickerScroll, { passive: true });
}

function unwatchScroll(): void {
  window.removeEventListener('wheel', onPickerScroll);
  window.removeEventListener('touchmove', onPickerScroll);
}

let ringLingerTimer: ReturnType<typeof setTimeout> | null = null;

function exitPickerWithSelection(target: IndexedElement): void {
  unwatchScroll();
  phase = 'inactive';
  activeZone = -1;
  ringSupressed = false;
  positionModalForZone(-1);

  if (labelsContainer) labelsContainer.innerHTML = '';
  if (modalEl) modalEl.classList.add('hidden');
  if (badgeEl) badgeEl.classList.add('hidden');
  allHints = [];
  filteredHints = [];
  typedFilter = '';
  multiSelected = new Set();
  hideZoneMarkers();
  hideSpotlight();
  hideMiniMap();
  hideTooltip();
  if (dimOverlay) dimOverlay.classList.add('hidden');

  transitionTo(target);
  if (ringLingerTimer) clearTimeout(ringLingerTimer);
  ringLingerTimer = setTimeout(() => {
    hideAura();
    ringLingerTimer = null;
  }, 500);

  announce('Picker closed');
  releaseMode('picker');
}

function exitPicker(): void {
  unwatchScroll();
  phase = 'inactive';
  activeZone = -1;
  ringSupressed = false;
  positionModalForZone(-1);

  if (labelsContainer) labelsContainer.innerHTML = '';
  if (modalEl) modalEl.classList.add('hidden');
  if (badgeEl) badgeEl.classList.add('hidden');
  allHints = [];
  filteredHints = [];
  typedFilter = '';
  multiSelected = new Set();
  hideZoneMarkers();
  hideSpotlight();
  hideMiniMap();
  hideAura();
  hideTooltip();
  if (dimOverlay) dimOverlay.classList.add('hidden');
  announce('Picker closed');
  releaseMode('picker');
}

// === Zone Navigation ===

function navigateZone(direction: NavDirection): void {
  if (activeZone < 0) return;
  const col = activeZone % ZONE_COLS;
  const row = Math.floor(activeZone / ZONE_COLS);

  let newCol = col;
  let newRow = row;
  if (direction === 'left') newCol = Math.max(0, col - 1);
  if (direction === 'right') newCol = Math.min(ZONE_COLS - 1, col + 1);
  if (direction === 'up') newRow = Math.max(0, row - 1);
  if (direction === 'down') newRow = Math.min(ZONE_ROWS - 1, row + 1);

  const newZone = newRow * ZONE_COLS + newCol;
  if (newZone === activeZone) return;

  if (labelsContainer) labelsContainer.innerHTML = '';
  allHints = [];
  filteredHints = [];
  typedFilter = '';
  multiSelected = new Set();

  spotlightZone(newZone);
}

// === Label Rendering ===

function renderLabelsForZone(zoneIdx: number): void {
  if (!labelsContainer || !modalEl) return;

  const { vw, vh } = viewportSize();
  const zoneW = vw / ZONE_COLS;
  const zoneH = vh / ZONE_ROWS;
  const col = zoneIdx % ZONE_COLS;
  const row = Math.floor(zoneIdx / ZONE_COLS);

  const zoneLeft = col * zoneW;
  const zoneTop = row * zoneH;
  const zoneRight = zoneLeft + zoneW;
  const zoneBottom = zoneTop + zoneH;

  const all = scanVisibleElements();
  const zoneElements = all.filter((indexed) => {
    const rect = indexed.el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return cx >= zoneLeft && cx < zoneRight && cy >= zoneTop && cy < zoneBottom;
  });

  renderLabelsForElements(zoneElements);
}

function renderLabelsForElements(elements: IndexedElement[]): void {
  renderLabelsForScope(null, elements);
}

function resolveScopeElements(scope: HTMLElement | null, preFiltered?: IndexedElement[]): IndexedElement[] {
  if (preFiltered) return preFiltered;
  const elements = scanViewportElements(scope);
  if (elements.length === 0 && scope !== null) return scanVisibleElements('document');
  return elements;
}

const LABEL_WIDTH = 28;
const LABEL_HEIGHT = 20;

// Label sits above the element, drops inside it when there is no room above, and is clamped to the viewport.
function labelPosition(rect: DOMRect, vpW: number, vpH: number): { left: number; top: number } {
  let left = rect.left;
  let top = rect.top - LABEL_HEIGHT - 2;

  if (top < 0) {
    top = rect.top + 2;
    left = rect.left + 2;
  }

  if (left < 0) left = rect.left + 2;
  if (left > vpW - LABEL_WIDTH) left = vpW - LABEL_WIDTH;
  if (top > vpH - LABEL_HEIGHT) top = vpH - LABEL_HEIGHT;
  return { left, top };
}

function createHintEntry(entry: IndexedElement, label: string, index: number): HintEntry | null {
  const labelEl = document.createElement('span');
  labelEl.className = 'hint-label';

  const textNode = document.createElement('span');
  textNode.className = 'hint-text';
  textNode.textContent = label;
  labelEl.appendChild(textNode);

  const rect = entry.el.getBoundingClientRect();
  const { vw: vpW, vh: vpH } = viewportSize();
  if (rect.right < 10 || rect.left > vpW - 10 || rect.bottom < 10 || rect.top > vpH - 10) return null;

  const { left, top } = labelPosition(rect, vpW, vpH);
  labelEl.style.left = `${left}px`;
  labelEl.style.top = `${top}px`;

  const semanticClass = getSemanticClass(entry.el);
  if (semanticClass) labelEl.classList.add(semanticClass);

  return { label, element: entry, labelEl, index };
}

const MAX_VISIBLE_LABELS = 50;

function applyHintColors(): number[] {
  const colorIndices = settings?.colorfulHints ? assignHintColors(allHints) : [];
  if (settings?.colorfulHints && colorIndices.length > 0) {
    for (let i = 0; i < allHints.length; i++) {
      allHints[i].labelEl.style.borderColor = HINT_COLORS[colorIndices[i]].border;
    }
  }
  return colorIndices;
}

function animateLabelsIn(): void {
  const vcx = viewportSize().vw / 2;
  const vcy = viewportSize().vh / 2;
  const maxDist = Math.sqrt(vcx * vcx + vcy * vcy);
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  for (const hint of allHints) {
    const rect = hint.element.el.getBoundingClientRect();
    const dx = rect.left + rect.width / 2 - vcx;
    const dy = rect.top + rect.height / 2 - vcy;
    const dist = Math.sqrt(dx * dx + dy * dy);

    const opacity = dist < 300 ? 1 : dist < 600 ? 0.7 : 0.4;
    hint.labelEl.style.setProperty('--hint-opacity', String(opacity));

    if (prefersReducedMotion) {
      hint.labelEl.style.opacity = String(opacity);
      continue;
    }
    const delay = (dist / maxDist) * 120;
    hint.labelEl.animate(
      [
        { opacity: '0', transform: 'scale(0.8)' },
        { opacity: String(opacity), transform: 'scale(1)' },
      ],
      { duration: 150, delay, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)', fill: 'forwards' },
    );
    hint.labelEl.style.opacity = '0';
  }
}

function renderLabelsForScope(scope: HTMLElement | null, preFiltered?: IndexedElement[]): void {
  if (!labelsContainer || !modalEl) return;

  const elements = resolveScopeElements(scope, preFiltered);
  if (elements.length === 0) return;

  typedFilter = '';
  multiSelected = new Set();

  const labels = generateHintLabels(elements.length, getHintChars());
  allHints = [];
  labelsContainer.innerHTML = '';

  for (let i = 0; i < elements.length; i++) {
    const hint = createHintEntry(elements[i], labels[i], i);
    if (!hint) continue;
    labelsContainer.appendChild(hint.labelEl);
    allHints.push(hint);
  }

  for (let i = MAX_VISIBLE_LABELS; i < allHints.length; i++) {
    allHints[i].labelEl.classList.add('capped');
  }

  resolveOverlaps(allHints);
  highlightTargetElements(allHints, applyHintColors());

  filteredHints = [...allHints];
  animateLabelsIn();
  updateRingPosition();
  updateMultiBadge();
}

function scanViewportElements(scope: HTMLElement | null): IndexedElement[] {
  if (!scope || scope === document.body) {
    return scanVisibleElements();
  }
  return scanVisibleElements(scope);
}

function getPickerScope(): HTMLElement | null {
  const dialog = document.querySelector('dialog[open]') as HTMLElement | null;
  if (dialog && isMeaningfulScope(dialog)) return dialog;

  const ariaModal = document.querySelector('[aria-modal="true"]:not([hidden])') as HTMLElement | null;
  if (ariaModal && isMeaningfulScope(ariaModal)) return ariaModal;

  const popover = document.querySelector('[popover]:popover-open') as HTMLElement | null;
  if (popover && isMeaningfulScope(popover)) return popover;

  const centerstage = detectCenterstage();
  if (centerstage && isMeaningfulScope(centerstage)) return centerstage;

  return null;
}

function isMeaningfulScope(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width < 100 || rect.height < 100) return false;
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  if (parseFloat(style.opacity) < 0.1) return false;
  const { vw, vh } = viewportSize();
  const vpArea = vw * vh;
  const area = rect.width * rect.height;
  if (area < vpArea * 0.05) return false;
  return true;
}

function detectCenterstage(): HTMLElement | null {
  return detectActiveModal();
}

// === Target Activation ===

function buildSelector(el: HTMLElement): string {
  if (el.id) return `#${el.id}`;
  const tag = el.tagName.toLowerCase();
  const classes = el.className ? `.${el.className.trim().split(/\s+/).join('.')}` : '';
  return tag + classes;
}

function openInNewTab(el: HTMLElement): void {
  if (el.tagName === 'A') {
    const href = (el as HTMLAnchorElement).href;
    if (href) {
      window.open(href, '_blank');
      return;
    }
  }
  el.dispatchEvent(new MouseEvent('click', { ctrlKey: true, metaKey: true, bubbles: true, cancelable: true }));
}

function activateInPlace(el: HTMLElement): void {
  if (el.tagName === 'SELECT') {
    el.focus();
    (el as any).showPicker?.();
    return;
  }
  el.focus();
  if (isEditableElement(el)) return;

  const rect = el.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const eventInit = { bubbles: true, cancelable: true, clientX: cx, clientY: cy, view: window };
  el.dispatchEvent(new PointerEvent('pointerdown', eventInit));
  el.dispatchEvent(new MouseEvent('mousedown', eventInit));
  if (!el.isConnected) return;
  el.dispatchEvent(new PointerEvent('pointerup', eventInit));
  el.dispatchEvent(new MouseEvent('mouseup', eventInit));
  el.click();
}

function activateTarget(indexed: IndexedElement, newTab: boolean): void {
  lastPickedElement = indexed.el;
  lastAction = { selector: buildSelector(indexed.el), newTab };
  pushFocus(indexed.el);
  revealElement(indexed.el);

  if (newTab) openInNewTab(indexed.el);
  else activateInPlace(indexed.el);
}

export function repeatLastAction(): void {
  if (!lastAction) return;
  const el = document.querySelector<HTMLElement>(lastAction.selector);
  if (el) {
    const rect = el.getBoundingClientRect();
    const indexed: IndexedElement = { el, cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2, rect };
    activateTarget(indexed, lastAction.newTab);
  }
}

// === Multi-select ===

function toggleMultiSelect(hint: HintEntry): void {
  if (multiSelected.has(hint)) {
    multiSelected.delete(hint);
    hint.labelEl.classList.remove('multi-selected');
  } else {
    multiSelected.add(hint);
    hint.labelEl.classList.add('multi-selected');
  }
  updateMultiBadge();
}

function clearMultiSelection(): void {
  for (const hint of multiSelected) {
    hint.labelEl.classList.remove('multi-selected');
  }
  multiSelected = new Set();
  updateMultiBadge();
}

function updateMultiBadge(): void {
  if (!badgeEl) return;
  if (multiSelected.size > 0) {
    badgeEl.textContent = `${multiSelected.size} selected`;
    badgeEl.classList.remove('hidden');
  } else {
    badgeEl.classList.add('hidden');
  }
}

function executeBatchAction(elements: IndexedElement[]): void {
  const allLinks = elements.every((e) => e.el.tagName === 'A' && (e.el as HTMLAnchorElement).href);

  for (const indexed of elements) {
    if (!allLinks) {
      indexed.el.click();
      continue;
    }
    const href = (indexed.el as HTMLAnchorElement).href;
    if (href) window.open(href, '_blank');
  }

  if (elements.length > 0) {
    const last = elements[elements.length - 1];
    lastPickedElement = last.el;
    pushFocus(last.el);
    revealElement(last.el);
  }
}

// === Quick-pick ===

// Activates an element chosen outside the picker (quick-pick) with the picker's own click/focus semantics,
// so Alt+. repeats it and focus history records it.
export function activateElement(el: HTMLElement): void {
  const rect = el.getBoundingClientRect();
  activateTarget({ el, cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2, rect }, false);
}

// === Utility Functions ===

function isEditableElement(el: HTMLElement): boolean {
  const tag = el.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type.toLowerCase();
    return !['hidden', 'button', 'submit', 'reset', 'checkbox', 'radio'].includes(type);
  }
  if (el.isContentEditable) return true;
  const role = el.getAttribute('role');
  return role === 'textbox' || role === 'searchbox';
}

function applyFilter(): void {
  filteredHints = allHints.filter((h) => h.label.startsWith(typedFilter));
  updateVisuals();
  updateModal();
  updateRingPosition();
}

function updateVisuals(): void {
  for (const hint of allHints) {
    const textEl = hint.labelEl.querySelector('.hint-text');
    if (!textEl) continue;

    if (hint.label.startsWith(typedFilter)) {
      hint.labelEl.classList.remove('dimmed');
      hint.labelEl.classList.add('filter-visible');
      if (typedFilter.length > 0) {
        const matched = hint.label.slice(0, typedFilter.length);
        const rest = hint.label.slice(typedFilter.length);
        textEl.innerHTML = `<span class="matched">${matched}</span>${rest}`;
      } else {
        textEl.textContent = hint.label;
      }
    } else {
      hint.labelEl.classList.add('dimmed');
      hint.labelEl.classList.remove('filter-visible');
      textEl.textContent = hint.label;
    }
  }
}

function updateModal(): void {
  if (!modalEl) return;
  const typedSpan = modalEl.querySelector('.hint-typed');
  if (typedSpan) {
    typedSpan.textContent = typedFilter || '';
  }
  const countEl = modalEl.querySelector('.hint-count');
  if (countEl) {
    if (allHints.length > 30) {
      countEl.textContent = `${filteredHints.length} of ${allHints.length} • type to reveal more`;
    } else {
      countEl.textContent = '';
    }
  }
  const previewEl = modalEl.querySelector('.hint-preview');
  if (previewEl) {
    if (typedFilter.length > 0 && filteredHints.length > 0) {
      const previews = filteredHints.slice(0, 3).map((h) => {
        const name = getElementName(h.element.el);
        return `<span class="preview-item"><span class="preview-key">${h.label}</span> ${escapeHtml(name)}</span>`;
      });
      previewEl.innerHTML = previews.join('<span class="preview-sep">\u00b7</span>');
    } else {
      previewEl.innerHTML = '';
    }
  }
}

function updateRingPosition(): void {
  hideTooltip();
  if (filteredHints.length > 0) {
    const first = filteredHints[0];
    if (!ringSupressed) {
      transitionTo(first.element);
    }
    revealElement(first.element.el);
    if (filteredHints.length === 1) {
      showTooltipForElement(first.element.el);
    }
  }
}

function flashNoMatch(): void {
  if (!modalEl) return;
  modalEl.classList.add('flash-error');
  const inputEl = modalEl.querySelector('.hint-input');
  const origContent = inputEl?.innerHTML ?? '';
  if (inputEl) {
    inputEl.innerHTML = '<span style="color:#ff6b6b;font-size:13px;">No match</span>';
  }
  setTimeout(() => {
    if (modalEl) modalEl.classList.remove('flash-error');
    if (inputEl) inputEl.innerHTML = origContent;
  }, 300);
}

// Prefix-free: no label is the start of another, so typing a full label always selects exactly one hint.
// Hardest-to-type chars (end of the alphabet) are expanded into longer labels first, keeping the easy
// home-row chars as the short labels given to the first (most important) elements.
export function generateHintLabels(count: number, chars: string[]): string[] {
  const alphabet = [...new Set(chars)];
  if (count <= 0) return [];
  if (count <= alphabet.length) return alphabet.slice(0, count);
  if (alphabet.length < 2) return Array.from({ length: count }, (_, i) => String(i + 1));

  let short = [...alphabet];
  let long: string[] = [];
  while (short.length + long.length < count) {
    const parent = short.pop() as string;
    for (const c of alphabet) long.push(parent + c);
    if (short.length === 0) {
      short = long;
      long = [];
    }
  }
  return [...short, ...long].slice(0, count);
}

const HINT_COLORS = [
  { bg: 'rgba(15, 15, 30, 0.92)', border: 'rgba(100, 80, 255, 0.7)' },
  { bg: 'rgba(15, 15, 30, 0.92)', border: 'rgba(56, 189, 248, 0.7)' },
  { bg: 'rgba(15, 15, 30, 0.92)', border: 'rgba(251, 146, 60, 0.7)' },
  { bg: 'rgba(15, 15, 30, 0.92)', border: 'rgba(74, 222, 128, 0.7)' },
  { bg: 'rgba(15, 15, 30, 0.92)', border: 'rgba(251, 191, 36, 0.7)' },
  { bg: 'rgba(15, 15, 30, 0.92)', border: 'rgba(244, 114, 182, 0.7)' },
];

function neighborColors(hints: HintEntry[], i: number, colors: number[]): Set<number> {
  const PROXIMITY = 60;
  const used = new Set<number>();
  const x = Number.parseFloat(hints[i].labelEl.style.left);
  const y = Number.parseFloat(hints[i].labelEl.style.top);

  for (let j = 0; j < i; j++) {
    const ox = Number.parseFloat(hints[j].labelEl.style.left);
    const oy = Number.parseFloat(hints[j].labelEl.style.top);
    if (Math.hypot(x - ox, y - oy) < PROXIMITY) used.add(colors[j]);
  }
  return used;
}

function assignHintColors(hints: HintEntry[]): number[] {
  const colors: number[] = new Array(hints.length).fill(-1);

  for (let i = 0; i < hints.length; i++) {
    const used = neighborColors(hints, i, colors);
    const free = HINT_COLORS.findIndex((_, c) => !used.has(c));
    colors[i] = free === -1 ? i % HINT_COLORS.length : free;
  }
  return colors;
}

function highlightTargetElements(hints: HintEntry[], colorIndices: number[]): void {
  if (!labelsContainer) return;
  const { vw: vpW, vh: vpH } = viewportSize();

  for (let i = 0; i < hints.length; i++) {
    const hint = hints[i];
    const rect = hint.element.el.getBoundingClientRect();

    if (rect.right < 0 || rect.left > vpW || rect.bottom < 0 || rect.top > vpH) continue;

    const colorIdx = colorIndices.length > 0 ? colorIndices[i] : 0;
    const borderColor = settings?.colorfulHints ? HINT_COLORS[colorIdx].border : 'rgba(100, 80, 255, 0.3)';

    const left = Math.max(0, rect.left - 2);
    const top = Math.max(0, rect.top - 2);
    const width = Math.min(rect.width + 4, vpW - left);
    const height = Math.min(rect.height + 4, vpH - top);

    const outline = document.createElement('div');
    outline.className = 'hint-target-outline';
    outline.style.cssText = `left:${left}px;top:${top}px;width:${width}px;height:${height}px;border-color:${borderColor};`;
    labelsContainer.appendChild(outline);
  }
}

interface LabelBox {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

function avoidPlacedLabels(top: number, left: number, placed: LabelBox[]): { top: number; left: number } {
  const MAX_DOWN_OFFSET = 40;
  let finalTop = top;
  let finalLeft = left;

  for (const box of placed) {
    const overlapsH = finalLeft < box.right && finalLeft + LABEL_WIDTH > box.left;
    const overlapsV = finalTop < box.bottom && finalTop + LABEL_HEIGHT > box.top;
    if (!overlapsH || !overlapsV) continue;

    const downCandidate = box.bottom + 2;
    if (downCandidate - top > MAX_DOWN_OFFSET) {
      finalLeft = box.right + 4;
      finalTop = top;
    } else {
      finalTop = downCandidate;
    }
  }
  return { top: finalTop, left: finalLeft };
}

function resolveOverlaps(hints: HintEntry[]): void {
  const { vw, vh } = viewportSize();
  const placed: LabelBox[] = [];

  for (const hint of hints) {
    const top = Number.parseFloat(hint.labelEl.style.top);
    const left = Number.parseFloat(hint.labelEl.style.left);
    const moved = avoidPlacedLabels(top, left, placed);

    const finalLeft = Math.max(0, Math.min(moved.left, vw - LABEL_WIDTH));
    const finalTop = Math.max(0, Math.min(moved.top, vh - LABEL_HEIGHT));

    if (finalTop !== top) hint.labelEl.style.top = `${finalTop}px`;
    if (finalLeft !== left) hint.labelEl.style.left = `${finalLeft}px`;

    placed.push({ top: finalTop, left: finalLeft, bottom: finalTop + LABEL_HEIGHT, right: finalLeft + LABEL_WIDTH });
  }
}

function showTooltipForElement(el: HTMLElement): void {
  if (tooltipTimer) clearTimeout(tooltipTimer);
  tooltipTimer = setTimeout(() => {
    if (!tooltipEl || phase === 'inactive') return;
    const text = getTooltipText(el);
    if (!text) return;

    const rect = el.getBoundingClientRect();
    tooltipEl.textContent = text;
    tooltipEl.style.top = `${rect.bottom + 8}px`;
    tooltipEl.style.left = `${rect.left + rect.width / 2}px`;
    tooltipEl.classList.remove('hidden');
  }, 300);
}

function hideTooltip(): void {
  if (tooltipTimer) {
    clearTimeout(tooltipTimer);
    tooltipTimer = null;
  }
  if (tooltipEl) tooltipEl.classList.add('hidden');
}

function linkTooltip(el: HTMLElement): string | null {
  if (el.tagName !== 'A') return null;
  const href = (el as HTMLAnchorElement).href;
  if (!href) return null;
  return href.length > 50 ? `${href.slice(0, 47)}...` : href;
}

function getTooltipText(el: HTMLElement): string | null {
  const link = linkTooltip(el);
  if (link) return link;
  const ariaLabel = el.getAttribute('aria-label');
  if (ariaLabel) return ariaLabel;
  if (el.tagName === 'INPUT') return (el as HTMLInputElement).placeholder || null;
  if (el.tagName !== 'BUTTON') return null;
  const text = el.textContent?.trim();
  return text && text.length < 40 ? text : null;
}

function getElementName(el: HTMLElement): string {
  const ariaLabel = el.getAttribute('aria-label');
  if (ariaLabel) return ariaLabel.slice(0, 25);
  const text = el.textContent?.trim();
  if (text && text.length <= 25) return text;
  if (text) return `${text.slice(0, 22)}...`;
  if (el.tagName === 'INPUT') return (el as HTMLInputElement).placeholder || 'input';
  return el.tagName.toLowerCase();
}

function getSemanticClass(el: HTMLElement): string {
  const tag = el.tagName;
  if (tag === 'A') return 'hint-link';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return 'hint-input-field';
  if (el.getAttribute('role') === 'textbox' || el.getAttribute('role') === 'searchbox') return 'hint-input-field';
  const type = (el as HTMLInputElement).type?.toLowerCase?.();
  if (
    type === 'checkbox' ||
    type === 'radio' ||
    el.getAttribute('role') === 'checkbox' ||
    el.getAttribute('role') === 'radio' ||
    el.getAttribute('role') === 'switch'
  )
    return 'hint-toggle';
  return 'hint-button';
}

// === Styles ===

function getHintStyles(): string {
  return `
    .labels-container {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      pointer-events: none;
    }

    .hint-label {
      position: fixed;
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 2px 5px;
      background: rgba(15, 15, 30, 0.92);
      border: 1px solid rgba(100, 80, 255, 0.25);
      color: #e4e4ef;
      font: bold 10px/1 ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, monospace;
      border-radius: 4px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3), 0 0 1px rgba(100, 80, 255, 0.2);
      z-index: 1;
      white-space: nowrap;
      transition: opacity 80ms ease, transform 80ms ease;
      backdrop-filter: blur(14px);
      opacity: var(--hint-opacity, 1);
    }

    .hint-label.dimmed {
      display: none;
    }

    .matched {
      color: #fff;
      text-shadow: 0 0 6px hsla(250, 80%, 65%, 0.6);
    }

    .hint-text {
      color: #fff;
    }

    .hint-modal {
      position: fixed;
      bottom: 48px;
      left: 50%;
      transform: translateX(-50%) scale(1);
      background: rgba(15, 15, 30, 0.94);
      border: 1px solid rgba(100, 80, 255, 0.2);
      border-radius: 12px;
      padding: 12px 24px;
      text-align: center;
      backdrop-filter: blur(20px);
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4), 0 0 1px rgba(100, 80, 255, 0.3);
      transition: opacity 150ms cubic-bezier(0.16, 1, 0.3, 1), transform 150ms cubic-bezier(0.16, 1, 0.3, 1);
      z-index: 5;
    }

    .hint-modal.hidden {
      opacity: 0;
      transform: translateX(-50%) scale(0.95);
      pointer-events: none;
    }

    .hint-modal.flash-error {
      border-color: #ff6b6b;
      box-shadow: 0 0 12px rgba(255, 107, 107, 0.3);
    }

    .hint-input {
      font: 16px ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, monospace;
      color: #e4e4ef;
      min-height: 22px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .hint-typed {
      color: #fff;
      position: relative;
      padding-right: 4px;
    }
    .hint-typed::after {
      content: '';
      position: absolute;
      right: 0;
      top: 0;
      bottom: 0;
      width: 2px;
      background: ${AURA_COLOR};
      animation: blink 1s step-end infinite;
    }

    @keyframes blink {
      0%, 100% { opacity: 1; }
      50% { opacity: 0; }
    }

    .hint-help {
      font: 11px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
      color: #6a6a8a;
      margin-top: 8px;
    }

    .hint-tooltip {
      position: fixed;
      transform: translateX(-50%);
      padding: 4px 10px;
      background: rgba(15, 15, 30, 0.94);
      border: 1px solid rgba(100, 80, 255, 0.15);
      border-radius: 6px;
      backdrop-filter: blur(12px);
      color: #8888a8;
      font: 11px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
      white-space: nowrap;
      max-width: 300px;
      overflow: hidden;
      text-overflow: ellipsis;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
      transition: opacity 100ms ease;
      z-index: 2;
    }

    .hint-tooltip.hidden {
      opacity: 0;
      pointer-events: none;
    }

    .hint-label.multi-selected {
      border-color: ${AURA_COLOR};
      box-shadow: 0 0 8px rgba(100, 80, 255, 0.3);
    }

    .hint-label.multi-selected::after {
      content: '\u2713';
      position: absolute;
      top: -4px;
      right: -4px;
      width: 12px;
      height: 12px;
      background: ${AURA_COLOR};
      border-radius: 50%;
      font-size: 8px;
      line-height: 12px;
      text-align: center;
      color: #fff;
    }

    .multi-badge {
      position: fixed;
      bottom: 100px;
      left: 50%;
      transform: translateX(-50%);
      padding: 4px 12px;
      background: rgba(15, 15, 30, 0.94);
      border: 1px solid ${AURA_COLOR};
      border-radius: 999px;
      font: bold 11px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
      color: ${AURA_COLOR};
      backdrop-filter: blur(12px);
      box-shadow: 0 0 12px rgba(100, 80, 255, 0.2);
      z-index: 6;
      transition: opacity 100ms ease;
    }

    .multi-badge.hidden {
      opacity: 0;
      pointer-events: none;
    }

    .hint-target-outline {
      position: fixed;
      border: 1.5px solid rgba(100, 80, 255, 0.3);
      border-radius: 3px;
      pointer-events: none;
      z-index: 0;
    }

    .hint-label.capped {
      display: none;
    }
    .hint-label.capped.filter-visible {
      display: inline-flex;
    }

    .hint-count {
      font: 10px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
      color: #7a7a9a;
      margin-top: 4px;
    }

    .dim-overlay {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.15);
      pointer-events: none;
      transition: opacity 150ms ease;
      z-index: 0;
    }
    .dim-overlay.hidden {
      opacity: 0;
    }

    .hint-label.hint-link {
      border-color: rgba(96, 165, 250, 0.4);
    }
    .hint-label.hint-input-field {
      border-color: rgba(74, 222, 128, 0.4);
    }
    .hint-label.hint-toggle {
      border-color: rgba(251, 191, 36, 0.4);
    }
    .hint-label.hint-button {
      border-color: rgba(100, 80, 255, 0.35);
    }

    .hint-preview {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      margin-top: 6px;
      font: 11px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
      color: #9999b8;
      min-height: 16px;
      flex-wrap: wrap;
    }
    .preview-item {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 6px;
      background: rgba(100, 80, 255, 0.08);
      border-radius: 4px;
      white-space: nowrap;
      max-width: 140px;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .preview-key {
      font-family: ui-monospace, 'SF Mono', monospace;
      font-weight: 700;
      color: hsl(250, 80%, 65%);
      font-size: 10px;
    }
    .preview-sep {
      color: #5a5a7a;
      margin: 0 2px;
    }

    /* Zone grid lines */
    .zone-grid-line {
      stroke: rgba(120, 100, 255, 0.3);
      stroke-width: 1.5;
      stroke-dasharray: 8 6;
    }

    /* Zone markers */
    .zone-marker {
      position: fixed;
      width: 48px;
      height: 48px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: linear-gradient(180deg, rgba(50, 45, 80, 0.9) 0%, rgba(30, 28, 55, 0.95) 100%);
      border: 2px solid rgba(120, 100, 255, 0.35);
      border-radius: 10px;
      font: 700 20px ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, monospace;
      color: #e4e4ef;
      box-shadow: 0 2px 0 2px rgba(0, 0, 0, 0.4), 0 4px 12px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.07), 0 0 20px rgba(100, 80, 255, 0.1);
      text-shadow: 0 0 8px rgba(100, 80, 255, 0.4);
      z-index: 2;
      animation: zone-marker-in 200ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
      pointer-events: none;
    }

    @keyframes zone-marker-in {
      from { transform: scale(0); opacity: 0; }
      to { transform: scale(1); opacity: 1; }
    }

    .zone-markers-container {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 2;
    }

    .zone-markers-container.hidden {
      display: none;
    }

    /* Mini-map */
    .mini-map {
      position: fixed;
      top: 16px;
      right: 16px;
      width: 72px;
      height: 48px;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      grid-template-rows: repeat(2, 1fr);
      gap: 2px;
      background: rgba(15, 15, 30, 0.9);
      border: 1px solid rgba(100, 80, 255, 0.2);
      border-radius: 6px;
      padding: 3px;
      backdrop-filter: blur(12px);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
      z-index: 4;
      transition: opacity 150ms ease;
    }

    .mini-map.hidden {
      opacity: 0;
      pointer-events: none;
    }

    .mm-cell {
      border-radius: 2px;
      background: rgba(100, 80, 255, 0.1);
      border: 1px solid rgba(100, 80, 255, 0.15);
      transition: background 150ms ease, border-color 150ms ease, box-shadow 150ms ease;
      will-change: opacity;
    }

    .mm-cell.active {
      background: rgba(100, 80, 255, 0.5);
      border-color: hsl(250, 80%, 65%);
      box-shadow: 0 0 6px rgba(100, 80, 255, 0.4);
    }

    /* Zone spotlight */
    .zone-spotlight {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 1;
      transition: opacity 300ms cubic-bezier(0.16, 1, 0.3, 1);
    }

    .zone-spotlight.hidden {
      opacity: 0;
    }

    .spot-blur-wrap {
      position: fixed;
      inset: -20px;
      filter: blur(8px);
    }
    .spot-overlay {
      position: absolute;
      inset: 20px;
      background: rgba(0, 0, 0, 0.5);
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
