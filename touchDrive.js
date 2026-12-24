////////////////////////////////////////////////////////////
// touchDrive.js — two thumbs as a gamepad.
// A finger on the left half is a stick that starts where it lands and steers
// sideways. Pushed on past a full lean it is the rail turn, like the click of a
// gamepad's stick. A finger on the right half is a trigger: full power as it
// lands, less as it slides down, none once it lifts. Both stay where they
// landed, so a place on the glass means one thing for as long as the thumb is
// down.
////////////////////////////////////////////////////////////

/** Sideways slide for a full lean, and downward slide from full to no power. */
export const STEER_REACH_PX = 54;
export const GAS_REACH_PX = 96;
const STEER_REST_PX = 4;
/** How far from the middle the rail turn starts, and how far back it ends. */
export const RAIL_ON_PX = 72;
const RAIL_OFF_PX = 64;
const EDGE_PX = 8;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function createTouchDrive() {
  // `x`, `y` is where the control sits: the stick's middle, the trigger's top.
  let steer = null;
  let gas = null;

  function update(touches, viewW, viewH) {
    const has = side => side && touches.some(t => t.id === side.id);
    if (!has(steer)) steer = null;
    if (!has(gas)) gas = null;
    for (const t of touches) {
      if (t.id === steer?.id) {
        const most = RAIL_ON_PX * steer.k;
        steer.dx = clamp(t.x - steer.x, -most, most);
        steer.rail = Math.abs(steer.dx) >= (steer.rail ? RAIL_OFF_PX : RAIL_ON_PX) * steer.k;
      } else if (t.id === gas?.id) {
        gas.power = 1 - clamp((t.y - gas.y) / gas.reach, 0, 1);
      } else if (t.x < viewW / 2) {
        // Near the edge of the screen there is less room to slide.
        if (!steer) steer = { id: t.id, x: t.x, y: t.y, dx: 0, rail: false, k: clamp((t.x - EDGE_PX) / RAIL_ON_PX, 0.4, 1) };
      } else if (!gas) {
        // Low on the screen there is less room to slide down.
        gas = { id: t.id, x: t.x, y: t.y, reach: clamp(viewH - 14 - t.y, 40, GAS_REACH_PX), power: 1 };
      }
    }
  }

  return {
    /** `touches`: [{ id, x, y }], every finger on the course now. */
    update,
    release() { steer = null; gas = null; },
    /** -1 to 1, right positive. */
    get steer() {
      if (!steer) return 0;
      const past = Math.abs(steer.dx) - STEER_REST_PX;
      const full = STEER_REACH_PX * steer.k - STEER_REST_PX;
      return past > 0 ? Math.sign(steer.dx) * Math.min(1, past / full) : 0;
    },
    /** The thumb is past a full lean. */
    get rail() { return !!steer && steer.rail; },
    get throttle() { return gas ? gas.power : 0; },
    /** Where to draw the controls, or null for a side with no finger. */
    get stickAt() { return steer && { x: steer.x, y: steer.y, dx: steer.dx, reach: STEER_REACH_PX * steer.k, rail: steer.rail }; },
    get gasAt() { return gas && { x: gas.x, y: gas.y, reach: gas.reach, power: gas.power }; }
  };
}
