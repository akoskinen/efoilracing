////////////////////////////////////////////////////////////
// replayShots.js — where the camera is in a replay.
//
//   chase    behind the board, and free to move by hand
//   padlock  follows one rider and keeps another in the picture: close by at
//            the start, 50 m up looking down halfway round, close again at the end
//   buoy     from the buoy the rider comes to next. Halfway to the one after
//            it, a hard cut to that one. To another rider it swings over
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

// Another rider: the camera swings over about this far behind, and it opens its
// lens on the way, since a long one would only show a blur.
const SWING_LAG_S = 0.7;
const SWING_WIDE = 0.5;
const SWING_LIFT = 0.12;       // rises this share of the way when it has to change buoys
const SWING_LIFT_MOST_M = 7;

/**
 * The camera on the buoys. From one buoy to the next is a cut; to another rider
 * it swings, and flies to that rider's buoy when it is another one. Each part of
 * the pose is where it belongs plus what is left of the way there.
 */
export function createBuoyCamera() {
  let s = null;
  const still = () => ({ v: 0, rate: 0 });
  const wide = (farM, off) => {
    const z = Math.log(buoyZoom(farM));
    return z > 0 ? z / (1 + (off / SWING_WIDE) ** 2) : z;
  };
  const downTo = (h, farM) => Math.atan2(h - 0.7, Math.max(0.4, farM));
  return {
    reset() { s = null; },
    /**
     * `rider` and `spot` say who and which buoy, `eye` is the buoy's { x, y } and
     * `at(t)` the rider's. Gives { x, y, heightM, yaw, down, zoom, cut }.
     */
    step({ rider, spot, eye, at, t, dt }) {
      const cut = !s || !(dt > 0) || (s.rider === rider && s.spot !== spot);
      const swap = !cut && s.rider !== rider;
      const old = s;
      if (cut) s = { x: still(), y: still(), up: still(), yaw: still(), down: still(), zoom: still(), trip: 0 };
      else s = { ...old };
      if (swap) {
        s.trip = Math.hypot(old.pose.x - eye.x, old.pose.y - eye.y);
        s.x = { v: old.pose.x - eye.x, rate: old.rate.x };
        s.y = { v: old.pose.y - eye.y, rate: old.rate.y };
        s.up = { v: old.pose.heightM - BUOY_EYE_M, rate: old.rate.heightM };
      }
      for (const k of ['x', 'y', 'up']) glide(s[k], 0, SWING_LAG_S, dt);
      const left = s.trip > 1 ? clamp(Math.hypot(s.x.v, s.y.v) / s.trip, 0, 1) : 0;
      const lift = 4 * left * (1 - left) * Math.min(SWING_LIFT_MOST_M, s.trip * SWING_LIFT);
      const x = eye.x + s.x.v;
      const y = eye.y + s.y.v;
      const heightM = BUOY_EYE_M + s.up.v + lift;
      // As seen from the buoy, also on the way there: flying right over a rider,
      // the camera would spin round.
      const aim = buoyAim(at, eye, t);
      if (swap) {
        // Where the look would have been on the new rider a frame ago. A rider
        // who had finished brings the clock back too.
        const jumped = Math.abs(t - old.t) > 0.5;
        const was = buoyAim(at, eye, jumped ? t : old.t);
        s.yaw = { v: turn(was.yaw, old.pose.yaw), rate: old.rate.yaw - turn(was.yaw, aim.yaw) / dt };
        s.down = { v: old.pose.down - downTo(old.pose.heightM, was.farM), rate: 0 };
        s.zoom = { v: Math.log(old.pose.zoom) - wide(was.farM, s.yaw.v), rate: 0 };
      }
      for (const k of ['yaw', 'down', 'zoom']) glide(s[k], 0, SWING_LAG_S, dt);
      const pose = {
        x, y, heightM,
        yaw: aim.yaw + s.yaw.v,
        down: downTo(heightM, aim.farM) + s.down.v,
        zoom: Math.exp(wide(aim.farM, s.yaw.v) + s.zoom.v),
        cut
      };
      s.rate = cut ? { x: 0, y: 0, heightM: 0, yaw: 0 } : {
        x: (x - old.pose.x) / dt,
        y: (y - old.pose.y) / dt,
        heightM: (heightM - old.pose.heightM) / dt,
        yaw: turn(old.pose.yaw, pose.yaw) / dt
      };
      Object.assign(s, { rider, spot, t, pose });
      return pose;
    }
  };
}
