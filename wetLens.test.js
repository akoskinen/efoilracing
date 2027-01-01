import test from 'node:test';
import assert from 'node:assert/strict';
import { createWetLens, IN_S, OUT_S } from './wetLens.js';

const DT = 1 / 60;
// Always the same chances.
const dice = () => { let s = 7; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; };
// The waterline goes down the picture from -1 (all under) to 1 (all out).
const go = (lens, lines, o = {}) => {
  for (const line of lines) lens.step(DT, { at: [0, 0, line * 0.3], line, aspect: 1.5, ...o });
  return lens;
};
const hold = (d, s) => Array.from({ length: Math.round(s / DT) }, () => d);
const way = (from, to, s) => Array.from({ length: Math.round(s / DT) }, (_, i) => from + (to - from) * (i + 1) / Math.round(s / DT));
const fresh = () => createWetLens(1, dice());

test('coming up wets the lens, and it clears by itself', () => {
  const lens = go(fresh(), [...hold(-1, 1), ...way(-1, 1, 0.4), ...hold(1, 0.4)]);
  assert.equal(lens.wet, true);
  assert.ok(lens.drops.length > 20, `${lens.drops.length}`);
  go(lens, hold(1, OUT_S));
  assert.equal(lens.wet, false);
  assert.equal(lens.drops.length, 0);
});

test('the top of the lens runs with water while the middle is still under', () => {
  const lens = go(fresh(), [...hold(-1, 1), ...way(-1, -0.4, 0.3)]);
  assert.equal(lens.wet, true);
  assert.ok(lens.front < lens.edge && lens.edge < 0);
  // And it leaves drops there, none of them in the sea.
  go(lens, [...way(-0.4, -0.1, 0.4), ...hold(-0.1, 0.3)]);
  assert.ok(lens.drops.length > 3, `${lens.drops.length}`);
  for (const d of lens.drops) assert.ok(d.y - 0.5 < -0.1 + d.r);
});

test('the sheet runs down after the waterline and is gone', () => {
  const lens = go(fresh(), [...hold(-1, 1), ...way(-1, 0, 0.5)]);
  let last = lens.front;
  for (let i = 0; i < 60; i++) {
    go(lens, [0]);
    assert.ok(lens.front >= last && lens.front <= 0);
    last = lens.front;
  }
  assert.equal(lens.front, 0);
});

test('going in drags air along from the first moment', () => {
  const lens = go(fresh(), [...hold(1, 1), ...way(1, 0.3, 0.15)]);
  assert.equal(lens.airy, true);
  go(lens, [...way(0.3, -1, 0.2), ...hold(-1, 2 * IN_S)]);
  assert.equal(lens.airy, false);
});

test('a lens that bobs in the waterline is not wetted again and again', () => {
  const lens = go(fresh(), [...hold(-1, 1), ...way(-1, 0, 0.4), ...hold(0, OUT_S)]);
  // What had been under all the time takes its water once.
  const bob = i => 0.1 * Math.sin(i * 0.5);
  go(lens, Array.from({ length: 200 }, (_, i) => bob(i)));
  for (let i = 200; i < 500; i++) {
    go(lens, [bob(i)]);
    assert.equal(lens.wet, false);
  }
});

test('a cut to another place is no way through the surface', () => {
  const lens = go(fresh(), hold(-1, 1));
  lens.step(DT, { at: [40, 3, 2], line: 1, aspect: 1.5 });
  assert.equal(lens.wet, false);
  // Nor is a place with no surface to go through.
  go(lens, hold(-1, 1));
  lens.step(DT, { at: null, line: null });
  go(lens, hold(1, 0.2));
  assert.equal(lens.wet, false);
});

test('riding fast under water is not taken for a cut', () => {
  const lens = fresh();
  let x = 0;
  for (const line of [...hold(-1, 0.6), ...way(-1, 1, 0.4)]) lens.step(DT, { at: [x += 16 * DT, 0, line * 0.3], line, ms: 16, aspect: 1.5 });
  assert.equal(lens.wet, true);
});

test('a pause freezes the water on the lens, and moving the eye then brings no more', () => {
  const lens = go(fresh(), [...hold(-1, 1), ...way(-1, 0.5, 0.4)]);
  const was = JSON.stringify([lens.clock, lens.front, lens.drops, [...lens.dryS]]);
  for (let i = 0; i < 100; i++) assert.equal(lens.step(0, { at: [0, 0, 0.15], line: 0.5, aspect: 1.5 }), true);
  assert.equal(JSON.stringify([lens.clock, lens.front, lens.drops, [...lens.dryS]]), was);
  const dry = go(fresh(), hold(-1, 1));
  for (const line of way(-1, 1, 0.5)) dry.step(0, { at: [0, 0, line * 0.3], line, aspect: 1.5 });
  go(dry, hold(1, 0.2));
  assert.equal(dry.wet, false);
});

test('in a timed lap the middle of the picture gets no drops', () => {
  const lens = go(fresh(), [...hold(-1, 1), ...way(-1, 1, 0.3), ...hold(1, 0.4)], { calm: true });
  assert.ok(lens.drops.length > 5);
  for (const d of lens.drops) assert.ok(Math.hypot(d.x / 1.5 - 0.5, d.y - 0.5) > 0.3);
});

test('the wind drives the drops outward', () => {
  const spread = ms => {
    const lens = go(fresh(), [...hold(-1, 1), ...way(-1, 1, 0.3), ...hold(1, 0.7)], { ms });
    const big = lens.drops.filter(d => d.r > 0.012);
    return big.reduce((n, d) => n + Math.abs(d.x - 0.75), 0) / big.length;
  };
  assert.ok(spread(15) > spread(0) + 0.02, `${spread(15)} ${spread(0)}`);
});
