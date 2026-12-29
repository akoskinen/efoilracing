////////////////////////////////////////////////////////////
// mouseView.js — a trackpad or a mouse as fingers on the camera.
//
// Two fingers on a trackpad (or one on a Magic Mouse) swipe round the board,
// a pinch zooms. A mouse drags round the board and its wheel zooms. What
// comes out is a swipe in px and a zoom in e-folds, for touchView.js.
////////////////////////////////////////////////////////////

/** A trackpad swipe goes on after the fingers lift, so it is worth less than a finger's. */
const SWIPE = 0.55;
/** A hand moves a mouse further than a thumb moves on glass. */
const DRAG = 0.7;
const PINCH_PER_PX = 0.01;
const WHEEL_PER_PX = 0.0024;
const NOTCH = [0.08, 0.2];
/** Wheel events closer together than this are one gesture. */
export const GESTURE_MS = 250;

// A mouse wheel turns in notches. Browsers show them in different ways: in
// lines, as 120ths of a notch, or as px that are no whole number.
function isNotch(e) {
  if (e.deltaMode) return true;
  if (e.deltaX || !e.deltaY) return false;
  const ticks = e.wheelDeltaY;
  if (ticks && Math.abs(ticks + 3 * e.deltaY) > 1 && ticks % 120 === 0) return true;
  return !Number.isInteger(e.deltaY * 4) || Math.abs(e.deltaY) % 40 === 0;
}

const within = (v, [lo, hi]) => Math.sign(v) * Math.max(lo, Math.min(hi, Math.abs(v)));

export function createMouseView() {
  let mouseWheel = false;   // what this gesture comes from, settled by its first event
  let lastMs = -Infinity;
  let scale = 0;            // Safari's own pinch, while it runs

  return {
    /** A wheel event as { x, y, zoom }. */
    wheel(e, ms) {
      if (ms - lastMs > GESTURE_MS) mouseWheel = isNotch(e);
      else if (e.deltaX && !e.deltaMode) mouseWheel = false;
      lastMs = ms;
      const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      const dx = e.deltaX * px;
      const dy = e.deltaY * px;
      // Browsers tell a pinch as a wheel with Ctrl. Safari may tell it twice.
      if (e.ctrlKey) return { x: 0, y: 0, zoom: scale ? 0 : -Math.max(-25, Math.min(25, dy)) * PINCH_PER_PX };
      if (mouseWheel) return { x: 0, y: 0, zoom: dy ? -within(dy * WHEEL_PER_PX, NOTCH) : 0 };
      // For a Magic Mouse, which can't pinch.
      if (e.altKey || e.metaKey) return { x: 0, y: 0, zoom: -Math.max(-60, Math.min(60, dy)) * WHEEL_PER_PX * 2 };
      return { x: -dx * SWIPE, y: -dy * SWIPE, zoom: 0 };
    },
    pinchStart(ms) { scale = 1; lastMs = ms; },
    /** Safari's pinch: how much it has zoomed since the last event. */
    pinch(to, ms) {
      if (!scale || !(to > 0)) return 0;
      const zoom = Math.log(to / scale);
      scale = to;
      lastMs = ms;
      return zoom;
    },
    pinchEnd() { scale = 0; },
    /** The mouse, held down, as the one finger on the glass. */
    finger: e => ({ id: 'mouse', x: e.clientX * DRAG, y: e.clientY * DRAG }),
    /** Whether a swipe, a pinch or a turn of the wheel is still going on. */
    busy: ms => scale > 0 || ms - lastMs < GESTURE_MS
  };
}
