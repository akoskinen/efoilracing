import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkLap, lapRule, wayRound } from './lapCheck.js';
import { createDefaultTrack, createOfficialSpeedtrack, migrateTrackSchema } from './trackSchema.js';

const library = JSON.parse(readFileSync(new URL('./efoil-tracks-2026.json', import.meta.url))).tracks;
const course = name => migrateTrackSchema(structuredClone(library.find(t => t.name === name).track));
const pts = list => list.map(([x, y]) => ({ x, y }));

// Round the Speedtrack: outside 2, round 3 anticlockwise, back outside 2,
// round 1 and over the line again.
const GOOD = pts([[90, 54], [84, 70], [72, 100], [74, 122], [88, 126], [112, 126], [134, 130], [140, 142],
  [134, 152], [118, 150], [90, 130], [76, 120], [70, 90], [68, 60], [74, 44], [84, 44], [92, 55]]);

const missed = (t, path) => checkLap(t, path).missed;
const counts = (t, path, why) => assert.deepEqual(checkLap(t, path), { ok: true, missed: [] }, why);

test('the way round forgets a detour, not a buoy', () => {
  const buoys = pts([[5, 5]]);
  const round = pts([[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]);
  assert.deepEqual(wayRound(round, buoys), [1]);
  assert.deepEqual(wayRound(round.slice().reverse(), buoys), [-1]);
  assert.deepEqual(wayRound([...round, ...round], buoys), [1, 1]);
  assert.deepEqual(wayRound(pts([[0, 0], [10, 0], [10, 10], [10, 0], [0, 0]]), buoys), []);
});

test('a full Speedtrack lap counts at every copy of the course', () => {
  for (const place of ['Valkenburgse meer', 'Tuorinniemi', 'Empuria Brava Lake', 'Martinchel']) {
    counts(course(`Official Speedtrack - ${place}`), GOOD, place);
  }
  counts(createOfficialSpeedtrack(), GOOD);
});

test('a Speedtrack lap that cuts a buoy does not count', () => {
  const t = course('Official Speedtrack - Valkenburgse meer');
  // The 17.9 s lap: a loop by the start line.
  const loop = pts([[90, 54], [84, 60], [70, 64], [60, 50], [64, 34], [84, 32], [92, 55]]);
  assert.ok(missed(t, loop).includes(2));
  // Turning a metre short of buoy 3.
  const short = GOOD.map(p => (p.x > 100 ? { x: p.x - 14, y: p.y } : p));
  assert.deepEqual(missed(t, short), [2]);
  // Inside buoy 2 on the way back.
  const inside = pts([[90, 54], [84, 70], [72, 100], [74, 122], [88, 126], [112, 126], [134, 130], [140, 142],
    [134, 152], [118, 150], [96, 124], [90, 90], [68, 60], [74, 44], [84, 44], [92, 55]]);
  assert.deepEqual(missed(t, inside), [1]);
  // Straight from 1 to 3 and back, inside buoy 2 both ways.
  const straight = pts([[90, 54], [100, 90], [136, 136], [138, 146], [126, 150], [98, 110], [70, 60], [74, 44], [84, 44], [92, 55]]);
  assert.deepEqual(missed(t, straight), [1]);
  // Straight down over the line without going round buoy 1.
  const down = [...GOOD.slice(0, 13), { x: 92, y: 53 }];
  assert.deepEqual(missed(t, down), [0]);
});

test('either lane counts in Munich, and mixing them does not', () => {
  const t = course('SFT - Munich 2026');
  const [a, b] = t.racingLines.map(l => l.points);
  assert.equal(lapRule(t).lanes, true);
  assert.equal(lapRule(t).ways.length, 2);
  counts(t, a);
  counts(t, b);
  assert.equal(checkLap(t, a.slice(0, 20)).ok, false);
  assert.equal(checkLap(t, a.slice().reverse()).ok, false);
});

test('every shared course is ridden the way its own racing line goes', () => {
  // Drawn while the course lay elsewhere, or for another layout.
  const leftover = new Set(['Race Days 2026 - Template', 'Race Days 2026 - Martinchel', 'SFT - Menton Correct']);
  for (const { name } of library) {
    const t = course(name);
    const rule = lapRule(t);
    // Miami's order runs through its own start line, so no lap can do all of it.
    if (name === 'FRL - Miami 2026') { assert.equal(rule, null); continue; }
    assert.ok(rule, `${name} says how it is ridden`);
    if (leftover.has(name)) continue;
    for (const line of t.racingLines || []) {
      counts(t, line.points, `${name}: ${line.name}`);
    }
  }
});

test('a buoy to be passed on either side is not checked', () => {
  const t = createDefaultTrack();
  const lap = pts([[80, 30], [152, 26], [154, 113], [6, 114], [5, 26], [80, 28]]);
  counts(t, lap);
  const cut = pts([[80, 30], [152, 26], [140, 104], [6, 114], [5, 26], [80, 28]]);
  assert.deepEqual(missed(t, cut), [1]);
  t.visits[1].side = 'neutral';
  counts(t, cut);
});

test('a course that says nothing about its buoys lets every lap count', () => {
  assert.equal(lapRule(null), null);
  assert.deepEqual(missed({ buoys: [], gate: { start: { x1: 0, y1: 0, x2: 1, y2: 0 } } }, GOOD), []);
});
