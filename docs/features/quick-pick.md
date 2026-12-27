# Quick-pick (Alt+1–9, Alt+0)

> Verified: 2026-12-27 01:59 · Sources: `src/content/quick-pick.ts`, `src/content/quick-pick-slots.ts`, `src/content/quick-pick-store.ts`, `src/content/element-scoring.ts`, `src/content/element-key.ts`, `src/content/element-scan.ts`, `src/content/alt-hold-helper.ts`, `src/shared/quick-pick-record.ts`

The user-facing behavior is described in README.md (Quick-pick section). Why it works this way is recorded in
`docs/decisions/quick-pick.md`. This page explains how it is built.

## Rules that must hold
- Option+digit picks in every browser on a Mac, also in Firefox, which reports Option as AltGraph (`tests/quick-pick.test.ts`).
- Mails, chats and other list rows get the numbers before tabs, icons and toolbars (`tests/quick-pick.test.ts`, e2e case 22).
- Shortcuts work wherever the keyboard is in the page, frames included (`docs/features/shortcuts.md`).

## Flow
1. **Keys.** `alt-hold-helper.ts` owns them. Alt stands here for the layer in use, and both digit shortcuts can be remapped
   (`docs/features/shortcuts.md`).
   - Holding Alt for `altHelperDelay` shows the badges and the helper bar.
   - Alt+digit (by `e.code`) activates a slot whether or not the badges are visible.
   - Alt+Shift+digit toggles a pin.
   - A scroll key hides the badges at once, because they mark places on the screen (`docs/features/scroll.md`).
   - With the `quickPick` setting off, none of these digit keys are handled or suppressed, so the browser gets them. Holding Alt
     then shows only the helper bar.
   - After a pick, the badges come back by themselves while Alt is still held.
2. **Scan.** `scanVisibleElements()` in `element-scan.ts` returns on-screen targets: light DOM, open shadow roots and same-origin
   iframes.
   - The scan is scoped to an open modal when there is one.
   - It skips the extension's own light-DOM UI (the welcome tip and the toggle toast, by exact id).
   - Nothing is cached.
3. **Rank.** `readTraits()` reads each element's kind, region and whether it has visible text. `rankCandidates()` is pure: it finds
   repeated rows (a wide link; inside `role="row"` it may be a single line of text, as in Gmail), drops secondary controls, same-href duplicates and nested duplicates, assigns tiers (with a headline tier for
   long link text), and orders each tier by visual row (tops clustered
   within 6px), then left, then DOM order.
4. **Key.** `elementKeys()` builds each element's identity. In order of preference that is its href, its test id, a stable id or
   name, and finally its role and accessible name. The key is hashed with cyrb53.
   - Look-alikes that share an identity (two "Reply" buttons) get a counter and are marked not unique.
   - A key that is not unique is never remembered and never pinned. Its counter depends on which look-alikes are on screen, so after
     a scroll it could name the other one.
   - A pin is accepted only when its key is unique on the whole page. Off-screen lookup also accepts only page-unique keys.
5. **Assign.** `assignSlots()` is pure and works in this order:
   - Pins come first.
   - Previous slots are kept when at least 60% of them are still among the ten best on screen. Being on screen is not enough:
     toolbars survive most screen changes inside an app.
   - Free slots then go to the best-ranked remaining elements.
6. **Activate.** `activateSlot()` uses the same `QuickPickState` the badges were drawn from.
   - If the node was replaced in the meantime, it follows the key.
   - A pinned element that is off screen is scrolled into view first.
   - Activation goes through `activateElement()` in `activate.ts`, so it behaves exactly like a Lens pick.

## Storage
`storage.local` holds one entry per host, with the key `qp:<host>`:

```
{ slots: (hash|null)[10], pins: ({key, label}|null)[10], ranking, t }
```

- Slots are hashes only.
- `ranking` is the version of the ranking that gave out the slots. Slots of another version are dropped on load; pins are kept.
- A pin label is the element's name as the user saw it when pinning, and the options page shows it.
- The record is updated in memory on every computation, but written to storage only after a pick or a pin on that host. Holding Alt
  alone stores nothing.
- Nothing is written in incognito (`extension.inIncognitoContext`).
- After the first write on a page load, records unused for 90 days are pruned, and at most 300 hosts are kept.
- Writes are debounced by 400ms.
- Pin changes made in other tabs or on the options page are picked up through `storage.onChanged`.

## Tests
- `tests/quick-pick-off.test.ts` covers the `quickPick` setting being off.
- `tests/quick-pick.test.ts` covers ranking, keys, slot stability, pins, record normalization and key mapping.
- `tests/e2e/` runs the built extension in Chromium against fixture pages. It covers a chat list, a SPA re-render, insertion, a
  reorder, quirks mode, the fast chord, text fields, the extension's own UI, a reload and a header-heavy page. See
  `tests/e2e/README.md`.
