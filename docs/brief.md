# Brief

One page, read at the start of every task: it decides what is worth doing. Approved by the owner 2026-11-26.

## Mission
Let a keyboard user reach and operate anything on any web page as fast as possible, through an always-on Alt layer, with no modes
to remember and nothing in the way when it is not used.

## Who it serves
Keyboard-first browser users on Chromium browsers and Firefox, on macOS, Windows and Linux. They build muscle memory, so the same
key must do the same thing on the same page.

## Non-goals
- Not a full Vim emulation layer for the browser.
- No per-site scripts or site-specific hacks as the base design; site quirks get general rules, and user-set pins are the escape
  hatch.
- No network access, telemetry or remote config: everything runs in the page and in extension storage.

## Anti-goals
- Breaking the page: swallowing keys the site or the user's typing needs (Esc, Option+digit characters on non-US layouts), or
  mutating page DOM that frameworks own.
- Unpredictability: a shortcut that hits a different target on the same page.
- Cost on every page: always-on observers or loops that burn CPU while idle.

## Priorities now
1. Stability and predictability of what already exists (quick-pick, picker, search, Esc and toggle behavior).
2. Correct key handling across macOS and non-US layouts.
3. Discoverability and feedback (badges, toasts, cheatsheet, options).
4. New features from docs/ROADMAP.md.

## Where to look
`docs/status.md` (present state) · `docs/todo.md` (next work, in order) · `docs/decisions/` (settled calls) · `docs/README.md` (map).
