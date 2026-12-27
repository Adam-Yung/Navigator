# Quick-pick (Alt+1–9, Alt+0)

## 2026-11-26: stable, identity-keyed slots ranked by what the user acts on

**Problem (spike, v3.1.2).** Pressing the same Alt+digit on the same page hit different elements, and the slots often went to the wrong
things.
- **Stale cache.** The element cache in `mutation-observer.ts` was only invalidated when the picker opened, because nothing ever
  called `startObserving`. Quick-pick therefore numbered a snapshot of the page taken at the first Alt hold.
- **Two scans.** The badges and the activation each ran their own scan and sort.
- **Exact-pixel sort.** Ties were broken by the exact float `rect.top`, so a 1px shift could reorder slots.
- **Quirks-mode viewport.** On pages without a doctype, `clientHeight` is the height of the whole document.
- **Fast chord ignored.** Alt+digit did nothing unless Alt had already been held for 200ms. With the helper turned off, it never
  worked.
- **Scoring by tag and region only.** Header and sidebar buttons beat content, and small per-row controls such as messenger's
  "More options" beat the rows themselves.

**Approaches weighed.**
- **A. Fresh scan per use.** One shared snapshot for the badges and the pick, a coarse sort, and better scoring. Low risk, small.
  On its own it still renumbers whenever an element is inserted above others, so muscle memory still breaks.
- **B. A plus identity-keyed sticky slots.** An element keeps its slot while it stays on screen. The slots are renumbered cleanly
  when most of the screen changed, such as after a scroll or navigation. Medium risk, medium size. This fits the brief's
  muscle-memory priority.
- **C. Wire the MutationObserver for live invalidation.** An always-on observer costs CPU on every page, and on-demand scans make
  it unnecessary. Rejected; the dead observer code is removed.
- **Per-site hacks such as a messenger-specific rule.** Rejected as the base design. A general row versus secondary-control rule
  covers chat lists, inboxes and sidebars. Per-site pins are the escape hatch.

**Decision.** B, plus pins.
- **Scan.** Every quick-pick use scans fresh, and there is no scan cache anywhere. The badges and the key press use the same
  assignment.
- **Ranking.** Elements are ranked by intent, highest first:
  1. search fields;
  2. other text fields;
  3. repeated list rows, meaning wide links stacked in a column, such as chats, mails and channels;
  4. headline links (24+ characters of text: stories, results, chat previews), then other links in the main content;
  5. navigation links;
  6. buttons with visible text;
  7. icon-only buttons.

  Small buttons that sit inside or beside a row (or any single wide link, so a one-chat list works too) are that row's secondary controls and are left out, as are the extension's own UI,
  tiny targets and nested duplicates. Several links to one href (a result's title, favicon and URL line) count once, and links
  with no label (bare counters, icons without a name) rank with icon buttons. Page footers rank last. Within a tier, the order is reading order: visual rows (tops within
  6px share a row), then left, then DOM order.
- **Slots.** Each element has a key: its href, else a stable id or test id, else its role and accessible name, with a repeat
  counter.
  - An element keeps its slot across scans while it is visible.
  - New elements take free slots in rank order.
  - If fewer than 60% of the previous slots survive, all slots are renumbered from the ranking.
  - Assignments are stored per host as hashes, never as raw labels, so a reload keeps the same numbers.
- **Pins.** Alt+Shift+digit pins the focused element to that slot on this host, and pressing it again on the same element unpins.
  A pinned element that is on the page but off screen is scrolled to and activated. A pinned element that is not on the page frees
  its slot.
- **Keys.**
  - Alt+digit works instantly, without waiting for the hold.
  - Ctrl+Alt (AltGr) and Meta are never taken.
  - In a text field, a layout that types an ASCII character on Option+digit keeps that character, as on German and French macOS
    layouts. Otherwise the extension takes the key.
- **Feedback.** The picked element flashes, and a short toast names it. An empty slot also gets a toast.

## 2026-12-27: Gmail, frames and Option as AltGraph

**Problem.** Alt+1–9 did nothing on Gmail. Pressing real keys in Chrome 156 and Firefox 159 on macOS showed four separate causes:
- Firefox on a Mac says `getModifierState('AltGraph')` is true while Option is held, so every Option+digit was taken for typing.
- Gmail's subject links are 20px tall, under the 24px a row needed, so tabs and side icons took the numbers.
- Gmail's side panels are frames from another site and keep the keyboard, even once closed. The page saw no keys at all.
- Toolbars are on screen both in a mail and in the inbox, so "60% still on screen" kept their numbers.

**Decision.**
- AltGraph counts as AltGr except on a Mac.
- A link inside `role="row"` is a row from 14px up. A minimum width was tried instead and failed as soon as a side panel narrowed the list.
- Slots are kept when 60% are still among the ten best, not merely on screen. Cost: a chat list renumbers after about five new
  chats on top, where it used to wait until they had left the screen.
- The slot record carries the version of the ranking. Without it, browsers that had used Gmail kept the bad numbers for good. Cost: every
  site renumbers once.
- A small script in every frame passes Navigator's shortcuts to the page. Rejected: running all of Navigator in each frame (numbers per frame,
  cost in every ad), and taking the keyboard back whenever a frame gets it (breaks typing there). To undo it, remove the second
  `content_scripts` entry from the manifests.
