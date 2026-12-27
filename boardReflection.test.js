import test from 'node:test';
import assert from 'node:assert/strict';
import { HULL_RIPPLES, newHullRipples, stepHullRipples } from './chaseBoard3d.js';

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
  assert.ok(bend > 0.08 && bend < 0.16, `${bend} m`);
  assert.ok(wider < 0.3, `${wider}`);
});

// Rad/s each ripple passes with, and how strong it is, ridden straight at `kmh`.
function ride(kmh) {
  const state = newHullRipples();
  const v = kmh / 3.6;
  let most = 0;
  const amps = [];
  const pace = HULL_RIPPLES.map(() => 0);
  for (let i = 0; i <= 600; i++) {
    const was = state.at.slice();
    stepHullRipples(state, v / 60 * i * Math.cos(0.3), v / 60 * i * Math.sin(0.3), 10 + i / 60, 0.3);
    if (!i) continue;
    state.at.forEach((now, k) => {
      const step = Math.atan2(Math.sin(now - was[k]), Math.cos(now - was[k])) * 60;
      pace[k] += step / 600;
      most = Math.max(most, Math.abs(step));
    });
    amps.push(state.amp[0]);
  }
  return { pace, most, amps };
}

test('the faster the board, the faster its reflection ripples', () => {
  const at = [10, 25, 35, 48, 60].map(ride);
  for (let i = 1; i < at.length; i++) at[i].pace.forEach((p, k) => assert.ok(p > at[i - 1].pace[k] * 1.08, `${p}`));
  // Clearly so from a slow ride to a fast one, for the long ripple one sees best.
  assert.ok(at[3].pace[0] > at[1].pace[0] * 1.4 && at[1].pace[0] > at[0].pace[0] * 2.5);
  // And never a flicker.
  at.forEach(r => assert.ok(r.most < 2 * Math.PI * 6, `${r.most}`));
  // Some water is rougher than other.
  assert.ok(Math.max(...at[1].amps) - Math.min(...at[1].amps) > 0.3);
});

test('a jump to another place does not throw the reflection', () => {
  const state = newHullRipples();
  stepHullRipples(state, 0, 0, 10, 0.3);
  stepHullRipples(state, 0.2, 0, 10.02, 0.3);
  const was = state.at.slice();
  stepHullRipples(state, 5000, 0, 10.04, 0.3);
  assert.deepEqual(state.at, was);
  stepHullRipples(state, 0, 0, 60, 0.3);
  assert.deepEqual(state.at, was);
});
