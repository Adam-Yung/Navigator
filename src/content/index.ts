import { getAPI } from '../shared/browser-api';
import { buildComboString, comboToFullDisplay } from '../shared/keys';
import { logoSvg } from '../shared/logo';
import { getSettings, onSettingsChanged } from '../shared/storage';
import type { Settings } from '../shared/types';
import { repeatLastAction } from './activate';
import { initAltHoldHelper, updateAltHoldSettings } from './alt-hold-helper';
import { initAuraRing, updateAuraSettings } from './aura-ring';
import { initCaretMode, updateCaretModeSettings } from './caret-mode';
import { initCheatsheet, updateCheatsheetSettings } from './cheatsheet';
import { initClipboardOps, updateClipboardSettings } from './clipboard-ops';
import { initContextualLabel } from './contextual-label';
import { initElementSearch, updateElementSearchSettings } from './element-search';
import { escapeAll } from './escape';
import { initFocusHistory, updateFocusHistorySettings } from './focus-history';
import { receiveFrameMessage } from './frame-relay';
import { initIndicator } from './indicator';
import {
  initKeyHandler,
  onExtensionToggled,
  registerKeyHandler,
  setExtensionEnabled,
  toggleExtension,
  updateKeyHandlerSettings,
} from './key-handler';
import { initLens, updateLensSettings } from './lens';
import { initMarks, updateMarksSettings } from './marks';
import { initQuickActions, updateQuickActionsSettings } from './quick-actions';
import { initScrollEngine, updateScrollSettings } from './scroll-engine';
import { initSectionNav, updateSectionNavSettings } from './section-nav';
import { initTabPicker, updateTabPickerSettings } from './tab-picker';
import { initUrlNav, updateUrlNavSettings } from './url-nav';

let settings: Settings;
function showToggleFeedback(enabled: boolean): void {
  const existing = document.getElementById('navigator-toggle-feedback');
  if (existing) existing.remove();

  const el = document.createElement('div');
  el.id = 'navigator-toggle-feedback';
  el.style.cssText = `
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%) scale(0.9);
    padding: 16px 32px;
    background: rgba(15, 15, 30, 0.95);
    border: 1px solid rgba(100, 80, 255, 0.3);
    border-radius: 12px;
    backdrop-filter: blur(12px);
    font: 600 14px -apple-system, system-ui, sans-serif;
    color: ${enabled ? '#a0f0a0' : '#f0a0a0'};
    z-index: 2147483647;
    pointer-events: none;
    opacity: 0;
    transition: opacity 150ms ease, transform 150ms ease;
  `;
  el.innerHTML = `${logoSvg(20)}<span style="margin-left:10px;vertical-align:middle">Navigator ${enabled ? 'ON' : 'OFF'}</span>`;
  document.body.appendChild(el);

  requestAnimationFrame(() => {
    el.style.opacity = '1';
    el.style.transform = 'translate(-50%, -50%) scale(1)';
  });

  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translate(-50%, -50%) scale(0.95)';
    setTimeout(() => el.remove(), 200);
  }, 700);
}

async function init(): Promise<void> {
  if ((window as any).__navigatorInjected) return;
  (window as any).__navigatorInjected = true;

  // Clean up stale hosts from previous injection
  for (const id of [
    'navigator-aura-host',
    'navigator-lens-host',
    'navigator-search-host',
    'navigator-alt-helper-host',
    'navigator-cheatsheet-host',
    'navigator-caret-host',
    'navigator-quickactions-host',
    'navigator-welcome',
  ]) {
    document.getElementById(id)?.remove();
  }

  settings = await getSettings();

  if (isSiteDisabled(settings.disabledSites)) {
    setExtensionEnabled(false);
  }

  initKeyHandler(settings);
  initAuraRing();
  updateAuraSettings(settings);
  initIndicator();
  initLens(settings);
  initScrollEngine(settings);
  initFocusHistory(settings);
  initClipboardOps(settings);
  initTabPicker(settings);
  initAltHoldHelper(settings);
  initCheatsheet(settings);
  initUrlNav(settings);
  initSectionNav(settings);
  initContextualLabel();
  initElementSearch(settings);
  initCaretMode(settings);
  initMarks(settings);
  initQuickActions(settings);

  onSettingsChanged((newSettings) => {
    settings = newSettings;
    updateKeyHandlerSettings(newSettings);
    updateAuraSettings(newSettings);
    updateLensSettings(newSettings);
    updateScrollSettings(newSettings);
    updateFocusHistorySettings(newSettings);
    updateClipboardSettings(newSettings);
    updateTabPickerSettings(newSettings);
    updateAltHoldSettings(newSettings);
    updateCheatsheetSettings(newSettings);
    updateUrlNavSettings(newSettings);
    updateSectionNavSettings(newSettings);
    updateElementSearchSettings(newSettings);
    updateCaretModeSettings(newSettings);
    updateMarksSettings(newSettings);
    updateQuickActionsSettings(newSettings);
  });

  registerKeyHandler((e) => {
    if (e.key === 'Escape' && !e.altKey && !e.ctrlKey && !e.metaKey) {
      // Only swallow Escape when we closed something; otherwise sites need it for their modals.
      return escapeAll();
    }
    if (buildComboString(e) === settings.keybindings.repeatLast) {
      repeatLastAction();
      return true;
    }
    return false;
  });

  onExtensionToggled((enabled) => {
    if (!enabled) escapeAll();
    showToggleFeedback(enabled);
  });
  listenForBackgroundMessages();

  setTimeout(showWelcomeTooltip, 1000);
}

function isSiteDisabled(patterns: string[]): boolean {
  const url = window.location.href;
  for (const pattern of patterns) {
    if (matchUrlPattern(pattern, url)) return true;
  }
  return false;
}

function matchUrlPattern(pattern: string, url: string): boolean {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`).test(url);
}

function listenForBackgroundMessages(): void {
  const api = getAPI();
  if (!api?.runtime?.onMessage) return;

  api.runtime.onMessage.addListener((message: any, _sender: any, sendResponse: any) => {
    if (message.type === 'ping') {
      sendResponse({ alive: true });
      return true;
    }
    if (message.type === 'toggle-extension') toggleExtension();
    if (message.type === 'frame-key') sendResponse(receiveFrameMessage(message.key));
  });
}

async function showWelcomeTooltip(): Promise<void> {
  const api = getAPI();
  if (!api?.storage?.local) return;

  try {
    const result = await api.storage.local.get('showWelcome');
    if (!result.showWelcome) return;
    // Cleared on first show so it does not reappear on every page load.
    await api.storage.local.set({ showWelcome: false });
  } catch {
    return;
  }

  const tip = document.createElement('div');
  tip.id = 'navigator-welcome';
  tip.style.cssText = `
    position: fixed;
    bottom: 24px;
    right: 24px;
    max-width: 320px;
    padding: 16px 20px;
    background: rgba(15, 15, 30, 0.95);
    border: 1px solid rgba(100, 80, 255, 0.3);
    border-radius: 12px;
    backdrop-filter: blur(20px);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4), 0 0 12px rgba(100, 80, 255, 0.1);
    font: 13px/1.5 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
    color: #e4e4ef;
    z-index: 2147483647;
    animation: navigator-welcome-in 300ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    opacity: 0;
    transform: translateY(8px);
  `;
  tip.innerHTML = `
    <div style="font-weight:600;margin-bottom:8px;color:#fff;">${logoSvg(20)}<span style="margin-left:8px;vertical-align:middle">Navigator is ready</span></div>
    <div style="color:#9999b8;margin-bottom:12px;">
      Hold <kbd style="padding:2px 6px;background:rgba(100,80,255,0.2);border-radius:4px;font-family:ui-monospace,monospace;font-size:11px;">${settings.layer}</kbd> to see shortcuts, or press
      <kbd style="padding:2px 6px;background:rgba(100,80,255,0.2);border-radius:4px;font-family:ui-monospace,monospace;font-size:11px;">${comboToFullDisplay(settings.keybindings.picker)}</kbd> to pick elements.
    </div>
    <div style="color:#9999b8;font-size:11px;">Press <kbd style="padding:2px 6px;background:rgba(100,80,255,0.2);border-radius:4px;font-family:ui-monospace,monospace;font-size:11px;">${comboToFullDisplay(settings.keybindings.help)}</kbd> anytime for all shortcuts</div>
    <button id="navigator-welcome-dismiss" style="
      margin-top:12px;
      padding:6px 14px;
      background:rgba(100,80,255,0.2);
      border:1px solid rgba(100,80,255,0.3);
      border-radius:6px;
      color:#e4e4ef;
      font:12px -apple-system,system-ui,sans-serif;
      cursor:pointer;
    ">Got it</button>
  `;

  const styleEl = document.createElement('style');
  styleEl.textContent = `
    @keyframes navigator-welcome-in {
      to { opacity: 1; transform: translateY(0); }
    }
  `;
  document.head.appendChild(styleEl);
  document.body.appendChild(tip);

  const dismiss = () => {
    tip.style.opacity = '0';
    tip.style.transform = 'translateY(8px)';
    tip.style.transition = 'opacity 200ms, transform 200ms';
    setTimeout(() => {
      tip.remove();
      styleEl.remove();
    }, 200);
  };

  tip.querySelector('#navigator-welcome-dismiss')?.addEventListener('click', dismiss);
  setTimeout(dismiss, 15000);
}

init().catch(() => {});
