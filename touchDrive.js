////////////////////////////////////////////////////////////
// touchDrive.js — one thumb as a gamepad.
//
// The control has a fixed place on the glass (Antti, 25 December 2026): up is
// power, sideways is lean, and past the full lean lies the rail turn. So each
// spot always means the same. Lifting the thumb lets go of everything. All
// other fingers belong to the camera (touchView.js).
////////////////////////////////////////////////////////////

/** From the middle to the arrow of a full lean, and to the one of the rail turn. */
export const LEAN_PX = 90;
export const RAIL_PX = 141;
/** Where the rail turn starts on the way out, and ends on the way back. */
export const RAIL_ON_PX = 118;
const RAIL_OFF_PX = 106;
/** Straight ahead is this wide to each side, so it is easy to find. */
export const REST_PX = 8;
/** From no power up to full. */
export const POWER_PX = 132;
const EDGE_PX = 19;
/** The circle stays this far down, so its numbers keep clear of the height gauge. */
const HIGHEST_PX = 190;
/** A thumb landing this far over the full power line still takes the control. */
const ZONE_OVER_PX = 80;
/** On a tablet, held by its sides, a thumb reaches about this far in. */
const REACH_PX = 210;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Where the control sits. A phone held upright has it in the middle at the
 * bottom. Anything wider has it at the bottom of the right half, which leaves
 * the left half to the camera.
 */
export function driveLayout(w, h) {
  const upright = w < h && w < 600;
  const tablet = Math.min(w, h) >= 600;
  const x = upright ? w / 2 : w - (tablet ? Math.min(w / 4, REACH_PX) : w / 4);
  const bottom = h - (upright ? 74 : tablet ? 90 : 50);
  const top = bottom - Math.min(POWER_PX, h * 0.36);
  return {
    x, top, bottom,
    // A narrow screen has less room to slide.
    k: Math.min(1, (Math.min(x, w - x) - EDGE_PX) / RAIL_PX),
    zone: { x: upright ? 0 : w / 2, y: top - ZONE_OVER_PX }
  };
}

export function createTouchDrive() {
  let thumb = null;   // { id, steer, power, rail, x, y }: x, y is where the circle is
  let known = new Set();

  function read(t, L) {
    const dx = (t.x - L.x) / L.k;
    const far = Math.abs(dx);
    thumb.steer = Math.sign(dx) * clamp((far - REST_PX) / (LEAN_PX - REST_PX), 0, 1);
    thumb.rail = far >= (thumb.rail ? RAIL_OFF_PX : RAIL_ON_PX);
    // A thumb swings in an arc, so there is room over the full power line.
    thumb.power = clamp((L.bottom - t.y) / (L.bottom - L.top), 0, 1);
    thumb.x = L.x + clamp(dx, -RAIL_PX, RAIL_PX) * L.k;
    thumb.y = clamp(t.y, HIGHEST_PX, L.bottom);
  }

  /**
   * `touches`: [{ id, x, y }], every finger on the course now. `layout` is
   * null while there is nothing to steer. Returns the fingers left over.
   */
  function update(touches, layout) {
    if (!layout || !touches.some(t => t.id === thumb?.id)) thumb = null;
    if (layout && !thumb) {
      const t = touches.find(t => !known.has(t.id) && t.x >= layout.zone.x && t.y >= layout.zone.y);
      if (t) thumb = { id: t.id, rail: false };
    }
    known = new Set(touches.map(t => t.id));
    if (thumb) read(touches.find(t => t.id === thumb.id), layout);
    return touches.filter(t => t.id !== thumb?.id);
  }

  return {
    update,
    release() { thumb = null; },
    /** -1 to 1, right positive. */
    get steer() { return thumb ? thumb.steer : 0; },
    get rail() { return !!thumb && thumb.rail; },
    get throttle() { return thumb ? thumb.power : 0; },
    /** Where to draw the circle, or null with no thumb on it. */
    get at() { return thumb && { x: thumb.x, y: thumb.y }; }
  };
}
