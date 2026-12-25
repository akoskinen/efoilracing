import test from 'node:test';
import assert from 'node:assert/strict';
import { createTouchDrive, driveLayout, LEAN_PX, RAIL_PX, RAIL_ON_PX, REST_PX } from './touchDrive.js';

const near = (a, b, d = 1e-6) => assert.ok(Math.abs(a - b) <= d, `${a} vs ${b}`);
const UP = driveLayout(402, 874);
const SIDE = driveLayout(874, 402);

/** One thumb, given from the middle of the no-power line. */
function hold(L) {
  const d = createTouchDrive();
  return Object.assign((dx, up) => { d.update([{ id: 1, x: L.x + dx, y: L.bottom - up }], L); return d; }, { d });
}

test('upright it sits in the middle, sideways in the middle of the right half', () => {
  assert.equal(UP.x, 201);
  assert.equal(SIDE.x, 874 * 0.75);
  assert.equal(SIDE.zone.x, 437, 'the left half is the camera\'s');
  for (const [w, h] of [[402, 874], [874, 402], [320, 568], [667, 331], [820, 1180], [1180, 820], [1366, 1024]]) {
    const L = driveLayout(w, h);
    assert.ok(L.x - RAIL_PX * L.k >= 15 && L.x + RAIL_PX * L.k <= w - 15, `${w}x${h}: both rail arrows fit`);
    assert.ok(L.top > 60 && L.bottom < h - 40 && L.bottom - L.top >= 100, `${w}x${h}: room for the power`);
    if (w > 600) assert.ok(w - L.x <= 220, `${w}x${h}: within a thumb's reach`);
  }
});

test('up is power, sideways is lean, and letting go drops both', () => {
  for (const L of [UP, SIDE]) {
    const at = hold(L);
    const travel = L.bottom - L.top;
    near(at(0, 0).throttle, 0);
    near(at(0, travel / 2).throttle, 0.5);
    near(at(0, travel).throttle, 1);
    near(at(0, travel + 60).throttle, 1);
    near(at(0, -40).throttle, 0);
    near(at(REST_PX, 50).steer, 0);
    near(at(LEAN_PX, 50).steer, 1);
    near(at(-LEAN_PX, travel + 30).steer, -1);
    near(at.d.throttle, 1);
    near(at((LEAN_PX + REST_PX) / 2, 50).steer, 0.5);
    at.d.update([], L);
    assert.deepEqual([at.d.steer, at.d.throttle, at.d.rail, at.d.at], [0, 0, false, null]);
  }
});

test('the rail turn lies between the two arrows and does not flicker', () => {
  const at = hold(UP);
  assert.equal(at(LEAN_PX + 10, 90).rail, false);
  assert.equal(at(RAIL_ON_PX, 90).rail, true);
  assert.equal(at(RAIL_ON_PX - 6, 90).rail, true);
  assert.equal(at(LEAN_PX, 90).rail, false);
  assert.equal(at(-RAIL_PX, 90).rail, true);
  near(at.d.steer, -1);
});

test('a spot means the same wherever the thumb landed', () => {
  const d = createTouchDrive();
  d.update([{ id: 1, x: UP.x - 60, y: UP.bottom - 20 }], UP);
  d.update([{ id: 1, x: UP.x + LEAN_PX, y: UP.top }], UP);
  near(d.steer, 1);
  near(d.throttle, 1);
});

test('other fingers are the camera\'s, also when they wander onto the control', () => {
  const d = createTouchDrive();
  const cam = { id: 5, x: 200, y: 300 };
  assert.deepEqual(d.update([cam], UP), [cam]);
  const low = { id: 5, x: 200, y: 780 };
  assert.deepEqual(d.update([low], UP), [low]);
  assert.equal(d.throttle, 0);
  const thumb = { id: 6, x: UP.x, y: UP.top };
  assert.deepEqual(d.update([low, thumb], UP), [low]);
  near(d.throttle, 1);
  assert.deepEqual(d.update([low], UP), [low], 'the camera finger does not take over the throttle');
  assert.equal(d.throttle, 0);
  assert.deepEqual(createTouchDrive().update([{ id: 1, x: 200, y: 350 }], SIDE).length, 1, 'left half');
  assert.equal(createTouchDrive().update([thumb], null).length, 1, 'nothing to steer');
});
