import { hide as hideAura } from './aura-ring';
import { deactivateCaretMode } from './caret-mode';
import { deactivateCheatsheet, isCheatsheetActive } from './cheatsheet';
import { cancelYank, isYankModeActive } from './clipboard-ops';
import { deactivateElementSearch } from './element-search';
import { deactivateHintMode } from './hint-mode';
import { cleanup as cleanupHover } from './hover-manager';
import { hideIndicator } from './indicator';
import { deactivateMarks, isMarksActive } from './marks';
import { isIdle } from './mode-manager';
import { deactivateQuickActions, isQuickActionsActive } from './quick-actions';
import { deactivateTabPicker } from './tab-picker';

function isAnyOverlayActive(): boolean {
  return !isIdle() || isCheatsheetActive() || isMarksActive() || isYankModeActive() || isQuickActionsActive();
}

/** Returns true when a Navigator overlay or mode was open and got closed. */
export function escapeAll(): boolean {
  const closedSomething = isAnyOverlayActive();
  deactivateHintMode();
  deactivateTabPicker();
  deactivateElementSearch();
  deactivateCheatsheet();
  deactivateCaretMode();
  deactivateMarks();
  deactivateQuickActions();
  cancelYank();
  cleanupHover();
  hideAura();
  hideIndicator();
  return closedSomething;
}
