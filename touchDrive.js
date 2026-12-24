////////////////////////////////////////////////////////////
// touchDrive.js — two thumbs as a gamepad.
// A finger on the left half is a stick that starts where it lands and steers
// sideways. A finger on the right half is a trigger: full power as it lands,
// less as it slides down, none once it lifts. The trigger stays where it
// landed, so a place on the glass is one power for as long as the thumb is down.
////////////////////////////////////////////////////////////

/** Sideways slide for a full lean, and downward slide from full to no power. */
export const STEER_REACH_PX = 54;
export const GAS_REACH_PX = 96;
const STEER_REST_PX = 4;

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
        steer.dx = t.x - steer.x;
        // Past the end the stick comes along, so turning back answers at once.
        const over = steer.dx - clamp(steer.dx, -STEER_REACH_PX, STEER_REACH_PX);
        steer.x += over;
        steer.dx -= over;
      } else if (t.id === gas?.id) {
        gas.power = 1 - clamp((t.y - gas.y) / gas.reach, 0, 1);
      } else if (t.x < viewW / 2) {
        if (!steer) steer = { id: t.id, x: t.x, y: t.y, dx: 0 };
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
      return past > 0 ? Math.sign(steer.dx) * past / (STEER_REACH_PX - STEER_REST_PX) : 0;
    },
    get throttle() { return gas ? gas.power : 0; },
    /** Where to draw the controls, or null for a side with no finger. */
    get stickAt() { return steer && { x: steer.x, y: steer.y, dx: steer.dx }; },
    get gasAt() { return gas && { x: gas.x, y: gas.y, reach: gas.reach, power: gas.power }; }
  };
}
