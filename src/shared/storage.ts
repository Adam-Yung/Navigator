import { getAPI } from './browser-api';
import { DEFAULT_KEYBINDINGS, DEFAULT_SETTINGS } from './constants';
import type { Settings } from './types';

// Keybindings are merged per key so combos added in newer versions survive an upgrade from saved settings
// that predate them. `autoScroll` and `colorfulHints` are retired settings; dropped so they are not re-exported.
export function mergeSettings(saved: unknown): Settings {
  const {
    autoScroll: _scroll,
    colorfulHints: _hints,
    ...rest
  } = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  const savedBindings = rest.keybindings && typeof rest.keybindings === 'object' ? rest.keybindings : {};
  return {
    ...DEFAULT_SETTINGS,
    ...rest,
    keybindings: { ...DEFAULT_KEYBINDINGS, ...savedBindings },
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
