import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stepWaterClock, waterTime } from './waterClock.js';
import { BUBBLES_MAX, createBubbles } from './bubbles.js';

test('the water waits while time stands still, and goes on from there', () => {
  const t = waterTime();
  stepWaterClock(0.5, false);
  assert.ok(Math.abs(waterTime() - t - 0.5) < 1e-9);
  for (let i = 0; i < 600; i++) stepWaterClock(1 / 60, true);
  assert.ok(Math.abs(waterTime() - t - 0.5) < 1e-9);
  stepWaterClock(0.1, false);
  assert.ok(Math.abs(waterTime() - t - 0.6) < 1e-9);
});

test('a trail stays as it was through a pause, and the same trail goes on after it', () => {
  const air = createBubbles();
  const ride = i => air.step(waterTime(), [-0.5, 0.5, 0].map(y => [i * 0.15, y, -0.5, 1, 0.5]));
  const look = () => {
    const out = { pos: new Float32Array(BUBBLES_MAX * 3), size: new Float32Array(BUBBLES_MAX), alpha: new Float32Array(BUBBLES_MAX) };
    const n = air.fill(out, waterTime(), [0, 0, 0]);
    return { n, pos: [...out.pos.slice(0, n * 3)], alpha: [...out.alpha.slice(0, n)] };
  };
  assert.equal(air.empty, true);
  for (let i = 0; i < 240; i++) { stepWaterClock(1 / 60, false); ride(i); }
  assert.equal(air.empty, false);
  const before = look();
  assert.ok(before.n > 500);
  for (let i = 0; i < 1200; i++) stepWaterClock(1 / 60, true);
  assert.deepEqual(look(), before);
  stepWaterClock(1 / 60, false);
  ride(240);
  assert.ok(Math.abs(look().n - before.n) < before.n * 0.05);
});

test('nothing that is drawn in the water goes by another clock', () => {
  const src = readFileSync(new URL('./engine.js', import.meta.url), 'utf8');
  assert.ok(!/sea\.time = (rideNowMs|performance)/.test(src));
  for (const file of ['chaseBuoys3d.js', 'bubbles.js', 'underwater.js', 'chaseWater.js', 'chaseGround.js', 'surf.js', 'swell.js', 'chaseDeep.js', 'wetLens.js']) {
    const text = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
    assert.ok(!text.includes('performance.now'), file);
  }
});
