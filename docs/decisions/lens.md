# Lens (the picker)

## 2026-12-22: replace the zone grid with type-what-you-see

**Problem.** The picker split the screen into a 3×2 grid of zones, then put generated letter labels on the targets in the chosen
zone. The owner judged the grid not good enough and asked for the picker to be reimagined from the ground up.
- **Extra step.** Every pick started with a key that only chose a rectangle.
- **Arbitrary borders.** Zone edges cut through content, so the user first had to work out which zone a target was in.
- **Nothing to learn.** Labels were generated per scan, so every pick was read-then-type: find the target, read its label,
  type it. The same target had a different label the next time.
- **Coverage.** Only focusable elements and a fixed list of roles were targets, and only those on screen.

**Approaches weighed.**
- **A. Classic hints.** A generated label on every target at once. One step fewer than the grid, well understood. Still read-then-type
  on every pick, labels still mean nothing, dense pages become a wall of labels (the reason the grid was built).
- **B. Fixed mnemonic labels.** Derive each label from the target's text ("Sign in" → `si`). Predictable when unique, but collisions
  need a tie-breaker the user cannot predict, which brings back read-then-type.
- **C. Fixed-length name search.** Type exactly two characters of the name, then a label from the full alphabet. Never ambiguous
  and labels are stable. Cannot keep narrowing by typing, and short or icon-only names need special cases.
- **D. Free typing with labels kept apart by construction.** Type as much of the name as wanted; a label is any key that could not
  be the next character of a matching name. One rule covers unique names (no label needed), look-alikes (one label key), and
  icon-only targets (their inferred name is printed). Labels can shift when the page's text changes; a memory of past labels
  counters that.

**Decision.** D, with A kept as a mode.
- **Type what you see.** The first keys are known before the overlay appears, because they are the text the user is already
  looking at. Matching accepts prefixes across words and initials, so "pr" and "pullr" both reach "Pull requests".
- **Labels are never ambiguous.** The matcher reports every character that could extend any current match; labels are assigned
  from the remaining keys. A key is therefore either typing or a label, never both.
- **Every target has a name.** Readable text, else the accessible name, else a name inferred from the markup, else its kind.
  Names the page does not show are printed next to the target.
- **Per-site memory.** A target keeps its label within a page and, when its identity is unique, across visits. The target last
  chosen for a query is that query's first match. This is what turns a pick into muscle memory, which the brief asks for.
- **The whole page, not the viewport.** Off-screen targets match too and are listed separately. They are only picked on Enter or
  by their label, never automatically, because a surprise scroll is worse than one more key.
- **Wider target set, minus the unreachable.** Pointer-cursor elements, inline handlers and stand-in labels are targets; elements
  painted over by something else are not.
- **Actions.** Tab cycles Open, New tab, Copy, Hover. Shift on the picking key keeps the Lens open, which replaces the old
  multi-select: several links into background tabs, or several checkboxes, one after another.
- **Label mode.** Space labels every on-screen target at once (approach A) for pages whose names cannot be typed and for users who
  prefer it; an option makes it the default.
- **Automatic pick.** A unique on-screen match is picked without Enter once two characters are typed, and the keys that follow
  for 400ms are swallowed, so finishing the word does not type into the page. It can be turned off.

**Not done.**
- No per-site rules, in line with the brief.
- No always-on observer: the Lens scans when opened, on scroll, and after a keep-open pick.
- Text search (`Alt+/`) stays as it is; the Lens overlaps with it for interactive targets and may replace it later.
- The 3×2 grid, zone spotlight, mini-map, multi-select badge and coloured hints are removed with `hint-mode.ts`.
