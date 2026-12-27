# Status

Present reality only, short: what works, what is in progress, open blockers. History is git and `docs/decisions/`; next work is
`docs/todo.md`. Replace a paragraph when it stops being true; do not append.

**v4.2.1.** The zone-grid picker is replaced by the Lens: `Alt+F`, then
type what you see (see `docs/features/lens.md`, `docs/decisions/lens.md`). It has its own target scan, name inference, matcher,
label assignment and per-site memory under `src/content/lens/`. Quick-pick (Alt+1–0) shares
activation with the Lens through `src/content/activate.ts`. Alt+J/K scrolling builds speed from the tapping tempo
(`docs/features/scroll.md`).

Shortcuts are built around Alt or Ctrl, each with its own configurable set (`docs/features/shortcuts.md`). Every Ctrl
shortcut was pressed in Firefox 162 on Linux, and the main ones in Chromium. On macOS quick-pick and the Lens were pressed with real
keys in Chrome 156 (on Gmail) and Firefox 159 (on the mail fixture); the Ctrl set there, and Windows, are untried.

**Tests.** Unit tests (vitest, jsdom) run in the commit gate (`scripts/verify.sh`). The browser tests in `tests/e2e/` run headless
Chromium against `dist/chromium` and are run by hand; of the twenty-four cases, 21 is skipped on a Mac and the rest pass there.

**Known gaps.** The Lens was checked live on its fixture page and on pypi.org, opened once on Gmail, not on Slack, Discord or GitHub with its
styles loaded. Loose targets and the occlusion check do not reach into shadow roots or iframes. Names in scripts without spaces
(Chinese, Japanese) match on their first character only. Text search (`Alt+/`) still rescans on every keystroke and overlaps with
the Lens. In Firefox only opening the Lens and matching on pypi.org were checked.
