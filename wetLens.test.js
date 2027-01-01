import test from 'node:test';
import assert from 'node:assert/strict';
import { createWetLens, IN_S, OUT_S } from './wetLens.js';

const DT = 1 / 60;
// Always the same chances.
const dice = () => { let s = 7; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; };
const go = (lens, depths, o = {}) => {
  for (const d of depths) lens.step(DT, { at: [0, 0, -d], depth: d, aspect: 1.5, ...o });
  return lens;
};
const hold = (d, s) => Array.from({ length: Math.round(s / DT) }, () => d);
const way = (from, to, s) => Array.from({ length: Math.round(s / DT) }, (_, i) => from + (to - from) * (i + 1) / Math.round(s / DT));

test('coming up wets the lens, and it clears by itself', () => {
  const lens = go(createWetLens(1, dice()), [...hold(0.6, 1), ...way(0.6, -0.6, 0.5)]);
  assert.equal(lens.mode, 'out');
  assert.ok(lens.drops.length > 20);
  go(lens, hold(-0.6, OUT_S));
  assert.equal(lens.mode, null);
  assert.equal(lens.drops.length, 0);
});

test('going in drags air along for a moment', () => {
  const lens = go(createWetLens(1, dice()), [...hold(-0.6, 1), ...way(-0.6, 0.6, 0.5)]);
  assert.equal(lens.mode, 'in');
  go(lens, hold(0.6, IN_S));
  assert.equal(lens.mode, null);
});

test('a lens that rests in the waterline is not wetted again and again', () => {
  const lens = go(createWetLens(1, dice()), [...hold(0.6, 1), ...way(0.6, -0.05, 0.4)]);
  let starts = 0;
  let age = lens.age;
  for (let i = 0; i < 300; i++) {
    lens.step(DT, { at: [0, 0, 0], depth: 0.04 * Math.sin(i * 0.5), aspect: 1.5 });
    if (lens.mode && lens.age < age) starts++;
    age = lens.mode ? lens.age : 99;
  }
  assert.equal(starts, 0);
});

test('a cut to another place is no way through the surface', () => {
  const lens = go(createWetLens(1, dice()), hold(0.6, 1));
  lens.step(DT, { at: [40, 3, 2], depth: -2, aspect: 1.5 });
  assert.equal(lens.mode, null);
  // Nor is a place with no surface to go through.
  go(lens, hold(0.6, 1));
  lens.step(DT, { at: null, depth: null });
  go(lens, hold(-0.6, 0.2));
  assert.equal(lens.mode, null);
});

test('riding fast under water is not taken for a cut', () => {
  const lens = createWetLens(1, dice());
  let x = 0;
  for (const d of [...hold(0.5, 0.6), ...way(0.5, -0.5, 0.4)]) lens.step(DT, { at: [x += 16 * DT, 0, -d], depth: d, ms: 16, aspect: 1.5 });
  assert.equal(lens.mode, 'out');
});

test('a pause freezes the water on the lens', () => {
  const lens = go(createWetLens(1, dice()), [...hold(0.6, 1), ...way(0.6, -0.6, 0.5)]);
  const was = JSON.stringify([lens.age, lens.drops]);
  for (let i = 0; i < 100; i++) assert.equal(lens.step(0, { at: [0, 0, 0.6], depth: -0.6, aspect: 1.5 }), true);
  assert.equal(JSON.stringify([lens.age, lens.drops]), was);
});

test('in a timed lap the middle of the picture gets no drops', () => {
  const lens = go(createWetLens(1, dice()), [...hold(0.6, 1), ...way(0.6, -0.6, 0.3)], { calm: true });
  assert.ok(lens.drops.length > 5);
  for (const d of lens.drops) assert.ok(Math.hypot(d.x / 1.5 - 0.5, d.y - 0.5) > 0.3);
});

test('the wind drives the drops outward', () => {
  const spread = ms => {
    const lens = go(createWetLens(1, dice()), [...hold(0.6, 1), ...way(0.6, -0.6, 0.3), ...hold(-0.6, 0.6)], { ms });
    const big = lens.drops.filter(d => d.r > 0.012);
    return big.reduce((n, d) => n + Math.abs(d.x - 0.75), 0) / big.length;
  };
  assert.ok(spread(15) > spread(0) + 0.02, `${spread(15)} ${spread(0)}`);
});
