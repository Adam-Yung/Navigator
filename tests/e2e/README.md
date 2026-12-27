# End-to-end tests (quick-pick and the Lens)

Drives a real Chromium with the unpacked extension and presses Alt+digit, or opens the Lens with Alt+F and types. Assertions are by effect: fixture pages record
clicks and focus on `window.__events`; nothing looks inside the extension's closed shadow roots. Spec:
`docs/decisions/quick-pick.md`, `docs/features/lens.md`.

## Run

    npm run build:dev                      # first; the runner fails fast if dist/chromium/manifest.json is missing
    PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core npm run test:e2e
    node tests/e2e/run.cjs chatlist        # only cases whose name contains the filter

Env: `PLAYWRIGHT_CORE` (path to playwright-core; falls back to `require.resolve`), `HEADED=1` (visible window; default is
new headless via `channel: 'chromium'`, which does load extensions). Needs the Playwright Chromium already cached; nothing is
installed or downloaded, and fixtures are served from an ephemeral localhost port. Exit code is non-zero on any FAIL.
Each case gets a fresh profile.

With Google Chrome itself, which ignores `--load-extension`, set `CHROME=/path/to/Google Chrome` (a throwaway profile is used).
`SHARD=0/4` … `3/4` runs a quarter of the cases, for running them side by side.

## Cases

1. chatlist: no "More options" button gets a slot; Alt+2..9 reach chat rows; Alt+4 x3 hits the same row.
2. SPA re-render replaces the list with identical new nodes; same targets.
3. Insert a banner button, then a new top row; earlier slots keep their targets.
4. A row moved to the top (new message) keeps its number.
5. Quirks mode (no doctype, tall page): the footer input at y=1200 is never activated.
6. Fast chord (no hold) hits the same target as a 400ms hold.
7. Focused text field: Alt+2 with no hold still picks and leaks no character (US layout behavior).
8. `#navigator-welcome` (first-run tooltip, shown on a fresh profile) is never activated. Skips if it does not appear.
9. Reload keeps Alt+1..5 targets.
10. Header-heavy page (12 header buttons, article with links): at least one slot lands in main.
11. Lens: a name that becomes unique is picked without a label, including across words ("pullr").
12. Lens: an ambiguous name plus Enter picks the first match; no typed key reaches the page.
13. Lens: pointer-cursor div, onclick div, icon-class button and aria-label button are all reachable by name; a link under the
    sticky header is not.
14. Lens: a restyled checkbox is toggled through its label.
15. Lens: an off-screen footer link does not fire by itself; Enter scrolls to it and clicks it.
16. Lens: Enter on look-alikes takes the first in reading order; in label mode, label A hits the same target after a reload.
17. Lens: opened from a text field, typing stays out of the field and Escape returns focus to it.
18. Quick-pick switched off on the Options page: Alt+3 reaches the page unprevented and picks nothing; switched on, it picks again.
19. Ctrl layer chosen on the Options page: Ctrl+3 and Ctrl+F work, Alt+3 and Alt+F do nothing; back to Alt.
20. Remapping: quick-pick moves to Ctrl, clashes and bare keys are refused, Backspace removes a shortcut, reset restores.
21. Ctrl layer in a text field: select all, copy, paste and undo still work.
22. Mail list (Gmail's shape): one-line subjects in `role="row"` get the numbers, also after a mail was open.
23. Keyboard in a frame from another site: Alt+3 and the Lens act on the page, typing stays in the frame.
24. A panel closed with the keyboard still in it: shortcuts still work.

## Known limitations

- Playwright does not go through the operating system, so it cannot show how a browser reports a real key: Firefox on a Mac
  calling Option AltGraph went unnoticed here. Press real keys there after touching `src/shared/keys.ts` or `typing.ts`.
- Case 21 is skipped on a Mac, where copy, paste and undo are Cmd keys.
- Case 7 only covers the US layout; Chromium cannot switch keyboard layouts, so the German/French Option+digit rule is untested.
- Pins (Alt+Shift+digit), toasts and badge visuals are not covered. For the Lens: actions other than Open, Shift (keep open)
  and the per-site memory across browser restarts are not covered.
- Playwright drops the first key events after navigation or focus flips. `lib.cjs` warms the page with Shift taps and retries a
  press only when the page never saw the Alt keydown, so a missing activation is never retried away.
- Cases 2, 3, 9 also require a chat row in the sampled slots, so they cannot pass vacuously on header buttons alone.
