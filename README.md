<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo/navigator-wordmark-on-dark.svg">
    <img src="docs/logo/navigator-wordmark-on-light.svg" alt="Navigator" width="360">
  </picture>
</h1>

Reach anything on a web page from the keyboard by typing what you see.

<p align="center">
  <img src="docs/lens.png" alt="The Lens: typing “s” lights up every target whose name starts with s, each with a one-key label" width="820">
</p>

## Why Navigator?

Link-hint extensions put a random code on every link: press a key, hunt for your target, read its code, type it. The code is
different every time, so nothing is ever learned.

Navigator's **Lens** turns that around. Press `Alt+F` and type the first letters of the thing you are already looking at:

- **Unique name → done.** `Alt+F` `in` opens "Insights". No label to read.
- **Several matches → one more key.** Each match gets a one-key label next to it, and that key is never a letter that
  could continue a name, so typing and picking never get mixed up.
- **Same keys tomorrow.** The Lens remembers, per site, which target you chose for what you typed and which label it had.
- **Everything is a target.** Icon buttons get a name from their accessible label or their markup. Clickable `div`s and
  restyled checkboxes count. Links hidden under a sticky header do not.
- **The whole page, not just the screen.** A footer link is one name away; Enter scrolls to it and opens it.

Around the Lens sits an always-on **Alt layer**: scrolling, numbered quick-picks, tabs, marks, text search and a caret mode,
all without leaving the page's own shortcuts.

**Zero dependencies. Runs on every page. No tracking, no servers.** Settings sync only through your own
browser account, if you use one.

## Quick Start

```bash
git clone "https://github.com/Adam-Yung/Navigator.git"
cd Navigator && npm install && npm run build
```

Then load `dist/chromium` as an unpacked extension (Chrome/Edge/Brave) or `dist/firefox` as a temporary add-on (Firefox).

## Keybindings

Shortcuts are built around `Alt` by default. The Options page can switch them all to `Ctrl`; each has its own full set, and every
shortcut in either can be changed or removed.

### Default Shortcuts

| Combo | Action |
|-------|--------|
| `Alt+F` | Lens: pick anything by typing what you see |
| `Alt+Shift+F` | Lens, opening in a new tab |
| `Alt+/` | Text Search |
| `Alt+V` | Caret / Visual mode |
| `Alt+T` | Tab Picker |
| `Alt+Space` | Quick Actions palette |
| `Alt+J` / `K` | Scroll down / up: tap for a bit, tap rapidly to speed up, hold to keep going |
| `Alt+H` / `L` | Scroll left / right |
| `Alt+Shift+J` / `K` | Fast scroll |
| `Alt+[` / `]` | History back / forward |
| `Alt+Shift+[` / `]` | Section prev / next |
| `Alt+U` | URL up one segment |
| `Alt+G` | Focus first input |
| `Alt+O` / `I` | Focus history back / forward |
| `Alt+Y` | Yank mode |
| `Alt+M` | Set mark |
| `Alt+'` | Jump to mark |
| `Alt+.` | Repeat last action |
| `Alt+?` | Show cheatsheet |
| `Esc` | Close whatever Navigator has open (passes through to the page otherwise) |
| `Alt+1`–`9`, `Alt+0` | Quick-pick: activate a numbered element |
| `Alt+Shift+1`–`0` | Pin the focused element to that number on this site (again to unpin) |
| `Ctrl+Alt+A` | Toggle extension on / off |

**With `Ctrl`** the keys are the same with `Ctrl` in place of `Alt`, except Tab Picker (`Ctrl+Shift+A`) and Caret mode
(`Ctrl+Shift+E`): browsers never give up `Ctrl+T`, and `Ctrl+V` is paste. On web pages these replace the browser's own
shortcuts, such as `Ctrl+F` (find). In text fields, editing keys (undo, copy, paste, bold, moving by word) stay with the field.

### The Lens (`Alt+F`)

| Key | What it does |
|-----|--------------|
| letters, digits | Type the name: `pu`, `pullr` and `pr` all reach "Pull requests" |
| a label | Pick that match (labels appear as soon as you have typed one letter) |
| `Enter` | Pick the highlighted match; arrows move the highlight |
| `Shift` + label / `Shift+Enter` | Pick and keep the Lens open for another name, for example to tick several checkboxes. With the action New tab, links open in background tabs |
| `Tab` | Change the action: Open → New tab → Copy → Hover |
| `Space` (before typing) | Label every target on screen at once, classic-hints style; again to go back |
| `Backspace` | Take back one letter |
| `Esc` | Close; focus returns to where it was |

- `Alt+Shift+F` opens the Lens with New tab already selected. To open several links in background tabs: `Alt+Shift+F`, then
  type a name and press `Shift` + label for each one. The typed name clears after every pick.
- Two or more typed letters that leave a single match on screen pick it right away. Keys you were still typing are
  swallowed for a moment, so finishing the word does not type into the page. This can be turned off.
- Targets the page does not name in text (icon buttons, image links) show their name in a small caption.
- Matches outside the viewport are listed under "Elsewhere on this page" and are only picked by `Enter` or their label.
- `Alt+J`/`K` still scroll while the Lens is open; it follows the page.
- If a dialog is open, the Lens only sees the dialog.

How it is built: `docs/features/lens.md`. Why: `docs/decisions/lens.md`.

### Search Mode (`Alt+/`)

- Fuzzy-matches visible text on interactive elements
- Scope filters: `@link:`, `@btn:`, `@input:` prefixes
- `Alt+R` toggles regex mode; `Alt+V` starts caret mode at the match
- `Tab` / arrows cycle through matches
- `Enter` activates the selected match

### Caret Mode (`Alt+V`)

| Key | Action |
|-----|--------|
| `h` `j` `k` `l` | Character / line movement |
| `w` / `b` | Word forward / back |
| `0` / `$` | Line start / end |
| `gg` / `G` | Top / bottom of page |
| `[count]` prefix | Repeat motion |
| `v` | Toggle visual selection |
| `y` | Yank selection to clipboard |
| `/` | Search-to-jump |
| `n` / `N` | Next / previous match |
| `q` or `Esc` | Exit caret mode |

Traverses Shadow DOM boundaries for full coverage.

## How It Works

Navigator runs as a lightweight content script injected into every page. When you press an Alt-layer shortcut, a **mode arbiter** routes the key to the correct handler — Lens, search, caret, or scroll engine — ensuring only one mode is active at a time.

The **Aura Ring** — a glowing purple border — wraps the currently targeted element. It animates smoothly between targets, breathes subtly when idle, leaves a ghost trail on departure, and adapts its border-radius to the element shape. Intensity is configurable: *subtle*, *normal*, or *vibrant*.

### Quick-pick (`Alt+1`–`0`)

Hold `Alt` for 200 ms to see numbered badges on up to ten elements and a helper bar with the main shortcuts. Press a number with Alt to activate that element; you do not have to wait for the badges, so `Alt+3` works as one quick chord.

- **What gets a number:** search fields first, then text fields, then repeated list rows (chats, mails, channels), then content links, navigation links and buttons. A row's own small controls (the "…" menu, mute, close) never take a number.
- **Numbers stay put:** an element keeps its number while it is on screen, even when the page re-renders, reorders a list or adds something above it, and after a reload. When most of the screen changes (you scrolled or navigated), numbers are reassigned from the top.
- **Pins:** focus an element (Tab, or pick it with the Lens) and press `Alt+Shift+N` to give it number N on this site for good. A pinned element that is off screen is scrolled to and activated. Pins are listed, and can be removed, on the Options page.
- **Typing:** on macOS layouts where Option+digit types a character such as `[` or `{` (German, French…), that character still goes into text fields.
- **Turning it off:** if you use `Alt`+number for something else, such as switching tabs in Firefox on Linux, turn quick-pick off on the Options page. The browser then gets those keys and no numbers are shown.

<p align="center">
  <img src="docs/settings.png" alt="Navigator settings page" width="480">
</p>

## Configuration

Right-click the extension icon and select **Options** to configure:

- **Keybindings** — build shortcuts around Alt or Ctrl, and change any of them: click one and press the new keys, or Backspace to remove it
- **Lens** — automatic pick on a unique match, opening with labels on everything, label characters, forgetting what it learned
- **Aura intensity** — Subtle, Normal, or Vibrant glow
- **Scroll behavior** — momentum scrolling with focus-first target resolution
- **Disabled sites** — URL patterns where Navigator won't activate
- **Quick-pick** — turn `Alt+1`–`0` off to leave those keys to the browser; see and remove the pins you set with `Alt+Shift+N`

## Browser Support

| Browser | Minimum Version |
|---------|-----------------|
| Chrome / Edge / Brave | 88+ |
| Firefox | 140+ |

## Development

```bash
npm run dev        # Watch mode with rebuilds
npm run build      # Production build (chromium + firefox)
npm run test       # Unit tests
npm run lint       # Linter
npm run test:e2e   # Browser tests against dist/chromium (see tests/e2e/README.md)
```

## Architecture

```
Content Script                  Background              Options Page
├── Mode Arbiter                ├── Command Router       ├── Keybinding Recorder
├── Key Router (Alt-layer)      └── Storage Init         ├── Live Preview
├── Lens                                                 └── Settings UI
│   ├── Targets (scan, loose clickables, occlusion)
│   ├── Names (text, accessible name, inferred)
│   ├── Matcher (prefixes, initials, next letters)
│   ├── Labels (never a next letter, remembered)
│   └── Site memory (hashed, local)
├── Search Engine
│   ├── Fuzzy Matcher
│   └── Scope Filters
├── Caret Engine
│   ├── Cursor + Selection
│   └── Shadow DOM Walker
├── Scroll Engine (momentum)
├── Aura Ring (Shadow DOM)
├── Alt-Hold Helper
├── Quick Actions Palette
├── Tab Picker
├── Marks & Focus History
└── Quick-pick (ranking, stable slots, pins)
```

All visual elements are rendered in isolated Shadow DOM — no CSS conflicts with host pages.

## License

MIT
