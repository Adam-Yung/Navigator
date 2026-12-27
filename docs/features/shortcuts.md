# Shortcuts and layers

> Verified: 2026-12-26 16:00 · Sources: `src/shared/constants.ts`, `src/shared/storage.ts`, `src/shared/keys.ts`, `src/content/key-handler.ts`, `src/options/options.ts`, `src/options/helpers.ts`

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
- Combos with Ctrl do too, except the editing keys listed in `key-handler.ts`.

## Recorder
It refuses a combo without Alt, Ctrl or Meta, one already in use, and those the browser never delivers (new tab, new window, close).

## Tests
`tests/shortcut-layers.test.ts` and cases 18 to 21 in `tests/e2e/`.
