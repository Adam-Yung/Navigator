# Quick-pick end-to-end tests

Drives a real Chromium with the unpacked extension and presses Alt+digit. Assertions are by effect: fixture pages record
clicks and focus on `window.__events`; nothing looks inside the extension's closed shadow roots. Spec:
`docs/decisions/quick-pick.md`.

## Run

    npm run build:dev                      # first; the runner fails fast if dist/chromium/manifest.json is missing
    PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core npm run test:e2e
    node tests/e2e/run.cjs chatlist        # only cases whose name contains the filter

Env: `PLAYWRIGHT_CORE` (path to playwright-core; falls back to `require.resolve`), `HEADED=1` (visible window; default is
new headless via `channel: 'chromium'`, which does load extensions). Needs the Playwright Chromium already cached; nothing is
installed or downloaded, and fixtures are served from an ephemeral localhost port. Exit code is non-zero on any FAIL.
Each case gets a fresh profile.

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

## Known limitations

- Case 7 only covers the US layout; Chromium cannot switch keyboard layouts, so the German/French Option+digit rule is untested.
- Pins (Alt+Shift+digit), toasts and badge visuals are not covered.
- Playwright drops the first key events after navigation or focus flips. `lib.cjs` warms the page with Shift taps and retries a
  press only when the page never saw the Alt keydown, so a missing activation is never retried away.
- Cases 2, 3, 9 also require a chat row in the sampled slots, so they cannot pass vacuously on header buttons alone.
