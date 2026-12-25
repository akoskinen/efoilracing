import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHASE_DEFAULTS, CHASE_FIRST_PERSON, SPEED_LENS, chaseFraming, focalLength, lensAt, makeCamera, projectHeight, speedLens
} from './chaseCam.js';
import { STANDARD_TUNE } from './riders.js';

test('the lens is full open at the top speed one really rides, and opens evenly to it', () => {
  const { fromKmh, fullKmh } = SPEED_LENS;
  for (const kmh of [0, 20, fromKmh, NaN]) assert.equal(speedLens(kmh), 0);
  assert.equal(speedLens(STANDARD_TUNE.topKmh), 1);
  assert.equal(speedLens(90), 1);
  let last = 0;
  for (let kmh = fromKmh + 1; kmh <= fullKmh; kmh++) {
    const k = speedLens(kmh);
    assert.ok(k > last && k - last < 0.08, `${kmh} km/h: ${last} to ${k}`);
    last = k;
  }
});

test('an open lens is wider, and never past the widest view', () => {
  for (const [h, w] of [[820, 1440], [844, 390], [390, 844], [900, 900]]) {
    assert.equal(lensAt(h, w, 0), focalLength(h, w));
    const f = lensAt(h, w, 1);
    assert.ok(f < focalLength(h, w));
    const deg = 2 * Math.atan(Math.max(h, w) / 2 / f) * 180 / Math.PI;
    assert.ok(deg <= SPEED_LENS.widestDeg + 1e-6, `${w}x${h}: ${deg}`);
  }
  // Wider than that already: it stays as it is.
  assert.equal(lensAt(400, 1600, 1), focalLength(400, 1600));
});

test('the board stays where it is in the picture, and at least as big', () => {
  const at = open => {
    const wide = lensAt(820, 1440, open) / focalLength(820, 1440);
    const pose = chaseFraming(60, 4, CHASE_DEFAULTS, 0.5, wide);
    const cam = makeCamera({ lx: pose.ahead, ly: 0, scale: 1, pitch: pose.pitch, bearing: 0, viewW: 1440, viewH: 820, distance: pose.distance, open });
    const p = projectHeight(cam, 0, 0, 2);
    return { y: (p.y - 410) / cam.f, size: cam.f / p.depth };
  };
  const [was, now] = [at(0), at(1)];
  assert.ok(Math.abs(was.y - now.y) < 0.01, `${was.y} ${now.y}`);
  assert.ok(now.size > was.size * 0.98 && now.size < was.size * 1.2, `${was.size} ${now.size}`);
});

test('a first-person eye does not move with the lens', () => {
  const s = { ...CHASE_DEFAULTS, ...CHASE_FIRST_PERSON };
  assert.deepEqual(chaseFraming(60, 4, s, 0.5, 0.78), chaseFraming(60, 4, s, 0.5, 1));
});
