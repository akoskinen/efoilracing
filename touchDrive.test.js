import test from 'node:test';
import assert from 'node:assert/strict';
import { createTouchDrive, STEER_REACH_PX, GAS_REACH_PX } from './touchDrive.js';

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

test('turning back from far past the end answers at once', () => {
  const d = createTouchDrive();
  d.update([{ id: 1, x: 60, y: 500 }], W, H);
  d.update([{ id: 1, x: 190, y: 500 }], W, H);
  near(d.steer, 1);
  d.update([{ id: 1, x: 170, y: 500 }], W, H);
  assert.ok(d.steer < 0.7, d.steer);
  d.update([{ id: 1, x: 190 - 2 * STEER_REACH_PX, y: 500 }], W, H);
  near(d.steer, -1);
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
