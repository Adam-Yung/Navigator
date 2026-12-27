# Lens (Alt+F)

> Verified: 2026-12-27 00:33 · Sources: `src/content/lens/index.ts`, `src/content/lens/match.ts`, `src/content/lens/labels.ts`, `src/content/lens/names.ts`, `src/content/lens/targets.ts`, `src/content/lens/memory.ts`, `src/content/lens/view.ts`, `src/content/activate.ts`, `src/content/key-handler.ts`

The user-facing behavior is described in README.md (Lens section). Why it works this way is recorded in
`docs/decisions/lens.md`. This page explains how it is built.

## Flow
1. **Keys.** `lens/index.ts` registers one key handler for the `picker` mode, so it is offered keys before the always-on Alt
   shortcuts while the Lens is open.
   - `Alt+F` opens with the action Open, `Alt+Shift+F` with New tab.
   - A character key is tried as more of a name first, then as a label. Because a label never starts with a character that
     could extend the query (step 4), the two readings never compete.
   - Letters typed while the Alt of the opening chord is still down count as typing (by physical key, because macOS Option
     rewrites `e.key`). Once Alt has been released, Alt combinations pass through to the Alt layer, so scrolling works with the
     Lens open.
   - Ctrl/Cmd combinations and non-character keys the Lens does not use (F5, PageDown) pass through to the page.
2. **Targets.** `collectTargets()` in `lens/targets.ts` scans fresh on open, after every scroll or resize (once per frame), and
   after a pick that keeps the Lens open.
   - On screen: the standard set from `scanVisibleElements()` (light DOM, open shadow roots, same-origin iframes, scoped to an
     open modal), plus loose targets in the light DOM: elements with inline handlers or widget roles, the topmost element with
     `cursor: pointer`, and a `<label>` whose control is not itself a target.
   - Dropped: targets under 4px, wrappers over 80% of the viewport, an inner target the same size as its target ancestor, and
     anything `elementFromPoint` says is painted over (two probe points, looking through shadow roots).
   - Off screen: every other usable target in the document, up to 1500, unless a modal is open.
   - Order is reading order: rows are clustered by top edge within 6px, then left to right.
3. **Names.** `nameOf()` in `lens/names.ts` gives every target a name and says whether the page shows it.
   - Readable text first (SVG titles, styles and screen-reader-only spans do not count as readable). Fields use their label, then
     placeholder.
   - Otherwise the accessible name: `aria-label`, `title`, screen-reader-only text, image `alt`, SVG `<title>`.
   - Otherwise a name inferred from the markup: icon class (`fa-trash-can` → "trash can"), sprite id, test id, id, link path.
   - Otherwise its kind ("button", "checkbox").
   - Names the page does not show are printed under the target (first two words) so the user knows what to type.
4. **Match.** `matchWords()` in `lens/match.ts` walks the query over the name's words: each letter continues the current word
   or starts the next one. It returns a cost (earlier start word and fewer word jumps are better) and the set of characters
   that could come next. A match may start at any of the name's first six words, or only at the first word when the page does
   not show the name.
5. **Rank.** Matches are sorted by cost, minus what the site memory knows (step 7), plus a penalty for being off screen, then by
   reading order. The first one is the primary: Enter picks it.
6. **Labels.** `assignLabels()` in `lens/labels.ts` is pure.
   - The union of every match's next characters is blocked as a first label key.
   - A target first reclaims the label it had: earlier on this page (a `WeakMap` by element), else from the site memory.
   - The rest take the free keys in the order of the "Label characters" setting. When there are more matches than keys, the
     worst free keys become prefixes of two-key labels; labels are always prefix-free.
7. **Memory.** `lens/memory.ts` keeps one record per host in `storage.local` under `lens:<host>`: pick counts with the day of
   the last pick, the label each target was picked with, and the target chosen for each query. Keys and queries are hashed.
   Only targets whose key is unique on the page are remembered. It is written 400ms after a pick, never in incognito.
8. **Act.** `pick()` records the pick, then acts by the current action: Open and New tab go through `activateElement()` in
   `activate.ts` (shared with quick-pick and Alt+.), Copy writes the link or text to the clipboard, Hover uses the hover
   manager. An off-screen target is scrolled to the centre first.
9. **Draw.** `lens/view.ts` renders into one closed shadow root: an outline per target, a tag per label or hidden name, the list
   of off-screen matches, and the bar. Tags sit left of their target, level with it.

## Guarantees
- A pick presses where a mouse would: the innermost element at the target's centre, or its only child when the centre is
  empty, never a separate control nested inside it (`tests/activate.test.ts`).
- Letters and Enter typed just after an automatic pick do nothing (`tests/type-ahead.test.ts`).
- One key press is never ambiguous between typing and picking.
- A query cannot become invalid: a key that neither extends a name nor is a label is rejected and the query stays.
- A unique match is picked automatically only when it is on screen and at least two characters were typed; plain character keys
  and Enter are then swallowed for 400ms (`suppressTyping()` in `key-handler.ts`).
- The page's DOM is never changed, and nothing runs while the Lens is closed.
- Escape closes without acting and returns focus to the field it was opened from.

## Limits
- Cross-origin iframes are not scanned (the content script runs in the top frame only).
- Loose targets and the occlusion check cover the top document's light DOM only.
- Names in scripts without spaces (Chinese, Japanese) are one long word, so only their first character starts a match; label
  mode (Space) is the way to use the Lens there.
- At most 500 on-screen and 1500 off-screen targets are considered.

## Tests
- Unit: `tests/activate.test.ts`, `tests/type-ahead.test.ts`, `tests/lens-match.test.ts`, `tests/lens-labels.test.ts`, `tests/lens-names.test.ts`, `tests/lens-memory.test.ts`,
  `tests/lens.test.ts` (key handling against a fake page).
- Browser: cases 11 to 17 in `tests/e2e/run.cjs` on the `/lens.html` fixture.
