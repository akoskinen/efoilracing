import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHASE_DEFAULTS, CHASE_FIRST_PERSON, CHASE_LENS, chaseFraming, focalLength, lensAt, makeCamera, projectHeight
} from './chaseCam.js';

test('the camera is close to the board from the start', () => {
  const at = kmh => {
    const wide = lensAt(820, 1440, 1) / focalLength(820, 1440);
    const p = chaseFraming(kmh, 1, CHASE_DEFAULTS, 0, wide);
    return { up: p.distance * Math.cos(p.pitch), behind: p.behindM };
  };
  for (const kmh of [0, 15, 30, 48]) {
    assert.ok(at(kmh).up < 8 && at(kmh).behind < 14, `${kmh} km/h: ${JSON.stringify(at(kmh))}`);
  }
});

test('an open lens is wider, and never past the widest view', () => {
  for (const [h, w] of [[820, 1440], [844, 390], [390, 844], [900, 900]]) {
    assert.equal(lensAt(h, w, 0), focalLength(h, w));
    const f = lensAt(h, w, 1);
    assert.ok(f < focalLength(h, w));
    const deg = 2 * Math.atan(Math.max(h, w) / 2 / f) * 180 / Math.PI;
    assert.ok(deg <= CHASE_LENS.widestDeg + 1e-6, `${w}x${h}: ${deg}`);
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
