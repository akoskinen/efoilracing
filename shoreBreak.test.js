import test from 'node:test';
import assert from 'node:assert/strict';
import { SHORE_WAVES, frontAt, leftS, runS, runUp, surfSheets, swellSheets } from './shoreBreak.js';
import { SURF_SPOTS, placeSurf, surfPast } from './surf.js';

test('a sheet comes in, runs up, stops and drains back', () => {
  const run = runUp(4);
  const s = runS(run);
  assert.ok(frontAt(-1, run) < 0, 'still out in the water');
  assert.equal(frontAt(0, run), 0);
  assert.ok(Math.abs(frontAt(s / 2, run) - run) < 1e-9, 'highest half way');
  assert.ok(Math.abs(frontAt(s, run)) < 1e-9);
  // It meets the shore at the pace it came with.
  const pace = t => (frontAt(t + 1e-4, run) - frontAt(t, run)) / 1e-4;
  assert.ok(Math.abs(pace(-0.5) - pace(0)) < 0.01, `${pace(-0.5)} ${pace(0)}`);
});

test('bigger waves run further up and take longer', () => {
  let last = [0, 0];
  for (const h of [0.5, 1, 4, 15, 30]) {
    assert.ok(runUp(h) > last[0] && runS(runUp(h)) > last[1]);
    last = [runUp(h), runS(runUp(h))];
  }
});

test('swell sends uneven sheets up a beach, and flat water none', () => {
  assert.deepEqual(swellSheets(0, 6, 100), []);
  const now = swellSheets(0.8, 7, 100);
  assert.equal(now.length, SHORE_WAVES);
  assert.ok(new Set(now.map(e => e.runM.toFixed(3))).size > 1);
  // The same sheet is there a moment later, that much older.
  const then = swellSheets(0.8, 7, 100.1);
  const same = then.find(e => e.seed === now[1].seed);
  assert.ok(Math.abs(same.t - now[1].t - 0.1) < 1e-9 && same.runM === now[1].runM);
});

test('every surf wave ends as a sheet on the beach', () => {
  for (const spot of SURF_SPOTS) {
    const p = placeSurf(spot, { x: 0, y: 0 }, 4);
    const seen = new Set();
    for (let time = 100; time < 100 + 8 * p.everyS; time += 0.5) {
      const past = surfPast(p, time, leftS(p.slow));
      for (let i = 1; i < past.length; i++) assert.ok(past[i].i > past[i - 1].i, 'oldest first');
      const sheets = surfSheets(p, past);
      assert.ok(sheets.length <= SHORE_WAVES);
      for (const e of sheets) if (e.t > (p.runM + p.layS * p.speed) / p.speed) seen.add(e.seed);
    }
    assert.ok(seen.size >= 7, `${spot.name} ${seen.size}`);
  }
});
