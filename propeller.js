////////////////////////////////////////////////////////////
// propeller.js — the folding propeller behind the motor.
//
// Two blades that lie folded back along the hub while the board glides, and
// swing out as the motor turns them. Its revs come from the same motor as the
// hum (motorSound.js), but without power the blades fold and stop instead of
// running along with the water. Flat out it turns 5000 times a minute: at
// 50 km/h that is 17 cm of way per turn, right for a propeller this size.
//
// At that speed a blade goes round more than once in a frame. A camera sees
// a faint disc then, not blades, so `bladeCover` works out how much of
// the shutter's time a blade spends in front of each spot.
////////////////////////////////////////////////////////////

import { createMotor } from './motorSound.js';

/** Where it sits in the model of the board (model units, half a metre each). */
export const PROP = {
  x: -0.001, y: 0.2295, z: -0.5,
  hinge: 0.034,        // from the shaft out to a blade's hinge
  radius: 0.19         // from the shaft to an open blade's tip
};
export const FULL_RPM = 5000;
/** How far a blade swings out, and how it is set against its way round. */
export const SWING_RAD = 88 * Math.PI / 180;
export const PITCH_RAD = 28 * Math.PI / 180;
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
 * The share of the shutter's time, 0..1, that one of two opposite blades
 * covers the direction `at`. The blades are at `angle` and half a turn on, have come
 * `sweep` to get there, and are `half` wide to each side (all radians).
 */
export function bladeCover(at, angle, sweep, half) {
  const turn = Math.PI;
  if (half * 2 >= turn) return 1;
  // How far the spot is behind the blade, 0 to half a turn.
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
