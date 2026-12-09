import test from 'node:test';
import assert from 'node:assert/strict';
import { MAST_SHEET_FULL, mastClimb, mastSheetOffset } from './chaseSpray.js';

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
