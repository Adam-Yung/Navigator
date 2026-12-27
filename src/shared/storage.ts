import { getAPI } from './browser-api';
import { DEFAULT_SETTINGS, LAYER_KEYBINDINGS } from './constants';
import type { Keybindings, Layer, Settings } from './types';

const otherLayer = (layer: Layer): Layer => (layer === 'Alt' ? 'Ctrl' : 'Alt');

function mergeBindings(layer: Layer, saved: unknown): Keybindings {
  return { ...LAYER_KEYBINDINGS[layer], ...(saved && typeof saved === 'object' ? saved : {}) };
}

/** Puts the other layer's shortcuts in use and sets the current ones aside. */
export function switchLayer(settings: Settings, layer: Layer): Settings {
  if (settings.layer === layer) return settings;
  return { ...settings, layer, keybindings: settings.otherKeybindings, otherKeybindings: settings.keybindings };
}

// Keybindings are merged per key so combos added in newer versions survive an upgrade from saved settings
// that predate them. `autoScroll` and `colorfulHints` are retired settings; dropped so they are not re-exported.
export function mergeSettings(saved: unknown): Settings {
  const {
    autoScroll: _scroll,
    colorfulHints: _hints,
    ...rest
  } = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  const layer: Layer = rest.layer === 'Ctrl' ? 'Ctrl' : 'Alt';
  return {
    ...DEFAULT_SETTINGS,
    ...rest,
    layer,
    keybindings: mergeBindings(layer, rest.keybindings),
    otherKeybindings: mergeBindings(otherLayer(layer), rest.otherKeybindings),
  } as Settings;
}

export async function getSettings(): Promise<Settings> {
  const api = getAPI();
  if (!api?.storage) return mergeSettings(null);

  try {
    const result = await api.storage.sync.get('settings');
    if (result.settings) {
      return mergeSettings(result.settings);
    }
  } catch {
    try {
      const result = await api.storage.local.get('settings');
      if (result.settings) {
        return mergeSettings(result.settings);
      }
    } catch {
      // Fall through to defaults
    }
  }
  return mergeSettings(null);
}

export async function saveSettings(partial: Partial<Settings>): Promise<void> {
  const api = getAPI();
  if (!api?.storage) return;

  const current = await getSettings();
  const updated = mergeSettings({ ...current, ...partial });

  try {
    await api.storage.sync.set({ settings: updated });
  } catch {
    try {
      await api.storage.local.set({ settings: updated });
    } catch {
      // Both storage areas unavailable
    }
  }
}

export function onSettingsChanged(callback: (settings: Settings) => void): () => void {
  const api = getAPI();
  if (!api?.storage) return () => {};

  const listener = (changes: any) => {
    if (changes.settings?.newValue) {
      callback(mergeSettings(changes.settings.newValue));
    }
  };
  api.storage.onChanged.addListener(listener);
  return () => api.storage.onChanged.removeListener(listener);
}
