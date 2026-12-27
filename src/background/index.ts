import { getAPI } from '../shared/browser-api';
import { DEFAULT_SETTINGS } from '../shared/constants';

const api = getAPI();

const actionApi = api.action || api.browserAction;
actionApi?.onClicked?.addListener(() => {
  api.runtime.openOptionsPage();
});

api.runtime.onInstalled.addListener(async (details: any) => {
  try {
    const result = await api.storage.sync.get('settings');
    if (!result.settings) {
      await api.storage.sync.set({ settings: DEFAULT_SETTINGS });
    }
  } catch {
    try {
      const result = await api.storage.local.get('settings');
      if (!result.settings) {
        await api.storage.local.set({ settings: DEFAULT_SETTINGS });
      }
    } catch {
      // Storage unavailable
    }
  }

  if (details.reason === 'install') {
    try {
      await api.storage.local.set({ showWelcome: true });
    } catch {}
  }
});

// Title, url and icon are what the "tabs" permission is for. They are read here, by name, so a store reviewer sees the use
// next to the query, and so a page's content script gets nothing else about the user's tabs.
function describeTab({ id, title, url, favIconUrl, active, pinned, audible }: any) {
  return { id, title, url, favIconUrl, active, pinned, audible };
}

// A frame inside a page cannot reach the page's own content script directly.
function passToPage(message: any, sender: any, sendResponse: any): boolean {
  if (!sender?.tab) return false;
  api.tabs.sendMessage(sender.tab.id, message, { frameId: 0 }).then(sendResponse, () => sendResponse(null));
  return true;
}

api.runtime.onMessage.addListener((message: any, sender: any, sendResponse: any) => {
  if (message.type === 'get-tabs') {
    api.tabs
      .query({ currentWindow: true })
      .then((tabs: any[]) => {
        sendResponse({ tabs: (tabs || []).map(describeTab) });
      })
      .catch(() => {
        sendResponse({ tabs: [] });
      });
    return true;
  }

  if (message.type === 'switch-tab' && message.tabId) {
    api.tabs.update(message.tabId, { active: true }).catch(() => {});
    return false;
  }

  if (message.type === 'frame-key') return passToPage(message, sender, sendResponse);

  if (message.type === 'open-tab' && typeof message.url === 'string' && /^https?:/i.test(message.url)) {
    const opener = sender?.tab;
    api.tabs
      .create({ url: message.url, active: message.active !== false, index: opener ? opener.index + 1 : undefined })
      .catch(() => {});
    return false;
  }

  if (message.type === 'move-tab-new-window' && message.tabId) {
    api.windows.create({ tabId: message.tabId }).catch(() => {});
    return false;
  }

  if (message.type === 'close-tab' && message.tabId) {
    api.tabs
      .remove(message.tabId)
      .then(() => {
        sendResponse({ success: true });
      })
      .catch(() => {
        sendResponse({ success: false });
      });
    return true;
  }

  return false;
});
