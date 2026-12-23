import test from 'node:test';
import assert from 'node:assert/strict';
import { createMotor, motorVoice } from './motorSound.js';

const run = (m, secs, ride) => { for (let i = 0; i < secs * 60; i++) m.step(1 / 60, ride); return m.revs; };

test('a pinned trigger winds up instead of jumping, and only speed brings the last revs', () => {
  const m = createMotor();
  const early = run(m, 0.3, { throttle: 1, speed: 0 });
  assert.ok(early > 0.1 && early < 0.5, early);
  const held = run(m, 3, { throttle: 1, speed: 0 });
  assert.ok(held > early && held < 0.8, held);
  assert.ok(run(m, 3, { throttle: 1, speed: 0.9 }) > held + 0.12);
});

test('letting go spins down, and a prop out of the water races', () => {
  const m = createMotor();
  const riding = run(m, 4, { throttle: 0.9, speed: 0.4 });
  const wet = createMotor();
  run(wet, 4, { throttle: 0.9, speed: 0.4 });
  assert.ok(run(wet, 0.5, { throttle: 0.9, speed: 0.4, wet: 0.12 }) > riding + 0.02);
  assert.ok(run(m, 2, { throttle: 0, speed: 0.2 }) < riding * 0.6);
  assert.ok(run(m, 6, { throttle: 0, speed: 0 }) < 0.06);
});

test('the hum rises with the revs and hides in the wind and with distance', () => {
  const slow = motorVoice({ revs: 0.4, effort: 0.6 });
  const fast = motorVoice({ revs: 0.9, effort: 0.6 });
  assert.ok(fast.hz > slow.hz * 1.5);
  assert.ok(motorVoice({ revs: 0.9, effort: 0.6 }, { wind: 1 }).level < fast.level * 0.5);
  const at = distanceM => motorVoice({ revs: 0.9, effort: 1 }, { distanceM }).level;
  assert.equal(at(3), at(0));
  assert.ok(at(12) < at(3) * 0.2 && at(12) > 0);
  assert.equal(at(45), 0);
  assert.equal(motorVoice({ revs: 0, effort: 0 }).level, 0);
});
