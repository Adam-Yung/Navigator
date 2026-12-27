# Scrolling (Alt+J/K, Alt+H/L, Alt+Shift+J/K)

> Verified: 2026-12-27 00:59 · Sources: `src/content/scroll-engine.ts`, `src/content/scroll-motion.ts`

## What it does
- One tap scrolls a bit: about 105px with the default settings, easing in and gliding out.
- Rapid taps scroll faster and faster; when the tapping slows, so does the page.
- Holding the key scrolls continuously up to the top speed; letting go of it, or of its modifier, glides to a stop.
- The opposite key turns around at once. `Alt+Shift+J`/`K` do the same at four times the speed; going from fast to normal glides
  down instead of braking.
- The first scroll key hides the quick-pick numbers and the helper bar at once. They come back the next time the layer key (`Alt` or `Ctrl`, see
  `shortcuts.md`) is held.

## How
1. **Keys.** `scroll-engine.ts` counts a tap on key down and ignores key repeats. A key still down after 150ms is a hold.
2. **Motion.** `scroll-motion.ts` is pure. Each tap adds "Scroll Base Velocity" times the tempo to the drive. The tempo is 1 for a
   lone tap, grows with each tap that follows closely and fades over about half a second. The drive decays by "Scroll
   Deceleration", and the speed follows it with a 60ms lag, which keeps the page from pulsing between taps.
3. **Target.** The scrollable ancestor of the last focused element, else of the element under the mouse, else the page.

## Rules that must hold
- Same distance at any refresh rate (`tests/scroll-motion.test.ts`).
- Taps and holds never push past "Scroll Max Velocity", times four for the fast keys (`tests/scroll-motion.test.ts`).
- No animation frame runs once the page is at rest and no key is down (`tests/scroll-engine-keys.test.ts`).
- No quick-pick numbers on screen during a keyboard scroll (`tests/scroll-hides-badges.test.ts`).
- Every step is an instant scroll, so a page's own `scroll-behavior: smooth` cannot make it stutter (`tests/scroll-engine.test.ts`).
