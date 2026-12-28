import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHASE_DEFAULTS, CHASE_FAR, CHASE_FIRST_PERSON, CHASE_LENS, CHASE_LENS_TOUCH, CHASE_PHONE, CHASE_TABLET,
  chaseFraming, clampChaseSettings, focalLength, lensAt, makeCamera, ownChase, projectHeight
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

test('a phone and a tablet have a low camera at every speed, so a swipe never holds it up high', () => {
  for (const [h, w, set] of [[844, 390, CHASE_PHONE], [390, 844, CHASE_PHONE], [820, 1180, CHASE_TABLET], [1180, 820, CHASE_TABLET]]) {
    const f = lensAt(h, w, 1, CHASE_LENS_TOUCH);
    assert.ok(f < lensAt(h, w, 1), `${w}x${h} is not wider`);
    const up = kmh => {
      const p = chaseFraming(kmh, 1, set, 0, f / focalLength(h, w));
      return p.distance * Math.cos(p.pitch);
    };
    assert.ok(up(0) < 4, `${w}x${h}: ${up(0)} m up at rest`);
    assert.ok(up(0) / up(48) < 1.4, `${w}x${h}: ${up(0)} m at rest, ${up(48)} m at speed`);
  }
});

test('a saved camera nobody moved follows the new start, and a moved one stays', () => {
  const was = {
    slowKmh: 6, fastKmh: 32, slowHeightM: 11, slowBehindM: 21, slowLookDownDeg: 23,
    fastHeightM: 3.6, fastBehindM: 11.5, fastLookDownDeg: 13
  };
  const load = (saved, start) => clampChaseSettings(ownChase(saved, start), start);
  assert.deepEqual(load(was, CHASE_PHONE), { ...CHASE_PHONE });
  assert.deepEqual(load({ ...CHASE_DEFAULTS }, CHASE_TABLET), { ...CHASE_TABLET });
  assert.deepEqual(load({ ...CHASE_DEFAULTS, ...CHASE_FAR }, CHASE_DEFAULTS), { ...CHASE_DEFAULTS });
  const own = load({ ...was, fastHeightM: 6 }, CHASE_PHONE);
  assert.deepEqual([own.fastHeightM, own.fastBehindM, own.slowHeightM], [6, 11.5, CHASE_PHONE.slowHeightM]);
  assert.equal(ownChase(null, CHASE_PHONE), null);
});
