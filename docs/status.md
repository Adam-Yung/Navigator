# Status

Present reality only, short: what works, what is in progress, open blockers. History is git and `docs/decisions/`; next work is
`docs/todo.md`. Replace a paragraph when it stops being true; do not append.

**v4.0.0 (on `main`, not released).** The zone-grid picker is replaced by the Lens: `Alt+F`, then
type what you see (see `docs/features/lens.md`, `docs/decisions/lens.md`). It has its own target scan, name inference, matcher,
label assignment and per-site memory under `src/content/lens/`. Quick-pick (Alt+1–0) is unchanged from v3.2.0 and shares
activation with the Lens through `src/content/activate.ts`. Alt+J/K scrolling builds speed from the tapping tempo
(`docs/features/scroll.md`).

**Tests.** Unit tests (vitest, jsdom) run in the commit gate (`scripts/verify.sh`). The browser tests in `tests/e2e/` run headless
Chromium against `dist/chromium` and are run by hand; all seventeen cases pass on the branch (ten quick-pick, seven Lens).

**Known gaps.** The Lens was checked live on its fixture page and on pypi.org, not on Gmail, Slack, Discord or GitHub with its
styles loaded. Loose targets and the occlusion check do not reach into shadow roots or iframes. Names in scripts without spaces
(Chinese, Japanese) match on their first character only. Text search (`Alt+/`) still rescans on every keystroke and overlaps with
the Lens. In Firefox only opening the Lens and matching on pypi.org were checked.
