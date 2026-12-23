import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAST_SHEET_FULL, SPLASH_LIFE_S, clearSpray, mastClimb, mastSheetOffset, spray, sprayFade, stepSpray
} from './chaseSpray.js';

test('the mast sheet is short as it starts and halfway to the board at full speed', () => {
  assert.equal(mastClimb(0), 0);
  assert.equal(mastClimb(14 / 3.6), 0);
  assert.ok(Math.abs(mastClimb(32 / 3.6) - 0.25) < 1e-6);
  assert.equal(mastClimb(50 / 3.6), MAST_SHEET_FULL);
  assert.equal(mastClimb(70 / 3.6), MAST_SHEET_FULL);
  assert.equal(MAST_SHEET_FULL, 0.5);
});

test('a leaned mast carries the sheet halfway along that same lean', () => {
  const side = 0.8;
  const up = 0.8;
  const water = mastSheetOffset(side, up, 0);
  assert.equal(water.lateral, 0);
  assert.equal(water.up, 0);
  const top = mastSheetOffset(side, up, 0.5);
  assert.equal(top.lateral, 0.4);
  assert.equal(top.up, 0.4);
  const full = Math.hypot(side, up);
  assert.ok(Math.abs(Math.hypot(top.lateral, top.up) - full * 0.5) < 1e-6);
});

test('a mast droplet stays bright until the water, then the ring fades in a second', () => {
  assert.ok(sprayFade(0.4, 0.7, true) > 0.95);
  assert.ok(sprayFade(0.4, 0.7, false) < 0.7);
  clearSpray();
  const src = {
    x: 0, y: 0, heading: 0, speedMs: 50 / 3.6, foil: 1, rollRad: 0.9,
    ppm: 10, chordM: 0.06,
    mast: { sideM: 0.45, upM: 0.35, aftM: 0.03 }
  };
  let most = 0;
  for (let i = 0; i < 600; i++) {
    stepSpray(1 / 60, src);
    most = Math.max(most, spray.marks.length);
  }
  // A few rings, so the ride is not a white trail, but not none.
  assert.ok(most > 0 && most < 60, most);
  for (let i = 0; i < spray.count; i++) {
    if (spray.mast[i]) assert.ok(spray.z[i] >= 0);
  }
  const quiet = { ...src, speedMs: 0, foil: 0, mast: null };
  for (let i = 0; i < Math.ceil((SPLASH_LIFE_S + 0.4) * 60); i++) stepSpray(1 / 60, quiet);
  assert.equal(spray.marks.length, 0);
  assert.equal(spray.count, 0);
  clearSpray();
});
