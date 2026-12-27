// ghostPose.js
//
// GPX and CSV logs give a ghost its position, time and speed, but no lean and
// no ride height, so it used to ride flat through every turn and snap on and
// off the foil. This fills both in from the line itself, with the sim's own
// rider model, so an imported ghost rides the way the sim would ride it:
//
//   - Lean: how fast the ghost's heading turns at each moment, measured from
//     its positions, gives a yaw rate. The sim turns the board at a yaw rate
//     set by speed and lean (`yawRateAt`), so solving that backwards gives the
//     lean the sim's rider would need for the same turn at the same speed.
//     GPS jitters a metre or two, so the turn is smoothed over a fraction of
//     a second, and the lean then changes no faster than a rider rolls.
//   - Ride height: below the lift-off speed the board settles into the water,
//     above it the board rises, eased with the same times as the rider's
//     board (`takeoffS`, `touchdownS`), so the hull wake comes and goes the
//     same way.
//
// A log with no usable speed gets it from its positions first.
// Only what a ghost lacks is filled in: a lap recorded in the sim keeps its
// own lean and height. Nothing here is saved; it is worked out when a ghost
// is first played.

const TAU = Math.PI * 2;

// Heading from the positions this far either side of a frame (seconds).
const HEADING_SPAN_S = 0.35;
// Yaw rate from the headings this far either side (seconds).
const YAW_SPAN_S = 0.3;
// Smoothing of the yaw rate before solving for lean (Gaussian sigma, seconds).
const YAW_SMOOTH_S = 0.3;
// Below this the heading means little; the board sits upright.
const LEAN_MIN_KMH = 4;

function finite(v) {
  return Number.isFinite(Number(v));
}

/** Index of the last frame at or before time `t` (frames sorted by time). */
function indexAt(frames, t) {
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (frames[mid].time <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function positionAt(frames, t) {
  const n = frames.length;
  if (t <= frames[0].time) return frames[0];
  if (t >= frames[n - 1].time) return frames[n - 1];
  const i = indexAt(frames, t);
  const a = frames[i];
  const b = frames[Math.min(n - 1, i + 1)];
  const u = (t - a.time) / ((b.time - a.time) || 1);
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
}

function gaussianSmooth(times, values, sigma) {
  const n = values.length;
  const out = new Array(n);
  let lo = 0;
  for (let i = 0; i < n; i++) {
    const t = times[i];
    while (times[lo] < t - 3 * sigma) lo++;
    let sum = 0;
    let wsum = 0;
    for (let j = lo; j < n && times[j] <= t + 3 * sigma; j++) {
      const d = (times[j] - t) / sigma;
      const w = Math.exp(-0.5 * d * d);
      sum += values[j] * w;
      wsum += w;
    }
    out[i] = wsum > 0 ? sum / wsum : values[i];
  }
  return out;
}

/**
 * The way the board moves at frame `i`, radians in track metres, from the path
 * for half a metre or more round it. Null for a board that never moved. A
 * lap's own heading is no use here: it is the way the course lay on the map
 * the day it was ridden.
 */
export function pathHeading(frames, i) {
  let a = i;
  let b = i;
  while (a > 0 || b < frames.length - 1) {
    if (a > 0) a--;
    if (b < frames.length - 1) b++;
    const dx = frames[b].x - frames[a].x;
    const dy = frames[b].y - frames[a].y;
    if (Math.hypot(dx, dy) >= 0.5) return Math.atan2(dy, dx);
  }
  return null;
}

/** Heading (radians, track metres, unwrapped) at every frame. */
export function frameHeadings(frames) {
  const out = new Array(frames.length);
  let last = 0;
  for (let i = 0; i < frames.length; i++) {
    const t = frames[i].time;
    const a = positionAt(frames, t - HEADING_SPAN_S);
    const b = positionAt(frames, t + HEADING_SPAN_S);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    let h = Math.hypot(dx, dy) > 0.15 ? Math.atan2(dy, dx) : (i ? out[i - 1] : 0);
    if (i) {
      while (h - last > Math.PI) h -= TAU;
      while (h - last < -Math.PI) h += TAU;
    }
    out[i] = h;
    last = h;
  }
  return out;
}

/** Yaw rate (radians a second, track metres, + is counter-clockwise) at every frame. */
export function frameYawRates(frames) {
  const times = frames.map(f => f.time);
  const headings = frameHeadings(frames);
  const n = frames.length;
  const raw = new Array(n);
  for (let i = 0; i < n; i++) {
    const j = indexAt(frames, times[i] - YAW_SPAN_S);
    let k = indexAt(frames, times[i] + YAW_SPAN_S);
    if (k < n - 1 && times[k] < times[i] + YAW_SPAN_S) k++;
    const dt = times[k] - times[j];
    raw[i] = dt > 0 ? (headings[k] - headings[j]) / dt : 0;
  }
  return gaussianSmooth(times, raw, YAW_SMOOTH_S);
}

/** The lean (0..maxLeanDeg) whose yaw rate at this speed matches `yaw` (rad/s, ≥ 0). */
export function leanForYawRate(yaw, kmh, yawRateAt, maxLeanDeg) {
  if (!(yaw > 0) || !(kmh > 0)) return 0;
  if (yaw >= yawRateAt(kmh, maxLeanDeg)) return maxLeanDeg;
  let lo = 0;
  let hi = maxLeanDeg;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (yawRateAt(kmh, mid) < yaw) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Limit how fast a series may change (units a second), centred in time: the
 * average of a pass forward (which lags a change) and a pass backward (which
 * leads it), so a roll is spread evenly round the moment the turn changes,
 * the way a rider starts leaning just before the turn.
 */
export function limitRate(times, values, maxPerS) {
  const n = values.length;
  const fwd = values.slice();
  for (let i = 1; i < n; i++) {
    const step = maxPerS * (times[i] - times[i - 1]);
    fwd[i] = Math.max(fwd[i - 1] - step, Math.min(fwd[i - 1] + step, fwd[i]));
  }
  const back = values.slice();
  for (let i = n - 2; i >= 0; i--) {
    const step = maxPerS * (times[i + 1] - times[i]);
    back[i] = Math.max(back[i + 1] - step, Math.min(back[i + 1] + step, back[i]));
  }
  return fwd.map((v, i) => (v + back[i]) / 2);
}

// Speed from the positions, over a fraction of a second either side.
const SPEED_SPAN_S = 0.25;
function positionSpeedKmh(frames, t) {
  const a = positionAt(frames, t - SPEED_SPAN_S);
  const b = positionAt(frames, t + SPEED_SPAN_S);
  const ta = Math.max(frames[0].time, t - SPEED_SPAN_S);
  const tb = Math.min(frames[frames.length - 1].time, t + SPEED_SPAN_S);
  return tb > ta ? Math.hypot(b.x - a.x, b.y - a.y) / (tb - ta) * 3.6 : 0;
}

function pathLengthM(frames) {
  let d = 0;
  for (let i = 1; i < frames.length; i++) d += Math.hypot(frames[i].x - frames[i - 1].x, frames[i].y - frames[i - 1].y);
  return d;
}

function frameSpeeds(frames) {
  return frames.map(f => (finite(f.speedKmh) ? Number(f.speedKmh) : positionSpeedKmh(frames, f.time)));
}

/**
 * Fill in the speed, lean and ride height a ghost's frames lack, in place.
 *
 * opts.yawRateAt(kmh, leanDeg) → rad/s   the sim's turn rate (sign-free)
 * opts.maxLeanDeg                        deepest lean the rider can reach
 * opts.rollDps                           fastest roll (degrees a second)
 * opts.turnSign                          +1 if a counter-clockwise turn in track
 *                                        metres is a positive lean, else -1
 * opts.liftKmh, opts.liftM               lift-off speed and ride height
 * opts.takeoffS, opts.touchdownS         how long the board takes to rise and settle
 *
 * Returns which of the three it filled in.
 */
export function inferGhostPose(frames, opts) {
  const done = { speed: false, lean: false, lift: false };
  if (!Array.isArray(frames) || frames.length < 3) return done;
  // Some logs (RaceChrono's CSV, say) keep speed in a column the importer
  // doesn't read, so every frame says 0 km/h while the ghost moves. Then the
  // positions give the speed.
  const needSpeed = !frames.some(f => Number(f.speedKmh) > 0.5) && pathLengthM(frames) > 15;
  const needLean = !frames.some(f => finite(f.leanDeg));
  const needLift = !frames.some(f => finite(f.liftM));
  if (!needSpeed && !needLean && !needLift) return done;
  const times = frames.map(f => f.time);
  if (needSpeed) {
    const kmh = frames.map(f => positionSpeedKmh(frames, f.time));
    for (let i = 0; i < frames.length; i++) frames[i].speedKmh = Math.round(kmh[i] * 10) / 10;
    done.speed = true;
  }
  const speeds = frameSpeeds(frames);

  if (needLean) {
    const yaw = frameYawRates(frames);
    const target = yaw.map((w, i) => {
      if (speeds[i] < LEAN_MIN_KMH) return 0;
      const lean = leanForYawRate(Math.abs(w), speeds[i], opts.yawRateAt, opts.maxLeanDeg);
      return lean * Math.sign(w) * (opts.turnSign || 1);
    });
    const lean = limitRate(times, target, opts.rollDps);
    for (let i = 0; i < frames.length; i++) frames[i].leanDeg = Math.round(lean[i] * 10) / 10;
    done.lean = true;
  }

  if (needLift) {
    // Same easing as the rider's board: smootherstep of a 0..1 clock that
    // runs up above the lift-off speed and down below it.
    let k = speeds[0] > opts.liftKmh ? 1 : 0;
    for (let i = 0; i < frames.length; i++) {
      if (i) {
        const dt = Math.max(0, times[i] - times[i - 1]);
        const up = speeds[i] > opts.liftKmh;
        const step = dt / (up ? opts.takeoffS : opts.touchdownS);
        k = Math.max(0, Math.min(1, k + (up ? step : -step)));
      }
      frames[i].liftM = Math.round(opts.liftM * k * k * k * (k * (k * 6 - 15) + 10) * 1000) / 1000;
    }
    done.lift = true;
  }
  return done;
}
