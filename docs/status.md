# Status

Present reality only, short: what works, what is in progress, open blockers. History is git and `docs/decisions/`; next work is
`docs/todo.md`. Replace a paragraph when it stops being true; do not append.

**v3.2.0 (branch `feat/quick-pick-stability`, not yet merged).** Quick-pick was rebuilt: a fresh scan on every use, ranking by intent,
identity-keyed slots that stay put, per-site pins and an instant Alt+digit chord (see `docs/features/quick-pick.md`). The same branch
fixes a batch of key-handling and mode bugs listed in CHANGELOG.md.

**Tests.** Unit tests (vitest, jsdom) run in the commit gate (`scripts/verify.sh`). The browser tests in `tests/e2e/` run headless
Chromium against `dist/chromium` and are run by hand; all ten cases pass on the branch.

**Known gaps.** Quick-pick is checked live on messenger.com and a few public sites, not on Slack, Discord or Gmail. Element search
still rescans on every keystroke. Firefox is built but was not exercised in this round.
