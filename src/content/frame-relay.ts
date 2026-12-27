import { handleFrameKey, isExtensionEnabled } from './key-handler';

// The page's end of frame-keys.ts: keys pressed while a frame inside the page has the keyboard.

/** What a frame passes on about one key press. `type: 'focus'` only asks whether Navigator is on here. */
export interface FrameKey {
  type: 'focus' | 'keydown' | 'keyup';
  /** The key being held for the numbers: the user is still in the frame, so it keeps the keyboard. */
  layerOnly?: boolean;
  init?: KeyboardEventInit;
}

export interface FrameReply {
  enabled: boolean;
}

// Lens, search and the rest read their next keys in the page, and a closed panel can leave the keyboard in a hidden frame.
function takeKeyboardBack(): void {
  const active = document.activeElement;
  if (active?.tagName !== 'IFRAME' && active?.tagName !== 'FRAME') return;
  (active as HTMLElement).blur();
  window.focus();
}

export function receiveFrameMessage({ type, layerOnly, init }: FrameKey): FrameReply {
  if (type !== 'focus') {
    if (type === 'keydown' && !layerOnly) takeKeyboardBack();
    handleFrameKey(new KeyboardEvent(type, init));
  }
  return { enabled: isExtensionEnabled() };
}
