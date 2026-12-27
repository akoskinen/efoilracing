////////////////////////////////////////////////////////////
// replayShots.js — where the camera is in a replay.
//
//   chase    behind the board, and free to move by hand
//   padlock  follows one rider and keeps another in the picture: close by at
//            the start, 50 m up looking down halfway round, close again at the end
//   buoy     from the buoy the rider comes to next. Halfway to the one after
//            it, a hard cut to that one
//
// Metres and radians, and no drawing: the camera itself is in engine.js.
////////////////////////////////////////////////////////////

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** The views in turn: chase and padlock for each rider, then the buoys. */
export function shotList(riders, { buoys = true } = {}) {
  const list = [];
  for (let i = 0; i < riders; i++) {
    list.push({ view: 'chase', rider: i });
    if (riders > 1) list.push({ view: 'padlock', rider: i });
  }
  // The buoys watch the fastest first.
  if (buoys) list.push({ view: 'buoy', rider: 0 });
  return list;
}

/** The view `dir` places on from this one. */
export function shotAfter(list, view, rider, dir) {
  let at = list.findIndex(s => s.view === view && (view === 'buoy' || s.rider === rider));
  if (at < 0) at = 0;
  return list[(at + dir + list.length) % list.length];
}

/** Whom the padlock keeps in sight: the next faster one, and for the fastest the second. */
export const rivalOf = i => (i > 0 ? i - 1 : 1);

// --- Padlock ---
export const PADLOCK = Object.freeze({
  lowM: 3.5, behindM: 10,        // at the start and the finish
  highM: 50, highBehindM: 22,    // halfway round
  // Next to each other the direction between two boards spins, so it leans on
  // the rider's own heading by this many metres.
  aheadM: 5,
  // The rider stays within this share of the half picture from its middle.
  edge: 0.55
});

/**
 * The camera's place for a rider `u` of the way through the lap (0 to 1), whose
 * rival is (dx, dy) away and counts for `share`. `halfV` is half the angle the
 * lens sees from top to bottom. `az` is the way from the eye to the rider and
 * `down` the look below the horizon.
 */
export function padlockPose(u, heading, dx, dy, share, halfV) {
  const s = Math.sin(Math.PI * clamp(u, 0, 1)) ** 2;
  // By the same share a second, so the zoom looks even.
  const heightM = PADLOCK.lowM * (PADLOCK.highM / PADLOCK.lowM) ** s;
  const behindM = PADLOCK.behindM + (PADLOCK.highBehindM - PADLOCK.behindM) * s;
  const az = Math.atan2(
    dy * share + Math.sin(heading) * PADLOCK.aheadM,
    dx * share + Math.cos(heading) * PADLOCK.aheadM
  );
  const toRider = Math.atan2(heightM, behindM);
  const beyond = Math.max(0, dx * Math.cos(az) + dy * Math.sin(az)) * share;
  const toRival = Math.atan2(heightM, behindM + Math.max(beyond, 8));
  // The two either side of the middle, but the rider never out of the picture.
  const down = Math.max((toRider + toRival) / 2, toRider - PADLOCK.edge * halfV);
  return { az, heightM, behindM, down };
}

/** Follows a target without a jerk, critically damped, about `lagS` behind. `s` is { v, rate }. */
export function glide(s, target, lagS, dt, angle = false) {
  if (!(dt > 0)) return s.v;
  const w = 2 / lagS;
  const e = Math.exp(-w * dt);
  const off = angle ? turn(target, s.v) : s.v - target;
  const c = s.rate + w * off;
  s.v = target + (off + c * dt) * e;
  s.rate = (c - w * (off + c * dt)) * e;
  return s.v;
}

// --- Buoys ---
// Passing a buoy wider than this does not count as coming to it. On a course
// with two lanes the order lists the buoys of both.
const WIDE_M = 15;

/**
 * The buoys a lap comes to: [{ spot, passS, fromS }]. `path` is [{ t, x, y }],
 * `spots` the buoys [{ x, y }] and `order` the course's, as indexes into them.
 * From `fromS`, halfway along the water from the buoy before, the camera is on it.
 */
export function buoyStops(path, spots, order) {
  if (!path || path.length < 2) return [];
  const away = (k, i) => Math.hypot(path[i].x - spots[k].x, path[i].y - spots[k].y);
  const listed = (order || []).filter(k => spots[k]);
  let passes = inOrder(path, listed, away);
  // An order that leaves much of itself out is not the way this lap went: on
  // some courses it only lists the buoys as they were put down.
  if (passes.length < listed.length * 0.75 || !passes.length) {
    const found = nearest(path, spots, away);
    if (found.length > passes.length) passes = found;
  }
  const along = [0];
  for (let i = 1; i < path.length; i++) along.push(along[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  const stops = [];
  for (const p of passes) {
    const last = stops[stops.length - 1];
    if (last && last.spot === p.spot) { last.i = p.i; last.passS = path[p.i].t; continue; }
    let fromS = -Infinity;
    if (last) {
      const half = (along[last.i] + along[p.i]) / 2;
      let i = last.i;
      while (i < p.i && along[i] < half) i++;
      fromS = path[i].t;
    }
    stops.push({ spot: p.spot, i: p.i, passS: path[p.i].t, fromS });
  }
  return stops.map(({ spot, passS, fromS }) => ({ spot, passS, fromS }));
}

// The moments, one after the other, that bring the lap nearest to each buoy of
// the order. Leaving one out costs as much as passing it WIDE_M away.
function inOrder(path, order, away) {
  const n = path.length;
  let best = new Float64Array(n);          // the cost so far, with the last pass at or before i
  const from = [];
  for (const k of order) {
    const next = new Float64Array(n);
    const at = new Int32Array(n);          // where this one was passed, or -1 for left out
    let low = Infinity;
    let lowAt = -1;
    for (let i = 0; i < n; i++) {
      const c = best[i] + away(k, i);
      if (c < low) { low = c; lowAt = i; }
      const out = best[i] + WIDE_M;
      next[i] = Math.min(low, out);
      at[i] = low <= out ? lowAt : -1;
    }
    from.push(at);
    best = next;
  }
  const passes = [];
  let i = n - 1;
  for (let k = order.length - 1; k >= 0; k--) {
    const p = from[k][i];
    if (p < 0) continue;
    passes.unshift({ spot: order[k], i: p });
    i = p;
  }
  return passes;
}

// Without an order to go by: every time the lap comes close to one.
function nearest(path, spots, away) {
  const passes = [];
  spots.forEach((_, k) => {
    let low = null;
    for (let i = 0; i < path.length; i++) {
      const d = away(k, i);
      if (d < WIDE_M) { if (!low || d < low.d) low = { spot: k, i, d }; }
      else if (low && d > WIDE_M * 1.5) { passes.push(low); low = null; }
    }
    if (low) passes.push(low);
  });
  return passes.sort((a, b) => a.i - b.i);
}

/** The stop the camera is at, `t` seconds into the lap. */
export function stopAt(stops, t) {
  let on = stops[0] || null;
  for (const s of stops) if (t >= s.fromS) on = s;
  return on;
}

/** The eye sits just over the tip of the buoy. */
export const BUOY_EYE_M = 1.9;
const AIM_S = [-0.24, -0.12, 0, 0.12, 0.24];

/**
 * The way from the eye to a rider at `t`: { yaw, farM }. A rider going by an
 * arm's length away swings past in a moment. The way they are about to go is
 * known, so the look swings evenly and is never late. `at(t)` gives { x, y }.
 */
export function buoyAim(at, eye, t) {
  const to = s => { const p = at(t + s); return Math.atan2(p.y - eye.y, p.x - eye.x); };
  const mid = to(0);
  let sum = 0;
  let prev = mid;
  let off = 0;
  // Outward from the middle both ways, so a swing of more than half a turn adds up.
  for (const s of AIM_S.filter(s => s > 0)) { const a = to(s); off += turn(prev, a); prev = a; sum += off; }
  prev = mid;
  off = 0;
  for (const s of AIM_S.filter(s => s < 0).reverse()) { const a = to(s); off += turn(prev, a); prev = a; sum += off; }
  const p = at(t);
  return { yaw: mid + sum / AIM_S.length, farM: Math.hypot(p.x - eye.x, p.y - eye.y) };
}

/** How much the buoy's lens magnifies, against the usual one: wide close by, long far off. */
export function buoyZoom(farM) {
  return clamp(0.72 + (farM - 7) / 20, 0.72, 3.2);
}
