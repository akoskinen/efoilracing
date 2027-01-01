////////////////////////////////////////////////////////////
// realLaps.js — laps ridden on the water, from the eFoil Racing app.
//
// Piet's server lists the approved laps of each official course and serves
// every lap as a ghost. No login and no key. His rules (docs/ROADMAP.md, "Real
// laps from the app"):
//   - Never store what is read here, and never copy it to our own board
//     (cloud.js). Ask again each time the board opens or a lap is raced, so a
//     withdrawn lap is gone at once.
//   - Show the rider's name exactly as given, and always as a real lap.
//
// A layout there has its own frame: metres east and north of buoy 1. Our
// copies of the same course are moved and turned, so matchLayout() finds the
// turn that lays the one on the other, from the buoys and the line alone.
////////////////////////////////////////////////////////////

import { cleanCountry } from './countries.js';

export const REAL_LAPS_URL = 'https://api.efoilracing.nl/api/sim/v1';

// A course is the same as a layout when every buoy is this close (metres).
const BUOY_TOL_M = 1;
// Our start line may be shorter than the official one, but it lies on it.
const LINE_TOL_M = 2;
const LAYOUTS_KEEP_MS = 5 * 60 * 1000;

export async function askApp(path) {
  const res = await fetch(REAL_LAPS_URL + path, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    const err = new Error('real laps ' + res.status);
    err.status = res.status;
    throw err;
  }
  return (await res.json()).data;
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** The turn and shift that carry points `from` onto points `to`, pair by pair. */
function rigidFit(from, to) {
  const n = from.length;
  const mean = pts => ({ x: pts.reduce((s, p) => s + p.x, 0) / n, y: pts.reduce((s, p) => s + p.y, 0) / n });
  const a = mean(from);
  const b = mean(to);
  let c = 0;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const px = from[i].x - a.x;
    const py = from[i].y - a.y;
    const qx = to[i].x - b.x;
    const qy = to[i].y - b.y;
    c += px * qx + py * qy;
    s += px * qy - py * qx;
  }
  const angle = Math.atan2(s, c);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return p => ({
    x: b.x + (p.x - a.x) * cos - (p.y - a.y) * sin,
    y: b.y + (p.x - a.x) * sin + (p.y - a.y) * cos
  });
}

/** Our start line lies on the layout's own line. */
function sameLine(layout, track, place) {
  const s = track.gate && track.gate.start;
  if (!s || !layout.line) return false;
  const a = place(layout.line.a);
  const b = place(layout.line.b);
  const len = dist(a, b) || 1;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  return [[s.x1, s.y1], [s.x2, s.y2]].every(([x, y]) => {
    const along = (x - a.x) * ux + (y - a.y) * uy;
    const off = (x - a.x) * -uy + (y - a.y) * ux;
    return Math.abs(off) <= LINE_TOL_M && along >= -LINE_TOL_M && along <= len + LINE_TOL_M;
  });
}

/**
 * How a layout lies on one of our courses, or null when it is another course.
 * Returns a function from the layout's metres to the course's metres. A
 * mirrored course is another course.
 */
export function matchLayout(layout, track) {
  const from = (layout && layout.buoys) || [];
  const to = ((track && track.buoys) || []).filter(b => b && b.type !== 'marker' && Number.isFinite(b.x));
  if (from.length < 2 || from.length !== to.length) return null;
  // Any two of our buoys as far apart as the layout's widest pair give a first
  // guess; the guess pairs up the rest.
  let p = 0;
  let q = 1;
  for (let i = 0; i < from.length; i++) {
    for (let j = i + 1; j < from.length; j++) if (dist(from[i], from[j]) > dist(from[p], from[q])) { p = i; q = j; }
  }
  const wide = dist(from[p], from[q]);
  for (const a of to) {
    for (const b of to) {
      if (a === b || Math.abs(dist(a, b) - wide) > BUOY_TOL_M) continue;
      const guess = rigidFit([from[p], from[q]], [a, b]);
      const pairs = from.map(f => {
        const at = guess(f);
        return to.reduce((best, t) => (dist(t, at) < dist(best, at) ? t : best));
      });
      if (new Set(pairs).size !== from.length) continue;
      const place = rigidFit(from, pairs);
      if (from.every((f, i) => dist(place(f), pairs[i]) <= BUOY_TOL_M) && sameLine(layout, track, place)) return place;
    }
  }
  return null;
}

let layouts = null;
let layoutsAt = 0;

/** The turn and shift of matchLayout() the other way: the course's metres to the layout's. */
export function backwards(place) {
  const o = place({ x: 0, y: 0 });
  const e = place({ x: 1, y: 0 });
  const cos = e.x - o.x;
  const sin = e.y - o.y;
  return p => ({
    x: (p.x - o.x) * cos + (p.y - o.y) * sin,
    y: (p.y - o.y) * cos - (p.x - o.x) * sin
  });
}

/**
 * The app's layout this course is a copy of, or null: { code, version, simBoard, place,
 * placeBack }. `simBoard` says whether the app has a Simulator board for it now.
 */
export async function findLayout(track) {
  if (!layouts || Date.now() - layoutsAt > LAYOUTS_KEEP_MS) {
    layouts = await askApp('/layouts');
    layoutsAt = Date.now();
  }
  for (const layout of layouts || []) {
    const place = matchLayout(layout, track);
    if (place) {
      return { code: layout.code, version: layout.version, simBoard: layout.sim_board !== false, place, placeBack: backwards(place) };
    }
  }
  return null;
}

/** A lap from the list, as a row of our leaderboard. */
export function realLapRow(raw) {
  const time = Number(raw && raw.time_ms) / 1000;
  if (!raw || !raw.ref || !(time > 0)) return null;
  const board = raw.board || {};
  return {
    id: `app:${raw.ref}`,
    realRef: String(raw.ref),
    nickname: String(raw.rider || ''),
    time,
    distance: 0,
    topKmh: 0,
    // A day, not a moment: noon keeps it the same day in every time zone.
    date: raw.date ? `${raw.date}T12:00:00` : '',
    dayOnly: true,
    kind: 'real',
    // Everyone in the app is signed in there.
    verified: true,
    brand: String(board.brand || ''),
    board: String(board.model || ''),
    riderName: '',
    country: cleanCountry(raw.country),
    ghostData: null,
    hasGhost: !!raw.ghost
  };
}

/** The real laps of a course, fastest first. Empty when the app doesn't know the course. */
export async function fetchRealLaps(track) {
  const match = await findLayout(track);
  if (!match) return [];
  const laps = await askApp(`/layouts/${encodeURIComponent(match.code)}/laps`);
  return (laps || []).map(realLapRow).filter(Boolean);
}

/** One real lap with its ride, in the course's own metres. A 404 means it was withdrawn. */
export async function fetchRealLap(ref, track) {
  const match = await findLayout(track);
  if (!match) return null;
  return realLapRide(await askApp(`/laps/${encodeURIComponent(ref)}`), match.place);
}

/** A lap that came with its frames, as a row with its ride. `place` is findLayout()'s. */
export function realLapRide(raw, place) {
  const lap = realLapRow(raw);
  if (!lap) return null;
  const ghost = ghostFromFrames(raw.frames, lap.time, place);
  return {
    ...lap,
    ghostData: ghost,
    hasGhost: ghost.length > 1,
    distance: ghost.reduce((sum, f, i) => (i ? sum + dist(f, ghost[i - 1]) : 0), 0),
    topKmh: ghost.reduce((top, f) => Math.max(top, f.speedKmh), 0)
  };
}

// ── From GPS fixes to a ghost ───────────────────────────────────────────────
// The fixes of a race receiver come 10 to 25 times a second and are not quite
// clean: now and then its clock steps back a fix or two while the positions
// run on, and one lap had a second track woven in, 3 m to the side. Played as
// they are, the ghost would twitch.

// A fix this far from where its neighbours put it belongs to something else.
const STRAY_M = 1.5;
const STRAY_SPAN = 6;
// Positions are averaged over about this long. On a 10 m turn at 36 km/h the
// line moves 5 cm; the jitter of a fix goes.
const SMOOTH_S = 0.1;
const STEP_S = 0.05;
// The receiver's clock is right over this long, and slips a fix or two within it.
const CLOCK_S = 0.8;
// Slower than this (a phone, one fix a second) there is nothing to average.
const FAST_FIX_S = 0.15;

const median = list => {
  const s = list.slice().sort((a, b) => a - b);
  return s[s.length >> 1];
};

/** Times that never run back, moved as little as possible (pool adjacent violators). */
function steadyTimes(times) {
  const pools = [];
  for (const t of times) {
    pools.push({ sum: t, n: 1 });
    while (pools.length > 1) {
      const b = pools[pools.length - 1];
      const a = pools[pools.length - 2];
      if (a.sum / a.n < b.sum / b.n) break;
      a.sum += b.sum;
      a.n += b.n;
      pools.pop();
    }
  }
  return pools.flatMap(p => new Array(p.n).fill(p.sum / p.n));
}

/**
 * Where the clock slips, the distance covered and the measured speed still say
 * how long each step took. Short term the time follows those, long term the
 * clock. The start and the finish keep their official times.
 */
function evenClock(fixes, lapTime) {
  const ridden = [0];
  for (let i = 1; i < fixes.length; i++) {
    const a = fixes[i - 1];
    const b = fixes[i];
    const v = (a.kmh + b.kmh) / 7.2;
    ridden.push(ridden[i - 1] + (v > 2 ? dist(a, b) / v : b.t - a.t));
  }
  const drift = fixes.map((f, i) => f.t - ridden[i]);
  const slow = [];
  let lo = 0;
  for (let i = 0; i < fixes.length; i++) {
    while (fixes[lo].t < fixes[i].t - 3 * CLOCK_S) lo++;
    let sum = 0;
    let weight = 0;
    for (let j = lo; j < fixes.length && fixes[j].t <= fixes[i].t + 3 * CLOCK_S; j++) {
      const w = Math.exp(-0.5 * ((fixes[j].t - fixes[i].t) / CLOCK_S) ** 2);
      sum += w * drift[j];
      weight += w;
    }
    slow.push(sum / weight);
  }
  const t = ridden.map((r, i) => r + slow[i]);
  const start = t[0];
  const scale = lapTime / ((t[t.length - 1] - start) || 1);
  return fixes.map((f, i) => ({ ...f, t: i === fixes.length - 1 ? lapTime : (t[i] - start) * scale }));
}

/**
 * The feed's frames ([t, x, y, heading, speed_kmh]) as a ghost of ours. The
 * first and last frame are the crossings of the line and stay where they are.
 */
export function ghostFromFrames(frames, lapTime, place = p => p) {
  let fixes = (frames || [])
    .filter(f => Array.isArray(f) && [0, 1, 2].every(i => Number.isFinite(f[i])))
    .map(f => ({ t: f[0], x: f[1], y: f[2], h: Number(f[3]) || 0, kmh: Math.max(0, Number(f[4]) || 0) }));
  if (fixes.length < 2) return [];
  const last = fixes.length - 1;
  const times = steadyTimes(fixes.map(f => f.t));
  fixes = fixes.map((f, i) => ({ ...f, t: i === 0 ? 0 : i === last ? lapTime : Math.min(lapTime, Math.max(0, times[i])) }));

  const step = lapTime / last;
  if (step < FAST_FIX_S) {
    // Where each neighbour says this fix should be, by its own speed and course.
    fixes = fixes.filter((f, i) => {
      if (i === 0 || i === last) return true;
      const xs = [];
      const ys = [];
      for (let j = Math.max(0, i - STRAY_SPAN); j <= Math.min(last, i + STRAY_SPAN); j++) {
        if (j === i) continue;
        const n = fixes[j];
        const run = n.kmh / 3.6 * (f.t - n.t);
        xs.push(n.x + Math.sin(n.h * Math.PI / 180) * run);
        ys.push(n.y + Math.cos(n.h * Math.PI / 180) * run);
      }
      return Math.hypot(f.x - median(xs), f.y - median(ys)) <= STRAY_M;
    });
    fixes = averaged(evenClock(fixes, lapTime), lapTime);
  } else {
    fixes = fixes.filter((f, i) => i === 0 || f.t - fixes[i - 1].t > 1e-3);
  }

  return ghostAlong(fixes, place);
}

/** The frames of a lap ridden in the sim: nothing in them needs cleaning. */
export function plainGhost(frames, lapTime, place = p => p) {
  const fixes = (frames || [])
    .filter(f => Array.isArray(f) && [0, 1, 2].every(i => Number.isFinite(f[i])))
    .map(f => ({ t: Math.min(lapTime, Math.max(0, f[0])), x: f[1], y: f[2], kmh: Math.max(0, Number(f[4]) || 0) }))
    .filter((f, i, all) => i === 0 || f.t > all[i - 1].t);
  return fixes.length < 2 ? [] : ghostAlong(fixes, place);
}

function ghostAlong(fixes, place) {
  const pts = fixes.map(f => ({ ...place(f), t: f.t, kmh: f.kmh }));
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    return {
      time: p.t,
      x: p.x,
      y: p.y,
      heading: Math.atan2(b.y - a.y, b.x - a.x),
      headingSpace: 'trackMeters',
      speedKmh: p.kmh
    };
  });
}

// Every STEP_S, a weighted straight line through the fixes around that moment.
// A line rather than a plain average, so uneven fixes don't pull it along.
function averaged(fixes, lapTime) {
  const first = fixes[0];
  const last = fixes[fixes.length - 1];
  const out = [first];
  const steps = Math.max(1, Math.round(lapTime / STEP_S));
  let lo = 0;
  for (let k = 1; k < steps; k++) {
    const t = lapTime * k / steps;
    while (fixes[lo].t < t - 4 * SMOOTH_S) lo++;
    let w0 = 0;
    let w1 = 0;
    let w2 = 0;
    const sum = { x: 0, y: 0, kmh: 0 };
    const slope = { x: 0, y: 0, kmh: 0 };
    for (let j = lo; j < fixes.length && fixes[j].t <= t + 4 * SMOOTH_S; j++) {
      const d = fixes[j].t - t;
      // The crossings are exact, so they count for more.
      const w = Math.exp(-0.5 * (d / SMOOTH_S) ** 2) * (fixes[j] === first || fixes[j] === last ? 4 : 1);
      w0 += w;
      w1 += w * d;
      w2 += w * d * d;
      for (const key of ['x', 'y', 'kmh']) {
        sum[key] += w * fixes[j][key];
        slope[key] += w * d * fixes[j][key];
      }
    }
    const det = w0 * w2 - w1 * w1;
    // A hole in the fixes: the playback draws its own curve across it.
    if (!(det > 1e-9)) continue;
    const at = key => (sum[key] * w2 - slope[key] * w1) / det;
    out.push({ t, x: at('x'), y: at('y'), kmh: Math.max(0, at('kmh')) });
  }
  out.push(last);
  return out;
}
