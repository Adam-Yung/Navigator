# Shortcut layers

## 2026-12-26: two full sets, one in use
The user asked for a Ctrl-based and an Alt-based shortcut structure, both configurable.

- **Convert bindings on switch.** Small, but a customized combo may clash or be reserved under the other modifier, and switching
  back would not restore it.
- **Both at once.** Every Ctrl shortcut would override the browser even for users who only want Alt.
- **Chosen: a set per layer, one in use.** Nothing is converted or lost, and consumers still read one `keybindings` object.

The Ctrl set mirrors the Alt set except where the browser keeps the key (Ctrl+T) or it is paste (Ctrl+V). Editing keys stay with
text fields, because swallowing them is an anti-goal in `docs/brief.md`.
