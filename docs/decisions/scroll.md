# Scrolling

## 2026-12-22: taps build speed by their tempo

**Problem.** A tap and a hold ran the same per-frame acceleration, so one tap already travelled a few hundred pixels, repeated taps
felt like one long press, and a 120 Hz display scrolled twice as fast. The owner asked for one press to scroll a bit, rapid presses
to go faster and faster, and the page to slow as the tapping slows.

**Approaches weighed.**
- **A. The browser's own smooth scroll per tap.** Least code. Each tap restarts the browser's easing, speed cannot build, and
  browsers differ. Does not meet the request.
- **B. A fixed push per tap with friction.** Simple and smooth, but speed only grows in step with the tap rate: no "faster and faster".
- **C. A push scaled by the tapping tempo, with friction and a short lag.** One more number to carry. Rapid taps compound, and slowing
  down needs no rule of its own because the tempo and the speed both fade.

**Decision.** C, computed from elapsed time instead of frames. The three existing scroll settings keep their meaning and saved values.
Holding a key keeps its old ramp and top speed, starting after 150ms so that a tap is never taken for a hold.
