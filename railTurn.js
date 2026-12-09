////////////////////////////////////////////////////////////
// railTurn.js — the extra lean past a full turn.
//
// A full turn stops at 55° unless Shift, or the click of either
// stick, is held. The press can come before the lean arrives.
// Holding it as the board reaches 55° carries the lean on to 65°.
// A press made before the board crosses upright still counts for the
// turn on the other side.
// The click is on or off, the same as the key. How long it is held
// is what carries the board through the dip and onto the water.
////////////////////////////////////////////////////////////

import { BANK_ANGLE_MAX } from './riders.js';

export const RAIL_EXTRA_MAX = 10;
export const RAIL_BANK_MAX = BANK_ANGLE_MAX + RAIL_EXTRA_MAX;
/** The low rail meets the water this far past a normal full lean. */
export const RAIL_TOUCH_DEG = BANK_ANGLE_MAX + 5;
/** Ease into the extra lean, and back out of it, over one second. */
export const RAIL_EASE_S = 1;
export const RAIL_DURATION_DEFAULT = 1.5;

const CAP_SLACK_DEG = 0.35;

export function smoothstep01(t) {
  const u = t < 0 ? 0 : t > 1 ? 1 : t;
  return u * u * (3 - 2 * u);
}

export function createRailTurn() {
  return {
    phase: 'off',
    t: 0,
    fromMag: BANK_ANGLE_MAX,
    armed: true
  };
}

// Lean while the button is held. The first second eases from 55° to 65°.
// After that the board sits at 65° until the duration runs out.
function angleWhileHeld(heldS) {
  const held = Math.max(0, heldS);
  const u = held >= RAIL_EASE_S ? 1 : smoothstep01(held / RAIL_EASE_S);
  return BANK_ANGLE_MAX + RAIL_EXTRA_MAX * u;
}

/**
 * Advance the move. Returns the bank magnitude while the rail turn owns
 * the lean, or null when the normal lean (capped at 55°) should run.
 *
 * `button` is Shift or a stick click. `full` means the rider is still
 * asking for a full lean. `bankMag` is the lean before this step.
 * The button can go down before the lean arrives. Holding it as the
 * board reaches 55° starts the move. Letting go before then cancels
 * it. Holding it through the return does not start another one.
 * Crossing upright is a new turn: see noteRailSideChange.
 */
export function stepRailTurn(state, dt, input) {
  const step = Math.max(0, Number(dt) || 0);
  const duration = Math.max(0, Number(input.duration) || 0);
  const button = !!input.button;
  const full = !!input.full;
  const atCap = input.bankMag >= BANK_ANGLE_MAX - CAP_SLACK_DEG;

  if (!button) state.armed = true;

  // Easing the lean off drops the move. The normal lean brings it back.
  if (!full) {
    if (state.phase !== 'off') {
      state.phase = 'off';
      state.t = 0;
    }
    return null;
  }

  if (state.phase === 'off') {
    if (!(button && state.armed && atCap)) return null;
    state.phase = 'in';
    state.t = 0;
    state.armed = false;
  }

  if (state.phase === 'in') {
    if (!button) {
      state.phase = 'out';
      state.fromMag = angleWhileHeld(state.t);
      state.t = 0;
    } else {
      state.t += step;
      if (state.t >= duration) {
        state.phase = 'out';
        state.fromMag = angleWhileHeld(duration);
        state.t = 0;
      } else {
        return angleWhileHeld(state.t);
      }
    }
  }

  state.t += step;
  const u = smoothstep01(state.t / RAIL_EASE_S);
  const extra = Math.max(0, state.fromMag - BANK_ANGLE_MAX) * (1 - u);
  if (state.t >= RAIL_EASE_S) {
    state.phase = 'off';
    state.t = 0;
    // Still holding the button does not start another one. Release first.
    state.armed = !button;
    return null;
  }
  return BANK_ANGLE_MAX + extra;
}

/**
 * The lean is leaving this side, through upright or straight into the
 * other way. A button already held is the next turn's rail, so the
 * post-rail lockout does not survive the midpoint.
 */
export function noteRailSideChange(state) {
  state.phase = 'off';
  state.t = 0;
  state.armed = true;
}

/** Path radius as a fraction of a normal full-lean turn. 1 at 55°, 0.8 at 65°. */
export function railRadiusScale(absDeg) {
  if (absDeg <= BANK_ANGLE_MAX) return 1;
  const extra = Math.min(RAIL_BANK_MAX, absDeg) - BANK_ANGLE_MAX;
  return 1 - 0.02 * extra;
}

/**
 * How far the low rail sits above the water. 7 cm through a normal turn,
 * easing to nothing at 60°, then riding on the water.
 */
export function railClearanceM(absDeg, normalClearanceM = 0.07) {
  if (absDeg <= BANK_ANGLE_MAX) return normalClearanceM;
  if (absDeg >= RAIL_TOUCH_DEG) return 0;
  const u = (absDeg - BANK_ANGLE_MAX) / (RAIL_TOUCH_DEG - BANK_ANGLE_MAX);
  return normalClearanceM * (1 - u);
}

/** Wing depth once the lean is past 55°, with the rail clearance above. */
export function railWingDepthM(absDeg, mastM, beamM, normalClearanceM) {
  const a = absDeg * Math.PI / 180;
  return mastM * Math.cos(a) - beamM * Math.sin(a) - railClearanceM(absDeg, normalClearanceM);
}

/** One speed loss while the rail is in the water. 8% at the kiss, 16% fully down. */
export function railDragFraction(absDeg) {
  if (absDeg < RAIL_TOUCH_DEG) return 0;
  const span = RAIL_BANK_MAX - RAIL_TOUCH_DEG;
  const u = Math.min(1, (absDeg - RAIL_TOUCH_DEG) / span);
  return 0.08 + 0.08 * u;
}

export function createRailDrag() {
  return { on: false, speed: 0, t: 0 };
}

/**
 * Ease `speed` down once from the speed at first contact, and hold it
 * there while the rail stays in the water. Leaving the water stops the
 * cap; whatever was lost comes back only by accelerating.
 */
export function stepRailDrag(state, dt, absDeg, speed) {
  if (absDeg < RAIL_TOUCH_DEG) {
    state.on = false;
    return speed;
  }
  if (!state.on) {
    state.on = true;
    state.speed = speed;
    state.t = 0;
  }
  state.t = Math.min(1, state.t + Math.max(0, Number(dt) || 0) / RAIL_EASE_S);
  const target = state.speed * (1 - railDragFraction(absDeg));
  const cap = state.speed + (target - state.speed) * smoothstep01(state.t);
  return Math.min(speed, cap);
}

/**
 * How many times a normal mast sheet the rail throws. Nothing until the
 * rail is on the water. A kiss throws one sheet, and 65° throws 1.75.
 */
export function railSprayGain(absDeg) {
  if (absDeg < RAIL_TOUCH_DEG) return 0;
  const span = RAIL_BANK_MAX - RAIL_TOUCH_DEG;
  const u = Math.min(1, (absDeg - RAIL_TOUCH_DEG) / span);
  return 1 + 0.75 * u;
}

/** Wing-tip wake thickness relative to the mast's slim line. 0.5 at 55°, 1.5 at 65°. */
export function tipWakeScale(absDeg) {
  const u = Math.max(0, Math.min(1, (absDeg - BANK_ANGLE_MAX) / (RAIL_BANK_MAX - BANK_ANGLE_MAX)));
  return 0.5 + u;
}

/** Rail wake thickness relative to the mast's slim line, while the rail is in the water. */
export const RAIL_WAKE_SCALE = 2;

/** Sideways distance, in real metres, from the wing out to the low rail. */
export function railLateralM(absDeg, mastM, beamM) {
  const a = absDeg * Math.PI / 180;
  return mastM * Math.sin(a) + beamM * Math.cos(a);
}
