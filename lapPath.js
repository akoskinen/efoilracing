////////////////////////////////////////////////////////////
// lapPath.js — a recorded lap as one smooth ride.
//
// A lap is stored as points: a few a second for one saved on the leaderboard,
// sixty for the one just ridden, ten to twenty from a GPS. Played straight
// from those the board changed its pace at every point, and the camera behind
// it jerked. Three things made it worse:
//
//   - Points are not evenly spread, and an older saved lap has a hole of up to
//     a few seconds just before the finish.
//   - When the computer hung for a moment during the lap, the clock ran on and
//     the board did not, so it seems to stop there.
//   - The curve between two points knew where they are, not when.
//
// So a lap is prepared once, when it is first played: holes are filled, the
// time of each point is evened out so the board goes as fast as its own speed
// says, and one curve is laid through all of it whose speed and direction
// never jump. The start and the finish keep their times and places.
////////////////////////////////////////////////////////////

import { pathHeading } from './ghostPose.js';

// A step this many times the usual one is a hole.
const HOLE = 2.5;
// The clock is right over this long. Within it, distance and speed say more.
const CLOCK_S = 1;
// Slower than this (m/s) the speed says little about how long a step took.
const SLOW_MS = 2;
// With points further apart than this (a phone's GPS) the clock is all there is.
const SPARSE_S = 0.6;
// Points closer than this are averaged a little, since they are rounded to 1 cm.
const DENSE_S = 0.1;
const DENSE_SMOOTH_S = 0.05;
const END_S = 0.18;
// Slower than this (m/s) the board keeps the direction of the path round it.
const STILL_MS = [0.3, 1.2];

const FIELDS = ['speedKmh', 'leanDeg', 'liftM', 'rideM', 'pitchDeg', 'power'];

const num = v => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const mix = (a, b, t) => a + (b - a) * t;
const turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Index of the last time at or before `t`, never the very last one. */
function spanAt(times, t) {
  let lo = 0;
  let hi = times.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Cubic between two values with their slopes; `s` is 0..1 and `h` the step. */
function hermite(a, b, ma, mb, h, s) {
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * a + (s3 - 2 * s2 + s) * h * ma + (3 * s2 - 2 * s3) * b + (s3 - s2) * h * mb;
}
function hermiteSlope(a, b, ma, mb, h, s) {
  const s2 = s * s;
  return (6 * s2 - 6 * s) * (a - b) / h + (3 * s2 - 4 * s + 1) * ma + (3 * s2 - 2 * s) * mb;
}

/** The slopes of the smoothest curve through the points (a cubic spline). */
function splineSlopes(t, v) {
  const n = v.length;
  if (n === 2) return [0, 1].map(() => (v[1] - v[0]) / (t[1] - t[0]));
  const up = new Float64Array(n);
  const m = new Float64Array(n);
  const step = i => t[i + 1] - t[i];
  const rise = i => (v[i + 1] - v[i]) / step(i);
  // Each end leaves with no bend of its own.
  up[0] = 0.5;
  m[0] = 1.5 * rise(0);
  for (let i = 1; i < n; i++) {
    const end = i === n - 1;
    const a = end ? 1 : step(i);
    const c = end ? 0 : step(i - 1);
    const r = end ? 3 * rise(i - 1) : 3 * (step(i) * rise(i - 1) + step(i - 1) * rise(i));
    const w = 2 * (a + c) - a * up[i - 1];
    up[i] = c / w;
    m[i] = (r - a * m[i - 1]) / w;
  }
  for (let i = n - 2; i >= 0; i--) m[i] -= up[i] * m[i + 1];
  return m;
}

/** Slopes that never carry a value past the ones recorded either side. */
function easySlopes(t, v) {
  const n = v.length;
  const m = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const h0 = t[i] - t[i - 1];
    const h1 = t[i + 1] - t[i];
    const a = (v[i] - v[i - 1]) / h0;
    const b = (v[i + 1] - v[i]) / h1;
    if (a * b > 0) m[i] = 3 * (h0 + h1) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
  }
  return m;
}

/** What the lap points at each end, from its own stored headings, or null. */
function endHeadings(frames) {
  // A lap's stored heading is an angle on the screen where it was ridden, which
  // is the path's direction turned, or turned and mirrored. The rest of
  // the lap says by how much.
  const last = frames.length - 1;
  if (last < 8 || frames.some(f => num(f.heading) == null)) return null;
  for (const flip of [1, -1]) {
    let c = 0;
    let s = 0;
    let n = 0;
    for (let i = 1; i < last - 1; i += Math.max(1, last >> 6)) {
      const a = frames[i - 1];
      const b = frames[i + 1];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 0.5) continue;
      const off = Math.atan2(b.y - a.y, b.x - a.x) - flip * frames[i].heading;
      c += Math.cos(off);
      s += Math.sin(off);
      n++;
    }
    if (n > 5 && Math.hypot(c, s) > 0.98 * n) return i => flip * frames[i].heading + Math.atan2(s, c);
  }
  return null;
}

/** Fill the steps that are far longer than the others. */
function fillHoles(frames) {
  const steps = frames.slice(1).map((f, i) => f.time - frames[i].time);
  const usual = steps.slice().sort((a, b) => a - b)[steps.length >> 1];
  if (!steps.some(d => d > HOLE * usual) || usual > SPARSE_S) return frames;
  const says = endHeadings(frames);
  const last = frames.length - 1;
  // How the board moves at a point: as its speed says, along the path on the
  // side away from the hole.
  const moves = (i, side, chord) => {
    const j = i + side;
    const o = frames[j];
    const near = o && Math.abs(o.time - frames[i].time) < HOLE * usual;
    const to = says ? says(i) : near ? Math.atan2((o.y - frames[i].y) * side, (o.x - frames[i].x) * side) : chord;
    const ms = num(frames[i].speedKmh) / 3.6;
    return [Math.cos(to) * ms, Math.sin(to) * ms];
  };
  const out = [];
  frames.forEach((a, i) => {
    out.push(a);
    const b = frames[i + 1];
    const long = i < last ? b.time - a.time : 0;
    const far = i < last ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
    if (long <= HOLE * usual || far < 0.5) return;
    const chord = Math.atan2(b.y - a.y, b.x - a.x);
    let va = moves(i, -1, chord);
    let vb = moves(i + 1, 1, chord);
    // The board stood still for part of it, or its speed is not known.
    const said = (Math.hypot(...va) + Math.hypot(...vb)) / 2 * long;
    if (!(said > 0.7 * far && said < 1.6 * far)) va = vb = [(b.x - a.x) / long, (b.y - a.y) / long];
    const n = Math.min(200, Math.round(long / usual));
    for (let k = 1; k < n; k++) {
      const s = k / n;
      const f = { ...a, time: a.time + long * s, heading: a.heading == null ? undefined : a.heading + turn(a.heading, b.heading ?? a.heading) * s };
      f.x = hermite(a.x, b.x, va[0], vb[0], long, s);
      f.y = hermite(a.y, b.y, va[1], vb[1], long, s);
      for (const key of FIELDS) if (num(a[key]) != null && num(b[key]) != null) f[key] = mix(num(a[key]), num(b[key]), s);
      out.push(f);
    }
  });
  return out;
}

/** The time of each point, evened out by the distance to the next and the speed. */
function evenTimes(pts) {
  const n = pts.length;
  const clock = pts.map(p => p.time);
  if (clock[n - 1] - clock[0] > (n - 1) * SPARSE_S || pts.some(p => num(p.speedKmh) == null)) return clock;
  const ridden = [clock[0]];
  for (let i = 1; i < n; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const v = (num(a.speedKmh) + num(b.speedKmh)) / 7.2;
    const wait = b.time - a.time;
    const took = Math.hypot(b.x - a.x, b.y - a.y) / v;
    // A speed that has nothing to do with the way covered is not to be trusted.
    ridden.push(ridden[i - 1] + (v > SLOW_MS && took < 3 * wait ? took : wait));
  }
  const off = clock.map((t, i) => t - ridden[i]);
  const out = [];
  let lo = 0;
  for (let i = 0; i < n; i++) {
    // Narrower towards the ends, which stay where they are.
    const room = Math.min(clock[i] - clock[0], clock[n - 1] - clock[i]);
    const wide = Math.min(CLOCK_S, room / 2.5);
    if (!(wide > 1e-3)) { out.push(clock[i]); continue; }
    while (clock[lo] < clock[i] - 2.5 * CLOCK_S) lo++;
    let sum = 0;
    let all = 0;
    for (let j = lo; j < n && clock[j] <= clock[i] + 2.5 * wide; j++) {
      const d = (clock[j] - clock[i]) / wide;
      if (d < -2.5) continue;
      // Each counts for the time it stands for.
      const w = Math.exp(-0.5 * d * d) * ((clock[Math.min(n - 1, j + 1)] - clock[Math.max(0, j - 1)]) / 2);
      sum += w * off[j];
      all += w;
    }
    out.push(ridden[i] + sum / all);
  }
  // Never back, whatever the points say.
  for (let i = 1; i < n; i++) if (!(out[i] > out[i - 1] + 1e-4)) return clock;
  return out;
}

/**
 * A GPS lap starts and ends at the exact crossing of the line, a few centimetres
 * beside its averaged points. Room for the curve to get there without a twitch.
 */
function clearEnds(pts) {
  const a = pts[0].time;
  const b = pts[pts.length - 1].time;
  if ((b - a) / (pts.length - 1) > DENSE_S || b - a < 2) return pts;
  return pts.filter((p, i) => i === 0 || i === pts.length - 1 || (p.time > a + END_S && p.time < b - END_S));
}

/** Take the rounding out of points that lie close together. */
function settle(t, v) {
  const n = v.length;
  if ((t[n - 1] - t[0]) / (n - 1) > DENSE_S) return v;
  const out = v.slice();
  let lo = 0;
  for (let i = 1; i < n - 1; i++) {
    // As far to one side as to the other, so nothing is pulled along.
    const reach = Math.min(3 * DENSE_SMOOTH_S, t[i] - t[0], t[n - 1] - t[i]) + 1e-6;
    while (t[lo] < t[i] - 3 * DENSE_SMOOTH_S - 1e-6) lo++;
    let w0 = 0;
    let w1 = 0;
    let w2 = 0;
    let s0 = 0;
    let s1 = 0;
    for (let j = lo; j < n && t[j] <= t[i] + reach; j++) {
      const d = t[j] - t[i];
      if (d < -reach) continue;
      const w = Math.exp(-0.5 * (d / DENSE_SMOOTH_S) ** 2);
      w0 += w;
      w1 += w * d;
      w2 += w * d * d;
      s0 += w * v[j];
      s1 += w * d * v[j];
    }
    const det = w0 * w2 - w1 * w1;
    if (det > 1e-12) out[i] = (s0 * w2 - s1 * w1) / det;
  }
  return out;
}

/**
 * Prepare a lap's frames { time, x, y, speedKmh, ... } (metres, in order of time).
 * Returns { at(t) } giving the board at any moment, its `heading` the way it
 * goes (radians, track metres) or null for a lap that never moves, or null
 * for a lap with fewer than two moments.
 */
export function lapPath(frames) {
  let pts = [];
  for (const f of frames || []) {
    if (num(f.x) == null || num(f.y) == null || num(f.time) == null) continue;
    if (!pts.length || f.time > pts[pts.length - 1].time + 1e-3) pts.push(f);
  }
  if (pts.length < 2) return null;
  pts = clearEnds(fillHoles(pts));
  const t = evenTimes(pts);
  const x = settle(t, pts.map(p => num(p.x)));
  const y = settle(t, pts.map(p => num(p.y)));
  const mx = splineSlopes(t, x);
  const my = splineSlopes(t, y);
  const values = {};
  for (const key of FIELDS) {
    const v = pts.map(p => num(p[key]));
    if (v.every(k => k != null)) values[key] = { v, m: easySlopes(t, v) };
  }
  const round = new Map();
  const wayRound = i => {
    if (!round.has(i)) round.set(i, pathHeading(pts, i));
    return round.get(i);
  };

  function at(when) {
    const time = Math.max(t[0], Math.min(t[t.length - 1], when));
    const i = spanAt(t, time);
    const h = t[i + 1] - t[i];
    const s = (time - t[i]) / h;
    const vx = hermiteSlope(x[i], x[i + 1], mx[i], mx[i + 1], h, s);
    const vy = hermiteSlope(y[i], y[i + 1], my[i], my[i + 1], h, s);
    const ms = Math.hypot(vx, vy);
    let heading = Math.atan2(vy, vx);
    // Hardly moving, the points only jitter: go by the path further round.
    const sure = Math.max(0, Math.min(1, (ms - STILL_MS[0]) / (STILL_MS[1] - STILL_MS[0])));
    if (sure < 1) {
      const a = wayRound(i);
      const b = wayRound(i + 1);
      if (a == null || b == null) heading = null;
      else {
        const slow = a + turn(a, b) * s;
        heading = slow + turn(slow, heading) * sure;
      }
    }
    const out = {
      time: when,
      x: hermite(x[i], x[i + 1], mx[i], mx[i + 1], h, s),
      y: hermite(y[i], y[i + 1], my[i], my[i + 1], h, s),
      heading
    };
    for (const key of FIELDS) {
      const f = values[key];
      if (f) out[key] = hermite(f.v[i], f.v[i + 1], f.m[i], f.m[i + 1], h, s);
      else {
        // Recorded at some points only: hold whichever side has it.
        const a = num(pts[i][key]);
        const b = num(pts[i + 1][key]);
        out[key] = a == null ? b ?? undefined : b == null ? a : mix(a, b, s);
      }
    }
    return out;
  }
  return { at, startS: t[0], endS: t[t.length - 1] };
}
