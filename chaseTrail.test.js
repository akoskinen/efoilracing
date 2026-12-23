import test from 'node:test';
import assert from 'node:assert/strict';
import { TRAIL_LIFE_S, clearTrail, createTrail, layTrail } from './chaseTrail.js';

const ride = (t, secs, more = {}, from = 0) => {
  for (let i = 0; i < secs * 60; i++) {
    layTrail(t, 1 / 60, { x: from + i * 2.5, y: 0, heading: 0, speedMs: 15, foil: 1, ppm: 10, rail: null, ...more });
  }
};

test('the V is laid along the line, sparsely, and forgotten when it is old', () => {
  const t = createTrail();
  ride(t, 10);
  assert.ok(t.points.length > 100 && t.points.length < 170, t.points.length);
  ride(t, 40, {}, 1500);
  assert.ok(t.points.every(p => t.clock - p.t <= TRAIL_LIFE_S));
  assert.ok(t.points.length < 420);
});

test('the hull pushes a wider, higher V than the mast, and standing still none', () => {
  const fly = createTrail();
  const hull = createTrail();
  const still = createTrail();
  ride(fly, 1);
  ride(hull, 1, { foil: 0 });
  ride(still, 1, { x: 0, speedMs: 0 });
  assert.ok(hull.points[0].from > fly.points[0].from);
  assert.ok(hull.points[0].amp > fly.points[0].amp);
  assert.equal(still.points[0].amp, 0);
  assert.ok(still.points.length <= 2);
});

test('the rail leaves its own line only while it touches', () => {
  const t = createTrail();
  ride(t, 1);
  assert.equal(t.rail.length, 0);
  ride(t, 1, { rail: { x: 0, y: 5, gain: 1 } }, 150);
  const laid = t.rail.length;
  assert.ok(laid > 0);
  ride(t, 1, {}, 300);
  assert.equal(t.rail.length, laid);
});

test('a moved board starts a new V, and a pause changes nothing', () => {
  const t = createTrail();
  ride(t, 2);
  const before = t.points.length;
  layTrail(t, 0, { x: 9999, y: 0, heading: 0, speedMs: 0, foil: 1, ppm: 10, rail: null });
  assert.equal(t.points.length, before);
  layTrail(t, 1 / 60, { x: 9999, y: 0, heading: 0, speedMs: 15, foil: 1, ppm: 10, rail: null });
  assert.equal(t.points.length, 1);
  clearTrail(t);
  assert.equal(t.points.length, 0);
});
