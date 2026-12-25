import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchLayout, realLapRow, ghostFromFrames, fetchRealLaps, fetchRealLap } from './realLaps.js';

const library = JSON.parse(readFileSync(new URL('./efoil-tracks-2026.json', import.meta.url))).tracks;
const byName = name => library.find(t => t.name === name).track;
const clone = t => JSON.parse(JSON.stringify(t));

// As the app's server gives it (version 1).
const SPEEDTRACK = {
  code: 'international-speedtrack',
  buoys: [{ n: 1, x: 0, y: 0 }, { n: 2, x: 61.429, y: 33.564 }, { n: 3, x: 105, y: 0 }],
  line: { a: { x: 0, y: 0 }, b: { x: 43.571, y: -33.564 }, width_m: 55, travel_deg: 37.608 }
};

// A ride round a circle at a steady 36 km/h, as feed frames. Feed headings are
// degrees clockwise from north.
function circle({ hz = 25, seconds = 12, r = 15 } = {}) {
  const out = [];
  for (let i = 0; i <= hz * seconds; i++) {
    const t = i / hz;
    const a = t * 10 / r;
    out.push([t, r * Math.sin(a), -r * Math.cos(a), (90 - a * 180 / Math.PI) % 360, 36]);
  }
  return out;
}

const speeds = g => g.slice(1).map((f, i) => Math.hypot(f.x - g[i].x, f.y - g[i].y) / (f.time - g[i].time) * 3.6);

test('the official speedtrack is found on every copy of it, and on no other course', () => {
  for (const { name, track } of library) {
    assert.equal(!!matchLayout(SPEEDTRACK, track), name.startsWith('Official Speedtrack'), name);
  }
});

test('a layout lands on our buoys and our start line', () => {
  const track = byName('Official Speedtrack - Tuorinniemi');
  const place = matchLayout(SPEEDTRACK, track);
  SPEEDTRACK.buoys.forEach((b, i) => {
    const p = place(b);
    assert.ok(Math.hypot(p.x - track.buoys[i].x, p.y - track.buoys[i].y) < 0.1);
  });
});

test('a mirrored course, a moved buoy or another start line is another course', () => {
  const base = byName('Official Speedtrack - Tuorinniemi');
  const mirrored = clone(base);
  for (const b of mirrored.buoys) b.x = -b.x;
  mirrored.gate.start.x1 *= -1;
  mirrored.gate.start.x2 *= -1;
  assert.equal(matchLayout(SPEEDTRACK, mirrored), null);
  const moved = clone(base);
  moved.buoys[2].x += 4;
  assert.equal(matchLayout(SPEEDTRACK, moved), null);
  const line = clone(base);
  line.gate.start.y2 += 12;
  assert.equal(matchLayout(SPEEDTRACK, line), null);
});

test('a row keeps the name as given, says it is real and claims no board', () => {
  const row = realLapRow({ ref: 'abc', rider: 'Piet V.', time_ms: 25796, date: '2026-04-11', country: 'NL', board: null, ghost: true });
  assert.equal(row.nickname, 'Piet V.');
  assert.equal(row.kind, 'real');
  assert.equal(row.time, 25.796);
  assert.equal(row.brand, '');
  assert.equal(new Date(row.date).getDate(), 11);
  assert.equal(realLapRow({ ref: 'abc', time_ms: 0 }), null);
});

test('a ghost keeps the official time and its place on the line', () => {
  const frames = circle();
  const g = ghostFromFrames(frames, 12);
  assert.equal(g[0].time, 0);
  assert.equal(g.at(-1).time, 12);
  assert.deepEqual([g[0].x, g[0].y], [frames[0][1], frames[0][2]]);
  assert.deepEqual([g.at(-1).x, g.at(-1).y], [frames.at(-1)[1], frames.at(-1)[2]]);
  for (const f of g) assert.ok(Math.abs(Math.hypot(f.x, f.y) - 15) < 0.1, 'smoothing cut the corner');
  for (let i = 1; i < g.length; i++) assert.ok(g[i].time > g[i - 1].time);
});

test('a clock that slips back does not make the ghost surge or stop', () => {
  const frames = circle();
  for (const at of [80, 190]) for (let i = at; i < at + 3; i++) frames[i][0] -= 0.08;
  for (const v of speeds(ghostFromFrames(frames, 12))) assert.ok(v > 32 && v < 40, `${v} km/h`);
});

test('a second track woven into the lap is left out', () => {
  const frames = circle();
  for (let i = 120; i < 200; i += 8) frames.splice(i, 0, [frames[i][0], frames[i][1] * 1.2, frames[i][2] * 1.2, frames[i][3], 36]);
  for (const f of ghostFromFrames(frames, 12)) assert.ok(Math.abs(Math.hypot(f.x, f.y) - 15) < 0.2);
});

test('a phone with one fix a second keeps its own fixes', () => {
  assert.equal(ghostFromFrames(circle({ hz: 1, seconds: 12 }), 12).length, 13);
  assert.deepEqual(ghostFromFrames([], 12), []);
});

test('laps are asked for again each time, and never through a cache', async () => {
  const track = byName('Official Speedtrack - Martinchel');
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    asked.push(url.split('/v1')[1]);
    assert.equal(opts.cache, 'no-store');
    if (url.endsWith('/layouts')) return new Response(JSON.stringify({ data: [SPEEDTRACK] }));
    if (url.endsWith('/laps')) return new Response(JSON.stringify({ data: [{ ref: 'a', rider: 'P', time_ms: 12000, ghost: true }] }));
    if (url.endsWith('/laps/a')) return new Response(JSON.stringify({ data: { ref: 'a', rider: 'P', time_ms: 12000, ghost: true, frames: circle() } }));
    return new Response('{}', { status: 404 });
  };
  try {
    assert.equal((await fetchRealLaps(track)).length, 1);
    assert.equal((await fetchRealLaps(track)).length, 1);
    assert.equal(asked.filter(p => p.endsWith('/laps')).length, 2);
    const lap = await fetchRealLap('a', track);
    assert.ok(lap.ghostData.length > 100 && Math.abs(lap.distance - 120) < 1);
    await assert.rejects(fetchRealLap('gone', track), { status: 404 });
    assert.deepEqual(await fetchRealLaps(byName('Bodrum Race 2026')), []);
  } finally {
    globalThis.fetch = real;
  }
});
