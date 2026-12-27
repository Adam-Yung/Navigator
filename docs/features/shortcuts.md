# Shortcuts and layers

> Verified: 2026-12-27 02:03 · Sources: `src/shared/constants.ts`, `src/shared/storage.ts`, `src/shared/keys.ts`, `src/shared/site-rules.ts`, `src/content/key-handler.ts`, `src/content/typing.ts`, `src/content/frame-keys.ts`, `src/content/frame-relay.ts`, `src/options/options.ts`, `src/options/helpers.ts`

## Settings
- `layer` is `Alt` or `Ctrl`: the modifier the shortcuts are built around and the key to hold for the numbers and helper bar.
- `keybindings` is the set in use. `otherKeybindings` is the other layer's set. `switchLayer()` swaps them, so nothing is lost.
- Settings saved before layers existed load as `Alt`. Missing actions are filled from that layer's defaults.
- An empty string means the action has no shortcut.

## Combos
- A combo is modifiers in the order Ctrl, Alt, Meta, Shift, then `e.code`.
- `Digits` stands for any digit key. Only `quickPick` and `quickPickPin` use it; recording either takes any digit.
- Caret mode's shortcut also works inside Text Search, where it starts at the selected match.
- Keys inside a mode (Esc, arrows, Enter, caret motions, yank's second key, closing a tab in the Tab Picker) are fixed.

## Text fields
- Combos with Alt always reach the handlers.
- Combos with Ctrl do too, except the editing keys listed in `typing.ts`.

## AltGr
A key pressed with AltGr is typing. Macs have no AltGr, and Firefox there reports Option under that name, so on a Mac the
AltGraph state is ignored (`isAltGraph()`, `tests/quick-pick.test.ts`).

## Frames
A page never sees keys pressed while a frame inside it has the keyboard. `frame-keys.ts` runs in every frame and passes on
Navigator's own shortcuts, the held layer key and its release, through the background page to `frame-relay.ts` in the page.
- Nothing else that is typed leaves the frame, and keys a page makes up are ignored (`tests/frame-keys.test.ts`).
- For a shortcut the page first takes the keyboard back, so the Lens and the other modes get the keys that follow. Holding the
  layer key leaves the keyboard where it is.
- A frame whose own address is on the disabled list keeps all its keys, like a page.
- Pinning is not passed on: the page cannot see which element is focused in the frame.
- In a frame every configured shortcut is taken, also one the page then has no use for: the frame cannot wait for the answer.
- Keys typed in the few milliseconds before the page has the keyboard back still go to the frame.
- Settings are read when the keyboard first enters a frame, so frames that never get it cost one small script.
- Pages without a site of their own (`about:blank`, `srcdoc`) and sandboxed frames the browser keeps extensions out of are not covered.

## Recorder
It refuses a combo without Alt, Ctrl or Meta, one already in use, and those the browser never delivers (new tab, new window, close).

## Tests
`tests/shortcut-layers.test.ts` and `tests/frame-keys.test.ts`, and cases 18 to 21, 23 and 24 in `tests/e2e/`.
