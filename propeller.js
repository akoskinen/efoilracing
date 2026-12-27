////////////////////////////////////////////////////////////
// propeller.js — the folding propeller behind the motor.
//
// Two wide blades in a fork behind a bullet-shaped hub, shaped after two product
// pictures from Antti (25 December 2026). They lie folded back against each other while
// the board glides, and swing out as the motor turns them. Its revs come from
// the same motor as the hum (motorSound.js), but without power the blades fold
// and stop instead of running along with the water. Flat out it turns 5000
// times a minute: at 50 km/h that is 17 cm of way per turn, and the blades are
// set for 17.5. Seen from behind it turns counterclockwise.
//
// At that speed a blade goes round more than once in a frame. A camera sees
// a faint disc then, not blades, so `bladeCover` works out how much of
// the shutter's time a blade spends in front of each spot.
////////////////////////////////////////////////////////////

import { createMotor } from './motorSound.js';

/** Where it sits in the model of the board (model units, half a metre each). */
export const PROP = {
  x: -0.001, y: 0.2295, z: -0.545,   // on the shaft, level with the hinges
  hinge: 0.0115,        // from the shaft out to a blade's hinge
  radius: 0.12         // from the shaft to an open blade's tip
};
export const FULL_RPM = 5000;
/** How far a blade folds back: a little past straight, so the two meet at their tips. */
export const FOLD_RAD = 96.5 * Math.PI / 180;
// Way per turn the blades are set for, model units.
const PITCH = 0.35;
// How wide a blade is, by its place from the shaft (0) to the tip (1).
const CHORD = [[0.19, 0.030], [0.25, 0.037], [0.33, 0.049], [0.42, 0.0605], [0.5, 0.0675], [0.58, 0.071], [0.66, 0.0715], [0.74, 0.0685],
  [0.81, 0.0625], [0.87, 0.0545], [0.92, 0.0440], [0.955, 0.0335], [0.98, 0.0225], [0.993, 0.0130], [1, 0.001]];
/** The blade's width at `f` of the way from the shaft to the tip, model units. */
export function bladeChord(f) {
  if (f <= CHORD[0][0]) return CHORD[0][1];
  for (let i = 1; i < CHORD.length; i++) {
    const [b, w] = CHORD[i];
    const [a, v] = CHORD[i - 1];
    if (f <= b) return v + (w - v) * (f - a) / (b - a);
  }
  return 0;
}
/** How far a blade is turned out of its way round there (radians): steep at the hub, flat at the tip. */
export const bladeSet = f => Math.atan(PITCH / (2 * Math.PI * Math.max(0.5, f) * PROP.radius));
const SHUTTER_S = 1 / 120;
/** Beyond this much turning in one shutter time the blades are a blur. */
export const BLUR_FROM_RAD = 0.3;

const clamp01 = v => Math.max(0, Math.min(1, v));

export function createPropeller() {
  const motor = createMotor();
  let lastKmh = null;
  let gain = 0;
  // `angle` keeps counting, so the bubbles can follow it back in time.
  const p = { angle: 0, open: 0, revs: 0, rpm: 0, sweep: 0 };

  /** `throttle` 0..1, `kmh` and `topKmh` of the board, `wet` less than 1 with the propeller out of the water. */
  p.step = (dt, { throttle = 0, kmh = 0, topKmh = 50, wet = 1 }) => {
    if (!(dt > 0)) return p;
    motor.step(dt, { throttle, speed: kmh / Math.max(1, topKmh), wet });
    const on = throttle > 0.01;
    if (!on) motor.revs *= Math.exp(-dt / 0.14);
    if (motor.revs < 0.002) motor.revs = 0;
    p.revs = motor.revs;
    p.rpm = motor.revs * FULL_RPM;
    const perS = p.rpm / 60 * 2 * Math.PI;
    p.angle += perS * dt;
    p.sweep = perS * SHUTTER_S;
    // Thrown out by the turning, pressed back by the water going by. Lying
    // still, nothing folds them.
    const want = clamp01((p.revs - 0.02) / 0.06);
    if (want > p.open) p.open += (want - p.open) * (1 - Math.exp(-dt / 0.05));
    else p.open += (want - p.open) * (1 - Math.exp(-dt / 0.18 * clamp01(kmh / 8)));
    return p;
  };

  /** The same for a board with no trigger to read: a ghost or a replay. It has power unless it slows down. */
  p.follow = (dt, kmh, topKmh) => {
    if (!(dt > 0)) return p;
    const now = lastKmh == null ? 0 : (kmh - lastKmh) / dt;
    lastKmh = kmh;
    if (Math.abs(now) < 60) gain += (now - gain) * (1 - Math.exp(-dt / 0.3));
    const throttle = kmh > 1.5 && gain > -3 ? clamp01(Math.max(0.12, kmh / topKmh + gain * 0.06)) : 0;
    return p.step(dt, { throttle, kmh, topKmh });
  };
  return p;
}

/**
 * The share of the shutter's time, 0..1, that one of the evenly spaced `blades`
 * covers the direction `at`. The first blade is at `angle`. They have come
 * `sweep` to get there, and are `half` wide to each side (all radians).
 */
export function bladeCover(at, angle, sweep, half, blades = 2) {
  const turn = 2 * Math.PI / blades;
  if (half * 2 >= turn) return 1;
  // How far the spot is behind the blade, 0 to the next one.
  const behind = (((angle - at) % turn) + turn) % turn;
  if (sweep < 1e-4) return behind < half || behind > turn - half ? 1 : 0;
  const whole = Math.floor(sweep / turn);
  const rest = sweep - whole * turn;
  let over = whole * 2 * half;
  for (const k of [-1, 0, 1]) {
    const c = behind + k * turn;
    over += Math.max(0, Math.min(rest, c + half) - Math.max(0, c - half));
  }
  return clamp01(over / sweep);
}

/** How hard it tears the water, 0..1. The tips run at over 40 m/s flat out, and boil it from about a third of that. */
export const propAir = revs => { const t = clamp01((revs - 0.25) / 0.55); return t * t * (3 - 2 * t); };
