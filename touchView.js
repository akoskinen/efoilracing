////////////////////////////////////////////////////////////
// touchView.js — the fingers that move the camera.
//
// One finger swipes round the board, two swipe and pinch at once, two quick
// taps ask for the usual view back. Any finger may land or lift halfway: only
// what each one moves counts, so the picture never jumps. The moves come out
// eased, so a run filmed off the screen is smooth.
////////////////////////////////////////////////////////////

const EASE_S = 0.07;
/** A finger that moved less than this has tapped. */
const TAP_PX = 10;
const TAP_MS = 250;
const TWO_TAPS_MS = 320;
const TWO_TAPS_PX = 60;

export function createTouchView() {
  let last = [];
  let start = null;    // the first finger of a gesture, while it may be a tap
  let tapped = null;
  const left = { x: 0, y: 0, zoom: 0 };

  const middle = f => ({ x: f.reduce((s, t) => s + t.x, 0) / f.length, y: f.reduce((s, t) => s + t.y, 0) / f.length });
  const spread = f => Math.max(20, Math.hypot(f[0].x - f[1].x, f[0].y - f[1].y));

  /** Takes the camera's fingers now. True on the second of two quick taps. */
  function update(fingers, ms) {
    const now = fingers.filter(t => last.some(l => l.id === t.id));
    const was = now.map(t => last.find(l => l.id === t.id));
    let twice = false;
    if (fingers.length > 1) start = null;
    else if (fingers.length && !last.length) start = { ...fingers[0], ms, moved: false };
    if (start && now.length && Math.hypot(now[0].x - start.x, now[0].y - start.y) > TAP_PX) start.moved = true;
    if (now.length && !(start && !start.moved)) {
      const a = middle(was);
      const b = middle(now);
      left.x += b.x - a.x;
      left.y += b.y - a.y;
      if (now.length > 1) left.zoom += Math.log(spread(now) / spread(was));
    }
    if (!fingers.length && last.length) {
      if (start && !start.moved && ms - start.ms < TAP_MS) {
        twice = !!tapped && start.ms - tapped.ms < TWO_TAPS_MS &&
          Math.hypot(start.x - tapped.x, start.y - tapped.y) < TWO_TAPS_PX;
        tapped = twice ? null : { x: start.x, y: start.y, ms };
      } else tapped = null;
      start = null;
    }
    last = fingers.map(t => ({ ...t }));
    return twice;
  }

  return {
    update,
    /** A swipe (px) and a zoom (e-folds) that no finger on the glass made. */
    push(x, y, zoom) {
      left.x += x;
      left.y += y;
      left.zoom += zoom;
    },
    /** How much of the swipe (px) and pinch (e-folds) to show this frame, or null. */
    step(dt) {
      if (!left.x && !left.y && !left.zoom) return null;
      const a = 1 - Math.exp(-dt / EASE_S);
      const out = {};
      for (const key of ['x', 'y', 'zoom']) {
        out[key] = left[key] * a;
        left[key] -= out[key];
        if (Math.abs(left[key]) < (key === 'zoom' ? 1e-4 : 0.02)) left[key] = 0;
      }
      return out;
    },
    stop() { left.x = left.y = left.zoom = 0; },
    get fingers() { return last.length; },
    get turning() { return left.x !== 0; }
  };
}
