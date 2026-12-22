/** How a scroll speeds up and slows down. Speeds are in px per 1/60 s, the unit the settings use on every display. */
export interface Motion {
  /** What the page moves at now; follows `drive` with a short lag so nothing starts or changes with a jerk. */
  speed: number;
  /** What the keys ask for: pushed up by taps, ramped by a hold, always gliding down otherwise. */
  drive: number;
  /** How rapid the tapping is: 1 for a lone tap, higher the closer together the taps are. */
  tempo: number;
  lastTap: number;
}

export interface MotionTuning {
  base: number;
  max: number;
  /** Share of the drive left after 1/60 s. */
  glide: number;
}

const FRAME_MS = 1000 / 60;
const TEMPO_FADE_MS = 500;
const EASE_MS = 60;
const HOLD_RAMP = 0.25;
const REST_SPEED = 0.2;

export function restingMotion(): Motion {
  return { speed: 0, drive: 0, tempo: 0, lastTap: Number.NEGATIVE_INFINITY };
}

// A drive already above `max` (left over from the fast keys) glides down by itself; cutting it would brake the page.
function push(drive: number, by: number, max: number): number {
  return Math.max(drive, Math.min(drive + by, max));
}

export function tap(m: Motion, now: number, { base, max }: MotionTuning): void {
  m.tempo = 1 + m.tempo * Math.exp((m.lastTap - now) / TEMPO_FADE_MS);
  m.lastTap = now;
  m.drive = push(m.drive, base * m.tempo, max);
}

/** Advances by `ms` and returns the distance covered. */
export function advance(m: Motion, ms: number, held: boolean, { base, max, glide }: MotionTuning): number {
  const frames = ms / FRAME_MS;
  m.drive = held && m.drive <= max ? push(m.drive, base * HOLD_RAMP * frames, max) : m.drive * glide ** frames;
  const before = m.speed;
  m.speed += (m.drive - m.speed) * (1 - Math.exp(-ms / EASE_MS));
  return ((before + m.speed) / 2) * frames;
}

export function atRest(m: Motion): boolean {
  return m.speed < REST_SPEED && m.drive < REST_SPEED;
}
