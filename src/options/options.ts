import { getAPI } from '../shared/browser-api';
import { DEFAULT_SETTINGS, LENS_PREFIX } from '../shared/constants';
import { buildComboString } from '../shared/keys';
import { getSettings, mergeSettings, saveSettings } from '../shared/storage';
import type { Keybindings, Settings } from '../shared/types';
import { checkCombo, collectPins, pinSlotName, type QuickPickRecord, withPinCleared } from './helpers';

const _api = getAPI();

function setKeycaps(btn: HTMLElement, html: string): void {
  const caps = btn.querySelector('.keycaps');
  if (caps) caps.innerHTML = html;
}

function el(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id}`);
  return found;
}

let settings: Settings = { ...DEFAULT_SETTINGS };
let recordingButton: HTMLButtonElement | null = null;

async function init(): Promise<void> {
  await loadSettings();
  renderKeybindings();
  renderAppearance();
  renderBehavior();
  renderDisabledSites();
  renderPins().catch(() => {});
  setupPreview();
  setupListeners();
}

async function loadSettings(): Promise<void> {
  settings = await getSettings();
}

async function save(): Promise<void> {
  await saveSettings(settings);
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function debouncedSave(): void {
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    save().catch(() => {});
  }, 300);
}

function renderKeybindings(): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>('.keybind-btn');
  for (const btn of buttons) {
    const key = btn.dataset.key as keyof Keybindings;
    if (key && settings.keybindings[key]) {
      setKeycaps(btn, comboToKeycaps(settings.keybindings[key]));
    }
  }
  clearConflictWarning();
}

function renderAppearance(): void {
  const slider = document.getElementById('anim-duration') as HTMLInputElement;
  slider.value = String(settings.animDuration);
  el('anim-duration-val').textContent = `${settings.animDuration}ms`;

  const radios = document.querySelectorAll<HTMLInputElement>('input[name="aura-intensity"]');
  for (const radio of radios) {
    radio.checked = radio.value === settings.auraIntensity;
  }
}

function renderBehavior(): void {
  (document.getElementById('show-alt-helper') as HTMLInputElement).checked = settings.showAltHelper;
  (document.getElementById('quick-pick-enabled') as HTMLInputElement).checked = settings.quickPickEnabled;

  const delaySlider = document.getElementById('alt-helper-delay') as HTMLInputElement;
  delaySlider.value = String(settings.altHelperDelay);
  el('alt-helper-delay-val').textContent = `${settings.altHelperDelay}ms`;

  const baseVel = document.getElementById('scroll-base-velocity') as HTMLInputElement;
  baseVel.value = String(settings.scrollBaseVelocity);
  el('scroll-base-velocity-val').textContent = String(settings.scrollBaseVelocity);

  const maxVel = document.getElementById('scroll-max-velocity') as HTMLInputElement;
  maxVel.value = String(settings.scrollMaxVelocity);
  el('scroll-max-velocity-val').textContent = String(settings.scrollMaxVelocity);

  const decel = document.getElementById('scroll-decel-factor') as HTMLInputElement;
  decel.value = String(settings.scrollDecelFactor);
  el('scroll-decel-factor-val').textContent = String(settings.scrollDecelFactor);

  (document.getElementById('use-physical-keys') as HTMLInputElement).checked = settings.usePhysicalKeys;
  (document.getElementById('lens-auto-activate') as HTMLInputElement).checked = settings.lensAutoActivate;
  (document.getElementById('lens-labels-first') as HTMLInputElement).checked = settings.lensStartMode === 'labels';
  (document.getElementById('hint-chars') as HTMLInputElement).value = settings.hintChars.split('').join(' ');
}

function renderDisabledSites(): void {
  const textarea = document.getElementById('disabled-sites') as HTMLTextAreaElement;
  textarea.value = settings.disabledSites.join('\n');
}

function setupListeners(): void {
  const keybindButtons = document.querySelectorAll<HTMLButtonElement>('.keybind-btn');
  for (const btn of keybindButtons) {
    btn.addEventListener('click', () => startRecording(btn));
  }

  document.getElementById('anim-duration')?.addEventListener('input', (e) => {
    const val = (e.target as HTMLInputElement).value;
    settings.animDuration = parseInt(val, 10);
    el('anim-duration-val').textContent = `${val}ms`;
    updatePreviewDuration();
    debouncedSave();
  });

  const radios = document.querySelectorAll<HTMLInputElement>('input[name="aura-intensity"]');
  for (const radio of radios) {
    radio.addEventListener('change', () => {
      settings.auraIntensity = radio.value as Settings['auraIntensity'];
      save().catch(() => {});
    });
  }

  document.getElementById('show-alt-helper')?.addEventListener('change', (e) => {
    settings.showAltHelper = (e.target as HTMLInputElement).checked;
    save().catch(() => {});
  });

  document.getElementById('quick-pick-enabled')?.addEventListener('change', (e) => {
    settings.quickPickEnabled = (e.target as HTMLInputElement).checked;
    save().catch(() => {});
  });

  document.getElementById('alt-helper-delay')?.addEventListener('input', (e) => {
    const val = (e.target as HTMLInputElement).value;
    settings.altHelperDelay = parseInt(val, 10);
    el('alt-helper-delay-val').textContent = `${val}ms`;
    debouncedSave();
  });

  document.getElementById('scroll-base-velocity')?.addEventListener('input', (e) => {
    const val = (e.target as HTMLInputElement).value;
    settings.scrollBaseVelocity = parseInt(val, 10);
    el('scroll-base-velocity-val').textContent = val;
    debouncedSave();
  });

  document.getElementById('scroll-max-velocity')?.addEventListener('input', (e) => {
    const val = (e.target as HTMLInputElement).value;
    settings.scrollMaxVelocity = parseInt(val, 10);
    el('scroll-max-velocity-val').textContent = val;
    debouncedSave();
  });

  document.getElementById('scroll-decel-factor')?.addEventListener('input', (e) => {
    const val = (e.target as HTMLInputElement).value;
    settings.scrollDecelFactor = parseFloat(val);
    el('scroll-decel-factor-val').textContent = val;
    debouncedSave();
  });

  document.getElementById('use-physical-keys')?.addEventListener('change', (e) => {
    settings.usePhysicalKeys = (e.target as HTMLInputElement).checked;
    save().catch(() => {});
  });

  document.getElementById('lens-auto-activate')?.addEventListener('change', (e) => {
    settings.lensAutoActivate = (e.target as HTMLInputElement).checked;
    save().catch(() => {});
  });

  document.getElementById('lens-labels-first')?.addEventListener('change', (e) => {
    settings.lensStartMode = (e.target as HTMLInputElement).checked ? 'labels' : 'type';
    save().catch(() => {});
  });

  document.getElementById('btn-clear-lens')?.addEventListener('click', () => {
    if (confirm('Forget the Lens memory (learned labels and favourites) for every site?'))
      clearLensMemory().catch(() => {});
  });

  document.getElementById('hint-chars')?.addEventListener('change', (e) => {
    const raw = (e.target as HTMLInputElement).value.replace(/\s+/g, '');
    if (raw.length >= 6 && new Set(raw.split('')).size === raw.length) {
      settings.hintChars = raw;
      (e.target as HTMLInputElement).value = raw.split('').join(' ');
      save().catch(() => {});
    } else {
      alert('Hint characters must be at least 6 unique characters (spaces are ignored)');
      (e.target as HTMLInputElement).value = settings.hintChars.split('').join(' ');
    }
  });
  document.getElementById('disabled-sites')?.addEventListener('change', (e) => {
    const text = (e.target as HTMLTextAreaElement).value;
    settings.disabledSites = text
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    save().catch(() => {});
  });

  el('btn-export').addEventListener('click', () => {
    const json = JSON.stringify(settings, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'navigator-settings.json';
    a.click();
    URL.revokeObjectURL(url);
  });

  el('btn-import').addEventListener('click', () => {
    (document.getElementById('import-file') as HTMLInputElement).click();
  });

  el('import-file').addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = JSON.parse(text);
      if (!imported.keybindings || typeof imported.animDuration !== 'number') {
        alert('Invalid settings file');
        return;
      }
      settings = mergeSettings(imported);
      await save();
      renderKeybindings();
      renderAppearance();
      renderBehavior();
      renderDisabledSites();
    } catch {
      alert('Failed to parse settings file');
    }
    (e.target as HTMLInputElement).value = '';
  });

  document.getElementById('btn-reset')?.addEventListener('click', () => {
    if (confirm('Reset all settings to defaults?')) {
      settings = mergeSettings(null);
      renderKeybindings();
      renderAppearance();
      renderBehavior();
      renderDisabledSites();
      save().catch(() => {});
    }
  });

  document.getElementById('btn-clear-pins')?.addEventListener('click', () => {
    if (confirm('Clear all quick-pick pins on every site?')) clearPins('all').catch(() => {});
  });

  document.addEventListener('keydown', handleRecordingKeydown);
  document.addEventListener('click', (e) => {
    if (recordingButton && !(e.target as HTMLElement).closest('.keybind-btn')) {
      stopRecording();
    }
  });
}

async function clearLensMemory(): Promise<void> {
  const area = getAPI()?.storage?.local;
  if (!area) return;
  const keys = Object.keys(await area.get(null)).filter((k) => k.startsWith(LENS_PREFIX));
  if (keys.length > 0) await area.remove(keys);
}

function startRecording(btn: HTMLButtonElement): void {
  if (recordingButton) {
    recordingButton.classList.remove('recording');
  }
  recordingButton = btn;
  btn.classList.add('recording');
  setKeycaps(btn, '<span class="keycap">...</span>');
  clearConflictWarning();
}

function stopRecording(): void {
  if (recordingButton) {
    recordingButton.classList.remove('recording');
    const key = recordingButton.dataset.key as keyof Keybindings;
    if (key) {
      setKeycaps(recordingButton, comboToKeycaps(settings.keybindings[key]));
    }
    recordingButton = null;
  }
}

function handleRecordingKeydown(e: KeyboardEvent): void {
  if (!recordingButton) return;

  e.preventDefault();
  e.stopPropagation();

  if (e.key === 'Escape') {
    stopRecording();
    return;
  }

  if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;

  const combo = buildComboString(e);
  const key = recordingButton.dataset.key as keyof Keybindings;
  if (!key) return;

  const check = checkCombo(key, combo, settings.keybindings);
  if (!check.ok) {
    refuseCombo(key, combo, check);
    return;
  }
  clearConflictWarning();

  settings.keybindings[key] = combo;
  setKeycaps(recordingButton, comboToKeycaps(combo));
  save().catch(() => {});

  recordingButton.classList.remove('recording');
  recordingButton = null;
}

function refuseCombo(
  key: keyof Keybindings,
  combo: string,
  check: Exclude<ReturnType<typeof checkCombo>, { ok: true }>,
): void {
  const warning = document.getElementById('conflict-warning');
  const text = warning?.querySelector('.conflict-text');
  clearConflictWarning();
  if (warning && text) {
    text.textContent =
      check.reason === 'conflict'
        ? `${combo} is already used by "${formatKeyName(check.other)}"; "${formatKeyName(key)}" keeps its old binding`
        : `Bindings need Alt, Ctrl or Cmd held; "${formatKeyName(key)}" keeps its old binding`;
    warning.hidden = false;
  }
  highlightConflict(key, true);
  if (check.reason === 'conflict') highlightConflict(check.other, true);
  stopRecording();
}

function clearConflictWarning(): void {
  const warning = document.getElementById('conflict-warning');
  if (warning) warning.hidden = true;

  const buttons = document.querySelectorAll<HTMLButtonElement>('.keybind-btn');
  for (const btn of buttons) {
    btn.classList.remove('conflict');
  }
}

function highlightConflict(key: keyof Keybindings, highlight: boolean): void {
  const btn = document.querySelector<HTMLButtonElement>(`.keybind-btn[data-key="${key}"]`);
  if (btn) {
    if (highlight) btn.classList.add('conflict');
    else btn.classList.remove('conflict');
  }
}

function formatKeyName(key: keyof Keybindings): string {
  const names: Record<keyof Keybindings, string> = {
    picker: 'Lens',
    pickerNewTab: 'Lens (new tab)',
    tabPicker: 'Tab Picker',
    search: 'Text Search',
    scrollDown: 'Scroll Down',
    scrollUp: 'Scroll Up',
    scrollLeft: 'Scroll Left',
    scrollRight: 'Scroll Right',
    scrollFastDown: 'Fast Scroll Down',
    scrollFastUp: 'Fast Scroll Up',
    historyBack: 'History Back',
    historyForward: 'History Forward',
    sectionPrev: 'Section Previous',
    sectionNext: 'Section Next',
    focusHistoryBack: 'Focus Back',
    focusHistoryForward: 'Focus Forward',
    urlUp: 'URL Up',
    urlRoot: 'URL Root',
    focusFirstInput: 'Focus First Input',
    yankMode: 'Yank Mode',
    clipboardOpen: 'Open Clipboard URL',
    caretMode: 'Caret/Visual Mode',
    marks: 'Set Mark',
    marksJump: 'Jump to Mark',
    quickActions: 'Quick Actions',
    toggleExtension: 'Toggle Extension',
  };
  return names[key] || key;
}

function keycapLabel(part: string, isMac: boolean): string {
  const modifiers: Record<string, [string, string]> = {
    Ctrl: ['\u2303', 'Ctrl'],
    Alt: ['\u2325', 'Alt'],
    Meta: ['\u2318', 'Win'],
    Shift: ['\u21E7', 'Shift'],
  };
  const mod = modifiers[part];
  if (mod) return isMac ? mod[0] : mod[1];
  const named: Record<string, string> = {
    Escape: 'Esc',
    Enter: '\u21B5',
    Slash: '/',
    BracketLeft: '[',
    BracketRight: ']',
    Quote: "'",
  };
  if (named[part]) return named[part];
  if (part.startsWith('Key')) return part.slice(3);
  if (part.startsWith('Digit')) return part.slice(5);
  return part;
}

function comboToKeycaps(combo: string): string {
  const isMac = /mac/i.test((navigator as any).userAgentData?.platform ?? navigator.platform ?? '');
  return combo
    .split('+')
    .map((part) => `<span class="keycap">${keycapLabel(part, isMac)}</span>`)
    .join('');
}

function setupPreview(): void {
  const area = el('preview-area');
  const ring = el('preview-ring');
  const el1 = el('preview-el-1');
  const el2 = el('preview-el-2');

  let currentTarget = el1;

  function positionRing(): void {
    const areaRect = area.getBoundingClientRect();
    const targetRect = currentTarget.getBoundingClientRect();
    const padding = 8;

    ring.style.top = `${targetRect.top - areaRect.top - padding}px`;
    ring.style.left = `${targetRect.left - areaRect.left - padding}px`;
    ring.style.width = `${targetRect.width + padding * 2}px`;
    ring.style.height = `${targetRect.height + padding * 2}px`;
  }

  positionRing();

  let previewInterval: ReturnType<typeof setInterval> | null = null;
  function startPreview() {
    if (previewInterval) return;
    previewInterval = setInterval(() => {
      currentTarget = currentTarget === el1 ? el2 : el1;
      positionRing();
    }, 2000);
  }
  function stopPreview() {
    if (previewInterval) {
      clearInterval(previewInterval);
      previewInterval = null;
    }
  }
  startPreview();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopPreview();
    else startPreview();
  });
}

function updatePreviewDuration(): void {
  const ring = document.getElementById('preview-ring');
  if (ring) {
    ring.style.transitionDuration = `${settings.animDuration}ms`;
  }
}

async function renderPins(): Promise<void> {
  const list = document.getElementById('pins-list');
  const empty = document.getElementById('pins-empty');
  const area = getAPI()?.storage?.local;
  if (!list || !empty || !area) return;
  list.textContent = '';
  const hosts = collectPins(await area.get(null));
  empty.hidden = hosts.length > 0;
  for (const h of hosts) {
    const group = document.createElement('div');
    group.className = 'pins-host';
    const name = document.createElement('div');
    name.className = 'pins-host-name';
    name.textContent = h.host;
    group.appendChild(name);
    for (const pin of h.pins) {
      group.appendChild(buildPinRow(h.storageKey, pin.index, pin.label));
    }
    list.appendChild(group);
  }
}

function buildPinRow(storageKey: string, index: number, label: string): HTMLElement {
  const row = document.createElement('div');
  row.className = 'pin-row';
  const text = document.createElement('span');
  text.className = 'pin-label';
  text.textContent = `${pinSlotName(index)} \u2014 ${label}`;
  const btn = document.createElement('button');
  btn.className = 'btn pin-remove';
  btn.textContent = 'Remove';
  btn.addEventListener('click', () => clearPins(index, storageKey));
  row.append(text, btn);
  return row;
}

// Re-read before writing so slots the content script updated since render are not clobbered.
async function clearPins(index: number | 'all', onlyKey?: string): Promise<void> {
  const area = getAPI()?.storage?.local;
  if (!area) return;
  const all = await area.get(null);
  const writes: Record<string, QuickPickRecord> = {};
  for (const h of collectPins(all)) {
    if (onlyKey && h.storageKey !== onlyKey) continue;
    writes[h.storageKey] = withPinCleared(all[h.storageKey], index);
  }
  await area.set(writes);
  await renderPins();
}

init();
