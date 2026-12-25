import test from 'node:test';
import assert from 'node:assert/strict';
import { HULL_RIPPLES, RIPPLE_PASS, stepHullRipples } from './chaseBoard3d.js';

test('the ripples bend the reflection sideways and leave the hull its width', () => {
  // The deck mirrored from 0.8 m up, all ripples at their worst together.
  const shift = 2 * 0.8;
  let bend = 0;
  let wider = 0;
  for (const [off, lengthM, slope] of HULL_RIPPLES) {
    const side = shift * slope * Math.abs(Math.sin(off));
    bend += side;
    wider += side * (2 * Math.PI / lengthM) * Math.abs(Math.sin(off));
  }
  assert.ok(bend > 0.05 && bend < 0.12, `${bend} m`);
  assert.ok(wider < 0.25, `${wider}`);
});

test('at speed the reflection wavers and does not shiver', () => {
  const state = { at: HULL_RIPPLES.map(() => 0), x: 0, y: 0, time: -1 };
  stepHullRipples(state, 0, 0, 10, 0.3);
  for (let i = 1; i < 120; i++) {
    const was = state.at.slice();
    stepHullRipples(state, 15 / 60 * i * Math.cos(0.3), 15 / 60 * i * Math.sin(0.3), 10 + i / 60, 0.3);
    state.at.forEach((v, k) => {
      const step = Math.abs(Math.atan2(Math.sin(v - was[k]), Math.cos(v - was[k])));
      assert.ok(step > 0 && step <= RIPPLE_PASS / 60 + 1e-9, `${step}`);
    });
  }
  // A jump to another place does not throw it.
  const was = state.at.slice();
  stepHullRipples(state, 5000, 0, 60, 0.3);
  assert.deepEqual(state.at, was);
});
