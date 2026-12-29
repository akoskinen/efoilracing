////////////////////////////////////////////////////////////
// pathTour.js — the short flight along a course's path, for a rider who is new there.
//
// The whole flight is planned before it starts: how long it takes, how high it goes
// and which way the camera looks all the way. A course is flown in 8 to 10 seconds
// whatever its length, so the longer it is the higher the camera has to be, or it
// would rush by. The camera follows the path but takes its turns wide and slow: one
// that swung round every hairpin with the line would show nothing of the course.
//
// It plays once for each course on a device. A course that is changed is new again.
////////////////////////////////////////////////////////////

import { layoutKey, layoutOrigin } from './trackSchema.js';

export const TOUR = Object.freeze({
  shortS: 8, longS: 10,        // up to 400 m, and from 1200 m
  rampS: 1,                    // it gets going and comes to rest over this long
  turnDegS: 60,                // the camera never turns faster
  heightPerMs: 0.95, lowM: 34, highM: 110,
  lookDownDeg: 40
});

const STEP_M = 1;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** A point every metre along `pts`, and how long it all is. */
function evenly(pts) {
  const out = [{ x: pts[0].x, y: pts[0].y }];
  let left = STEP_M;
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    total += len;
    let at = left;
    for (; at <= len; at += STEP_M) {
      out.push({ x: a.x + (b.x - a.x) * at / len, y: a.y + (b.y - a.y) * at / len });
    }
    left = at - len;
  }
  return { line: out, total };
}

/** `v` averaged over `r` samples either side, three times over: close to a bell curve. */
function smooth(v, r) {
  if (r < 1) return v;
  let now = v;
  for (let pass = 0; pass < 3; pass++) {
    const sum = [0];
    for (const x of now) sum.push(sum[sum.length - 1] + x);
    now = now.map((_, i) => {
      const lo = Math.max(0, i - r);
      const hi = Math.min(now.length, i + r + 1);
      return (sum[hi] - sum[lo]) / (hi - lo);
    });
  }
  return now;
}

const steepest = v => v.reduce((most, x, i) => (i ? Math.max(most, Math.abs(x - v[i - 1])) : 0), 0);

/**
 * The flight along `pts`, metres on the water, or null when there is no line to fly.
 * `progress(s)` is how much of the line is traced after that many seconds, 0 to 1, and
 * `camera(s)` what the camera is over then and the way it looks: { x, y, heading }.
 */
export function planTour(pts) {
  if (!pts || pts.length < 2) return null;
  const { line, total } = evenly(pts);
  if (!(total > 20)) return null;
  const n = line.length;
  const seconds = clamp(TOUR.shortS + (total - 400) / 400, TOUR.shortS, TOUR.longS);
  const pace = total / (seconds - TOUR.rampS);

  const way = [];
  for (let i = 0; i < n; i++) {
    const a = line[Math.max(0, i - 4)];
    const b = line[Math.min(n - 1, i + 4)];
    let h = Math.atan2(b.y - a.y, b.x - a.x);
    // Counted on past a full turn, so it can be averaged.
    if (i) h = way[i - 1] + Math.atan2(Math.sin(h - way[i - 1]), Math.cos(h - way[i - 1]));
    way.push(h);
  }
  const most = TOUR.turnDegS * Math.PI / 180 / pace * STEP_M;
  let look = way;
  for (let s = 0.2; s <= seconds / 4 && steepest(look) > most; s += 0.1) look = smooth(way, Math.round(s * pace / STEP_M));
  // A course that goes round and round: turn only part of the way with it.
  const over = steepest(look) / most;
  if (over > 1) look = look.map(h => look[0] + (h - look[0]) / over);
  const wide = Math.round(0.3 * pace / STEP_M);
  const xs = smooth(line.map(p => p.x), wide);
  const ys = smooth(line.map(p => p.y), wide);

  const progress = s => {
    const t = clamp(s, 0, seconds);
    const r = TOUR.rampS;
    const run = t < r ? t * t / (2 * r) : t > seconds - r ? seconds - r - (seconds - t) ** 2 / (2 * r) : t - r / 2;
    return clamp(run * pace / total, 0, 1);
  };
  const at = (v, k) => {
    const f = clamp(k, 0, 1) * (n - 1);
    const i = Math.min(n - 2, Math.floor(f));
    return v[i] + (v[i + 1] - v[i]) * (f - i);
  };
  return {
    seconds,
    total,
    heightM: clamp(pace * TOUR.heightPerMs, TOUR.lowM, TOUR.highM),
    progress,
    camera(s) {
      const k = progress(s);
      return { x: at(xs, k), y: at(ys, k), heading: at(look, k) };
    }
  };
}

/** The camera for a flight at that height, as chaseFraming() takes it. */
export function tourPose(heightM) {
  const pose = { Kmh: 0, HeightM: heightM, BehindM: heightM * 1.1, LookDownDeg: TOUR.lookDownDeg };
  // The same at every speed of the board, which isn't what the camera is with.
  return { ...Object.fromEntries(['slow', 'fast'].flatMap(end => Object.entries(pose).map(([k, v]) => [end + k, v]))), fastKmh: 1 };
}

// ── The path of a course ──

const drawn = line => line?.points?.length >= 2;

/**
 * The course's own lines, or those of a course with the very same layout elsewhere: a
 * lap there is ridden the same way. Only the line is taken over, not the lap behind it.
 */
export function pathLines(track, others = []) {
  if ((track?.racingLines || []).some(drawn)) return track.racingLines;
  const key = track && layoutKey(track);
  if (!key) return [];
  const twin = others.find(t => t !== track && (t?.racingLines || []).some(drawn) && layoutKey(t) === key);
  if (!twin) return [];
  const from = layoutOrigin(twin);
  const to = layoutOrigin(track);
  return twin.racingLines.filter(drawn).map(({ name, color, visible, points }) => ({
    name, color, visible,
    points: points.map(p => ({ x: p.x - from.x + to.x, y: p.y - from.y + to.y }))
  }));
}

// ── What this device remembers ──

const SEEN_KEY = 'efoil_seen_courses';
const HIDDEN_KEY = 'efoil_hidden_paths';
const MOST_KEPT = 200;

/** One course as it is now: moving a buoy makes it another. */
export const courseMark = (id, track) => `${String(id).slice(0, 60)}|${layoutKey(track) || ''}`;

function kept(storage, key) {
  try {
    const list = JSON.parse(storage.getItem(key));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function keep(storage, key, mark, on) {
  try {
    const rest = kept(storage, key).filter(m => m !== mark);
    storage.setItem(key, JSON.stringify((on ? [...rest, mark] : rest).slice(-MOST_KEPT)));
  } catch { /* private browsing: it plays again next time */ }
}

export const courseSeen = (storage, mark) => kept(storage, SEEN_KEY).includes(mark);
export const rememberSeen = (storage, mark) => keep(storage, SEEN_KEY, mark, true);
export const pathHidden = (storage, mark) => kept(storage, HIDDEN_KEY).includes(mark);
export const rememberPath = (storage, mark, shown) => keep(storage, HIDDEN_KEY, mark, !shown);
