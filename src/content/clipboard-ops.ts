import { buildComboString, logicalLetter } from '../shared/keys';
import type { Settings } from '../shared/types';
import { getTrackedElement } from './aura-ring';
import { showToast } from './indicator';
import { registerKeyHandler } from './key-handler';
import { releaseMode, requestMode } from './mode-manager';
import { deepActiveElement } from './typing';

const MAX_RING = 20;
const copyRing: string[] = [];
let yankMode = false;
let settings: Settings | null = null;
let unregisterKey: (() => void) | null = null;

export function initClipboardOps(initialSettings: Settings): void {
  settings = initialSettings;
  unregisterKey = registerKeyHandler(handleKey, { mode: 'yank' });
}

export function updateClipboardSettings(newSettings: Settings): void {
  settings = newSettings;
}

/** Link under focus, else under the aura ring; resolved at yank time so it is never stale. */
export function focusedLinkHref(): string | null {
  const active = deepActiveElement();
  const candidates = [active && active !== document.body ? active : null, getTrackedElement()];
  for (const el of candidates) {
    const link = el?.closest<HTMLAnchorElement>('a[href]');
    if (link?.href) return link.href;
  }
  return null;
}

export function cancelYank(): void {
  yankMode = false;
  releaseMode('yank');
}

export function destroyClipboardOps(): void {
  if (unregisterKey) unregisterKey();
  cancelYank();
}

export function isYankModeActive(): boolean {
  return yankMode;
}

const MODIFIER_CODES = /^(Alt|Shift|Control|Meta)(Left|Right)$/;

// logicalLetter falls back to the code: Option on macOS rewrites e.key, and the user may still be holding it.
function handleYankSecondKey(e: KeyboardEvent, current: Settings): boolean {
  if (MODIFIER_CODES.test(e.code)) return false;
  cancelYank();
  const letter = logicalLetter(e, current.usePhysicalKeys);
  if (letter === 'y') {
    copyToClipboard(window.location.href, 'URL copied');
    return true;
  }
  if (letter === 't') {
    copyToClipboard(document.title, 'Title copied');
    return true;
  }
  if (letter !== 'f') return false;
  const href = focusedLinkHref();
  if (href) copyToClipboard(href, 'Link copied');
  else showToast('No link to copy', 1500, 'error');
  return true;
}

function handleKey(e: KeyboardEvent): boolean {
  if (!settings) return false;
  const combo = buildComboString(e);

  if (yankMode) return handleYankSecondKey(e, settings);

  if (combo === settings.keybindings.yankMode) {
    const href = focusedLinkHref();
    if (href) {
      copyToClipboard(href, 'Link copied');
      return true;
    }
    yankMode = true;
    requestMode('yank', cancelYank);
    showToast('Yank: y=URL  t=title  f=link');
    return true;
  }

  // Open clipboard
  if (combo === settings.keybindings.clipboardOpen) {
    openFromClipboard();
    return true;
  }

  return false;
}

async function copyToClipboard(text: string, message: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    copyRing.push(text);
    if (copyRing.length > MAX_RING) copyRing.shift();
    showToast(message, 1500, 'success');
  } catch {
    showToast('Copy failed', 1500, 'error');
  }
}

async function openFromClipboard(): Promise<void> {
  try {
    const text = await navigator.clipboard.readText();
    if (text && isUrl(text)) {
      window.location.href = text;
    } else if (copyRing.length > 0) {
      const lastUrl = [...copyRing].reverse().find(isUrl);
      if (lastUrl) window.location.href = lastUrl;
      else showToast('No URL in clipboard', 1500, 'error');
    } else {
      showToast('No URL in clipboard', 1500, 'error');
    }
  } catch {
    showToast('Cannot read clipboard', 1500, 'error');
  }
}

function isUrl(text: string): boolean {
  return /^https?:\/\/.+/.test(text.trim());
}
