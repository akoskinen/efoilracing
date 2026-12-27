////////////////////////////////////////////////////////////
// lapCheck.js — did a lap really go round its buoys?
//
// Only a lap round every buoy counts: in the course's order, each on its side.
// There are two ways to show that, and either is enough:
//
//   - In order. From each buoy a short line points out to the side the rider
//     has to pass on. The lap must cross those lines one after the other, the
//     right way.
//   - The same way round. The lap can be pulled tight onto the course's own
//     racing line without lifting it over a buoy. This is what settles courses
//     with two lanes side by side (Munich): their order lists the buoys of
//     both, and each lane has its own racing line.
////////////////////////////////////////////////////////////

import { ensureVisits, is360Pass, normalizePassSide } from './trackSchema.js';

// A buoy counts as passed within this many metres, as on the app's server.
const PASS_M = 30;
// A racing line belongs to the course when it starts and ends on its line, and
// a first buoy this close to the start is passed by crossing the line.
const AT_LINE_M = 2;
// The cuts of wayRound() all point this way: an odd angle, so that no two
// buoys of a course share one.
const CUT = { x: Math.cos(0.7317), y: Math.sin(0.7317) };

const middle = s => ({ x: (s.x1 + s.x2) / 2, y: (s.y1 + s.y2) / 2 });
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

function toLine(p, s) {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const t = Math.max(0, Math.min(1, ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - s.x1 - t * dx, p.y - s.y1 - t * dy);
}

function shorter(s, by) {
  const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1) || 1;
  const k = Math.min(0.4, by / len);
  const dx = (s.x2 - s.x1) * k;
  const dy = (s.y2 - s.y1) * k;
  return { x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 - dx, y2: s.y2 - dy };
}

function crosses(p, q, s) {
  const side = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const a = { x: s.x1, y: s.y1 };
  const b = { x: s.x2, y: s.y2 };
  return side(p, q, a) * side(p, q, b) < 0 && side(a, b, p) * side(a, b, q) < 0;
}

/**
 * Where the step p-q crosses the line from `at` along the unit vector `dir`:
 * { t: how far along the step, off: metres from `at`, way: +1 anticlockwise
 * round `at`, -1 clockwise }, or null.
 */
function crossing(p, q, at, dir) {
  const sp = (p.y - at.y) * dir.x - (p.x - at.x) * dir.y;
  const sq = (q.y - at.y) * dir.x - (q.x - at.x) * dir.y;
  if ((sp < 0) === (sq < 0)) return null;
  const t = sp / (sp - sq);
  const off = (p.x + (q.x - p.x) * t - at.x) * dir.x + (p.y + (q.y - p.y) * t - at.y) * dir.y;
  return off > 0 ? { t, off, way: sq > sp ? 1 : -1 } : null;
}

/**
 * The way a path goes round the buoys, written as the cuts it crosses: a cut
 * runs from each buoy straight out of the course. Crossing one and coming back
 * is nothing, so such pairs drop out. Two paths between the same ends can be
 * pulled onto each other past the buoys only when these are the same.
 */
export function wayRound(path, buoys) {
  const way = [];
  for (let i = 1; i < path.length; i++) {
    const hits = [];
    buoys.forEach((b, n) => {
      const hit = crossing(path[i - 1], path[i], b, CUT);
      if (hit) hits.push({ t: hit.t, mark: hit.way * (n + 1) });
    });
    hits.sort((a, b) => a.t - b.t);
    for (const { mark } of hits) {
      if (way[way.length - 1] === -mark) way.pop();
      else way.push(mark);
    }
  }
  return way;
}

/** The lines to cross, one for each buoy in the course's order. */
function passLines(track, visits, start, finish) {
  return visits.map((v, i) => {
    const b = track.buoys[v.buoy];
    const before = i ? track.buoys[visits[i - 1].buoy] : middle(start);
    const after = i < visits.length - 1 ? track.buoys[visits[i + 1].buoy] : middle(finish);
    // Right of the buoy, the rider goes anticlockwise round it.
    const way = normalizePassSide(v.side).endsWith('left') ? -1 : 1;
    const into = Math.atan2(b.y - before.y, b.x - before.x) - way * Math.PI / 2;
    const out = Math.atan2(after.y - b.y, after.x - b.x) - way * Math.PI / 2;
    let turn = wrap(out - into);
    // Straight back the way it came is a turn round the buoy, not away from it.
    if (turn * way < 0 && Math.abs(turn) > 2.6) turn += way * 2 * Math.PI;
    const a = into + turn / 2;
    return {
      buoy: v.buoy,
      at: b,
      dir: { x: Math.cos(a), y: Math.sin(a) },
      way,
      times: is360Pass(v.side) ? 2 : 1,
      byStart: i === 0 && visits.length > 1 && toLine(b, start) < AT_LINE_M
    };
  });
}

/**
 * What a lap of this course has to do, or null when the course doesn't say:
 * no start line, no buoys, or an order that runs through the start line, where
 * the sim ends the lap.
 */
export function lapRule(course) {
  const start = course && course.gate && course.gate.start;
  if (!start || !Array.isArray(course.buoys)) return null;
  const track = { buoys: course.buoys, visits: course.visits };
  ensureVisits(track);
  const finish = (course.gate.sameStartFinish === false && course.gate.finish) || start;
  const visits = track.visits.filter(v => normalizePassSide(v.side) !== 'neutral');
  if (!visits.length) return null;
  const at = [...new Set(visits.map(v => v.buoy))].map(i => track.buoys[i]);
  const ends = p => [middle(start), ...p, middle(finish)];

  const lines = (course.racingLines || [])
    .map(l => l.points || [])
    .filter(p => p.length > 2 && toLine(p[0], start) < AT_LINE_M && toLine(p[p.length - 1], finish) < AT_LINE_M);
  const order = passLines(track, visits, start, finish);
  const inOrder = lines.filter(p => !missedInOrder(order, p).length);
  // A line that keeps to the order settles it, and any other is a leftover.
  const ways = (inOrder.length ? inOrder : lines).map(p => wayRound(ends(p), at));
  if (!lines.length) {
    // The first and the last buoy may stand just behind the line, and a rider
    // can go round the end of it.
    const inner = shorter(start, AT_LINE_M);
    for (let i = 1; i < visits.length - 1; i++) {
      const b = track.buoys[visits[i].buoy];
      if (toLine(b, start) < AT_LINE_M) return null;
      if (i > 1 && crosses(track.buoys[visits[i - 1].buoy], b, inner)) return null;
    }
  }
  return { order, ways, at, ends, lanes: lines.length > 0 && !inOrder.length };
}

function missedInOrder(order, path) {
  const missed = [];
  let from = 0;   // how far along the path the last buoy was passed, in points
  for (const line of order) {
    if (line.byStart) continue;
    let left = line.times;
    let done = from;
    for (let i = Math.floor(from) + 1; i < path.length && left; i++) {
      const hit = crossing(path[i - 1], path[i], line.at, line.dir);
      if (!hit || hit.way !== line.way || hit.off > PASS_M || i - 1 + hit.t < from) continue;
      done = i - 1 + hit.t;
      left--;
    }
    if (left) missed.push(line.buoy);
    else from = done;
  }
  return [...new Set(missed)];
}

/**
 * Whether a lap counts. `path` holds the lap's points in the course's metres,
 * from the start line to the finish. `missed` are the buoys (indexes into
 * course.buoys) it left out or passed on the wrong side; it is empty on a
 * course with lanes, where that depends on the lane.
 */
export function checkLap(course, path) {
  const rule = lapRule(course);
  if (!rule) return { ok: true, missed: [] };
  const missed = missedInOrder(rule.order, path || []);
  if (!missed.length) return { ok: true, missed };
  const way = wayRound(rule.ends(path || []), rule.at).join();
  if (rule.ways.some(w => w.join() === way)) return { ok: true, missed: [] };
  return { ok: false, missed: rule.lanes ? [] : missed };
}
