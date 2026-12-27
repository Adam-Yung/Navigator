import { getAPI } from '../shared/browser-api';
import { anyDigit, buildComboString, isAltGraph } from '../shared/keys';
import { isSiteDisabled } from '../shared/site-rules';
import { getSettings, onSettingsChanged } from '../shared/storage';
import type { Settings } from '../shared/types';
import type { FrameKey, FrameReply } from './frame-relay';
import {
  belongsToField,
  deepActiveElement,
  isEditableActive,
  isLayerKey,
  isTextEntry,
  isTypingCharacter,
  yieldsToTyping,
} from './typing';

// Runs in every frame inside a page. The page never sees keys pressed while a frame has the keyboard (Gmail's side panels),
// so Navigator's own shortcuts, and nothing else that is typed, are passed on to it.

let settings: Settings | null = null;
let enabled = false;
// 'passed': a shortcut was used with the key still down, so the page has the keyboard and sees the key let go itself, unless
// that happens here first.
let layerKey: 'up' | 'held' | 'passed' = 'up';
const taken = new Set<string>();

function send(key: FrameKey): void {
  try {
    getAPI()
      .runtime.sendMessage({ type: 'frame-key', key })
      .then(
        (reply: FrameReply | null) => {
          enabled = !!reply?.enabled;
        },
        () => {},
      );
  } catch {
    enabled = false; // the extension was updated or removed under this page
  }
}

function relay(e: KeyboardEvent, layerOnly = false): void {
  const { key, code, altKey, ctrlKey, metaKey, shiftKey, repeat } = e;
  const init = { key, code, altKey, ctrlKey, metaKey, shiftKey, repeat };
  send({ type: e.type as 'keydown' | 'keyup', layerOnly, init });
}

function releaseLayer(): void {
  if (!settings || layerKey === 'up') return;
  layerKey = 'up';
  const key = settings.layer === 'Ctrl' ? 'Control' : 'Alt';
  send({ type: 'keyup', init: { key, code: `${key}Left` } });
}

// The same rules as in the page: key-handler.ts for the on/off shortcut, alt-hold-helper.ts for the digits.
function isShortcut(e: KeyboardEvent, { keybindings, quickPick }: Settings): boolean {
  const combo = buildComboString(e);
  if (combo === keybindings.toggleExtension) return !isTypingCharacter(e);
  if (!enabled || (belongsToField(e) && isEditableActive())) return false;
  const digits = anyDigit(combo);
  // Pinning is about the focused element, which the page cannot see in here.
  if (digits === keybindings.quickPickPin) return false;
  if (digits === keybindings.quickPick) {
    const typing = isAltGraph(e) || yieldsToTyping(e, isTextEntry(deepActiveElement() as HTMLElement));
    return quickPick && !typing;
  }
  return Object.values(keybindings).includes(combo);
}

export function onFrameKeydown(e: KeyboardEvent): void {
  if (!settings || isSiteDisabled(settings.disabledSites)) return;
  if (isLayerKey(e, settings.layer)) {
    if (!enabled || e.repeat) return;
    layerKey = 'held';
    relay(e, true);
  } else if (isShortcut(e, settings)) {
    e.preventDefault();
    e.stopPropagation();
    taken.add(e.code);
    if (layerKey === 'held') layerKey = 'passed';
    relay(e);
  } else releaseLayer();
}

export function onFrameKeyup(e: KeyboardEvent): void {
  if (settings && isLayerKey(e, settings.layer)) releaseLayer();
  else if (taken.delete(e.code)) relay(e);
}

// Settings are read when the keyboard first enters the frame: most frames (ads, trackers) never get it.
async function onFocus(): Promise<void> {
  send({ type: 'focus' });
  if (settings) return;
  settings = await getSettings();
  onSettingsChanged((changed) => {
    settings = changed;
  });
}

function onBlur(): void {
  taken.clear();
  if (layerKey === 'held') releaseLayer();
  layerKey = 'up';
}

export async function initFrameKeys(): Promise<void> {
  // Pages cannot press Navigator's keys by sending events of their own.
  const trusted = (handler: (e: KeyboardEvent) => void) => (e: KeyboardEvent) => {
    if (e.isTrusted) handler(e);
  };
  document.addEventListener('keydown', trusted(onFrameKeydown), true);
  document.addEventListener('keyup', trusted(onFrameKeyup), true);
  window.addEventListener('focus', onFocus);
  window.addEventListener('blur', onBlur);
  if (document.hasFocus()) await onFocus();
}

if (window !== window.top) initFrameKeys();
