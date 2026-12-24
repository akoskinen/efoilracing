import test from 'node:test';
import assert from 'node:assert/strict';
import { createTouchDrive, STEER_REACH_PX, GAS_REACH_PX, RAIL_ON_PX } from './touchDrive.js';

const W = 400;
const H = 700;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('landing on the left steers nothing until the thumb slides', () => {
  const d = createTouchDrive();
  d.update([{ id: 1, x: 80, y: 500 }], W, H);
  assert.equal(d.steer, 0);
  d.update([{ id: 1, x: 80 + STEER_REACH_PX, y: 500 }], W, H);
  near(d.steer, 1);
  d.update([], W, H);
  assert.equal(d.steer, 0);
});

test('the stick stays where it landed when the thumb slides past the end', () => {
  const d = createTouchDrive();
  d.update([{ id: 1, x: 90, y: 500 }], W, H);
  for (const [x, steer] of [[260, 1], [90, 0], [2, -1], [90 + STEER_REACH_PX, 1]]) {
    d.update([{ id: 1, x, y: 520 }], W, H);
    near(d.steer, steer);
    assert.equal(d.stickAt.x, 90);
    assert.equal(d.stickAt.y, 500);
  }
});

test('past a full lean is the rail turn, and it ends a little further back', () => {
  const d = createTouchDrive();
  const at = dx => { d.update([{ id: 1, x: 95 + dx, y: 500 }], W, H); return d.rail; };
  assert.equal(at(0), false);
  assert.equal(at(STEER_REACH_PX), false, 'a full lean alone is no rail turn');
  assert.equal(at(RAIL_ON_PX - 1), false);
  assert.equal(at(RAIL_ON_PX), true);
  assert.equal(at(RAIL_ON_PX - 6), true, 'a trembling thumb keeps it');
  assert.equal(at(STEER_REACH_PX), false);
  near(d.steer, 1);
  assert.equal(at(-RAIL_ON_PX - 10), true);
  near(d.steer, -1);
  d.update([], W, H);
  assert.equal(d.rail, false);
});

test('a thumb near the edge can still reach a full lean and the rail turn', () => {
  const d = createTouchDrive();
  d.update([{ id: 1, x: 45, y: 500 }], W, H);
  d.update([{ id: 1, x: 5, y: 500 }], W, H);
  near(d.steer, -1);
  assert.equal(d.rail, true);
});

test('the right thumb is a trigger: full on landing, less sliding down', () => {
  const d = createTouchDrive();
  d.update([{ id: 7, x: 340, y: 400 }], W, H);
  assert.equal(d.throttle, 1);
  d.update([{ id: 7, x: 340, y: 400 + GAS_REACH_PX / 2 }], W, H);
  near(d.throttle, 0.5);
  d.update([{ id: 7, x: 340, y: 660 }], W, H);
  near(d.throttle, 0);
  d.update([], W, H);
  assert.equal(d.throttle, 0);
});

test('the trigger stays where it landed when the thumb slides past an end', () => {
  const d = createTouchDrive();
  d.update([{ id: 7, x: 340, y: 400 }], W, H);
  const landed = d.gasAt;
  for (const [y, power] of [[660, 0], [400 + GAS_REACH_PX / 2, 0.5], [300, 1], [400 + GAS_REACH_PX / 4, 0.75]]) {
    d.update([{ id: 7, x: 310, y }], W, H);
    near(d.throttle, power);
    assert.deepEqual({ ...d.gasAt, power: 1 }, landed);
  }
});

test('a finger low on the screen can still slide to no power', () => {
  const d = createTouchDrive();
  d.update([{ id: 7, x: 340, y: 640 }], W, H);
  d.update([{ id: 7, x: 340, y: H - 14 }], W, H);
  near(d.throttle, 0);
});

test('each thumb keeps its job when it crosses the middle or the other lifts', () => {
  const d = createTouchDrive();
  d.update([{ id: 1, x: 180, y: 500 }, { id: 2, x: 340, y: 400 }], W, H);
  d.update([{ id: 1, x: 230, y: 500 }, { id: 2, x: 340, y: 400 }], W, H);
  assert.ok(d.steer > 0.9);
  assert.equal(d.throttle, 1);
  d.update([{ id: 1, x: 230, y: 500 }], W, H);
  assert.equal(d.throttle, 0);
  assert.ok(d.steer > 0.9);
});
