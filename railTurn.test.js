import test from 'node:test';
import assert from 'node:assert/strict';
import { clampTune, presetTune, riderById } from './riders.js';
import {
  RAIL_DURATION_DEFAULT, RAIL_EASE_S, createRailDrag, createRailTurn,
  RAIL_WAKE_SCALE, railClearanceM, railDragFraction, railLateralM, railRadiusScale,
  noteRailSideChange, railSprayGain, railWingDepthM, stepRailDrag, stepRailTurn, tipWakeScale
} from './railTurn.js';

const DT = 1 / 60;

function nearly(actual, expected, digits = 2) {
  assert.ok(Math.abs(actual - expected) < 10 ** -digits, `${actual} !~ ${expected}`);
}

function ride(state, seconds, input, dt = DT) {
  let mag = input.bankMag;
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    const owned = stepRailTurn(state, dt, { ...input, bankMag: mag });
    mag = owned == null ? Math.min(input.bankMag, 55) : owned;
  }
  return mag;
}

test('the radius tightens by 2% of a full turn for each extra degree', () => {
  assert.equal(railRadiusScale(55), 1);
  nearly(railRadiusScale(58), 0.94);
  nearly(railRadiusScale(60), 0.9);
  nearly(railRadiusScale(65), 0.8);
  assert.equal(railRadiusScale(70), 0.8);
});

test('the rail stays clear until 60°, then rides on the water and the wing rises', () => {
  assert.equal(railClearanceM(55), 0.07);
  nearly(railClearanceM(57.5), 0.035);
  assert.equal(railClearanceM(60), 0);
  assert.equal(railClearanceM(65), 0);

  const depth55 = railWingDepthM(55, 0.85, 0.3, 0.07);
  const depth60 = railWingDepthM(60, 0.85, 0.3, 0.07);
  const depth65 = railWingDepthM(65, 0.85, 0.3, 0.07);
  nearly(depth55, 0.172, 2);
  nearly(depth60, depth55, 1);
  nearly(depth65, 0.087, 2);
  nearly(depth55 - depth65, 0.084, 2);
  // The low rail sits well outside the mast's cut, so its spray is not the mast's.
  nearly(railLateralM(60, 0.85, 0.3), 0.886, 2);
  nearly(railLateralM(65, 0.85, 0.3), 0.897, 2);
  assert.ok(railLateralM(65, 0.85, 0.3) > depth65 * Math.tan(65 * Math.PI / 180) + 0.5);
});

test('drag and spray stay off the water until the rail touches', () => {
  assert.equal(railDragFraction(59), 0);
  nearly(railDragFraction(60), 0.08);
  nearly(railDragFraction(65), 0.16);
  assert.equal(railSprayGain(55), 0);
  assert.equal(railSprayGain(59), 0);
  assert.equal(railSprayGain(60), 1);
  assert.equal(railSprayGain(65), 1.75);
  assert.equal(tipWakeScale(40), 0.5);
  assert.equal(tipWakeScale(55), 0.5);
  assert.equal(tipWakeScale(60), 1);
  assert.equal(tipWakeScale(65), 1.5);
  assert.equal(tipWakeScale(70), 1.5);
  assert.equal(RAIL_WAKE_SCALE, 2);
});

test('the speed falls once, holds, and a later touch costs a new drop', () => {
  const drag = createRailDrag();
  let speed = 20;
  for (let i = 0; i < 30; i++) speed = stepRailDrag(drag, DT, 65, speed);
  nearly(speed, 18.4, 2);
  for (let i = 0; i < 30; i++) speed = stepRailDrag(drag, DT, 65, speed + 5);
  nearly(speed, 16.8, 2);
  speed = stepRailDrag(drag, DT, 65, 30);
  nearly(speed, 16.8, 2);

  speed = stepRailDrag(drag, DT, 55, speed);
  nearly(speed, 16.8, 2);
  speed = stepRailDrag(drag, 0, 65, 18);
  nearly(speed, 18, 2);
  for (let i = 0; i < 60; i++) speed = stepRailDrag(drag, DT, 65, speed);
  nearly(speed, 18 * 0.84, 2);
});

test('a short hold dies in the dip, and a full hold reaches 65° then comes back', () => {
  const dipping = createRailTurn();
  const dipped = ride(dipping, 0.2, { button: true, full: true, bankMag: 55, duration: 1.5 });
  assert.ok(dipped > 55 && dipped < 60, dipped);

  const state = createRailTurn();
  const atEase = ride(state, RAIL_EASE_S, { button: true, full: true, bankMag: 55, duration: 1.5 });
  nearly(atEase, 65, 2);
  const held = ride(state, 0.5, { button: true, full: true, bankMag: 55, duration: 1.5 });
  nearly(held, 65, 1);
  const back = ride(state, RAIL_EASE_S, { button: true, full: true, bankMag: 55, duration: 1.5 });
  nearly(back, 55, 2);
});

test('releasing the button eases back to 55°, and letting the lean go drops the move', () => {
  const state = createRailTurn();
  ride(state, 0.4, { button: true, full: true, bankMag: 55, duration: 1.5 });
  const back = ride(state, RAIL_EASE_S, { button: false, full: true, bankMag: 55, duration: 1.5 });
  nearly(back, 55, 2);

  const dropped = createRailTurn();
  ride(dropped, 0.8, { button: true, full: true, bankMag: 55, duration: 1.5 });
  const owned = stepRailTurn(dropped, DT, { button: true, full: false, bankMag: 63, duration: 1.5 });
  assert.equal(owned, null);
  assert.equal(dropped.phase, 'off');
});

test('a press before full lean carries into the rail turn, and holding through the return does not restart it', () => {
  const early = createRailTurn();
  const still = ride(early, 0.5, { button: true, full: true, bankMag: 40, duration: 1.5 });
  assert.equal(still, 40);
  const arrived = ride(early, 0.3, { button: true, full: true, bankMag: 55, duration: 1.5 });
  assert.ok(arrived > 56, arrived);

  const tapped = createRailTurn();
  ride(tapped, 0.2, { button: true, full: true, bankMag: 40, duration: 1.5 });
  ride(tapped, DT, { button: false, full: true, bankMag: 40, duration: 1.5 });
  const missed = ride(tapped, 0.3, { button: false, full: true, bankMag: 55, duration: 1.5 });
  assert.equal(missed, 55);

  const held = createRailTurn();
  ride(held, 1.5 + RAIL_EASE_S, { button: true, full: true, bankMag: 55, duration: 1.5 });
  const again = ride(held, 0.4, { button: true, full: true, bankMag: 55, duration: 1.5 });
  nearly(again, 55, 2);
  ride(held, DT, { button: false, full: true, bankMag: 55, duration: 1.5 });
  const restarted = ride(held, RAIL_EASE_S, { button: true, full: true, bankMag: 55, duration: 1.5 });
  nearly(restarted, 65, 2);
});

test('a commitment made before upright still arms the next side', () => {
  const state = createRailTurn();
  ride(state, 1.5 + RAIL_EASE_S, { button: true, full: true, bankMag: 55, duration: 1.5 });
  assert.equal(state.armed, false);
  noteRailSideChange(state);
  assert.equal(state.phase, 'off');
  assert.equal(state.armed, true);
  const next = ride(state, 0.4, { button: true, full: true, bankMag: 55, duration: 1.5 });
  assert.ok(next > 56, next);
});

test('a half-second duration only just reaches the water', () => {
  const state = createRailTurn();
  let peak = 55;
  let mag = 55;
  for (let i = 0; i < 180; i++) {
    const owned = stepRailTurn(state, DT, { button: true, full: true, bankMag: mag, duration: 0.5 });
    mag = owned == null ? 55 : owned;
    if (mag > peak) peak = mag;
  }
  nearly(peak, 60, 1);
  assert.ok(peak < 61, peak);
});

test('every board stores a rail turn duration and an old tune keeps the default', () => {
  for (const id of ['standard', 'antti', 'carmine', 'piet', 'manel']) {
    const rider = riderById(id);
    assert.equal(clampTune(presetTune(rider)).railSec, RAIL_DURATION_DEFAULT);
  }
  const preset = clampTune(presetTune(riderById('antti')));
  const stored = { topKmh: 52, accelKmhS: 3.4, lean0: 60, lean30: 28, arc60: 62 };
  const merged = clampTune({ ...preset, ...stored });
  assert.equal(merged.railSec, 1.5);
  assert.equal(merged.topKmh, 52);
  assert.equal(clampTune({ ...preset, railSec: 9 }).railSec, 3);
  assert.equal(clampTune({ ...preset, railSec: 0.2 }).railSec, 0.5);
});
