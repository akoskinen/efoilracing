import test from 'node:test';
import assert from 'node:assert/strict';
import { BUBBLES_MAX, createBubbles, VEILS, VEIL_N } from './bubbles.js';

const room = () => ({ pos: new Float32Array(BUBBLES_MAX * 3), size: new Float32Array(BUBBLES_MAX), alpha: new Float32Array(BUBBLES_MAX) });
// Rides along y at 10 m/s for `s` seconds, `x` metres to the side.
function ridden(air, s, x = 0) {
  for (let t = 0; t <= s; t += 1 / 60) {
    const y = t * 10;
    air.step(100 + t, [[x - 0.4, y, -0.4, 1, 0.4], [x + 0.4, y, -0.4, 1, 0.4], [x, y, -0.1, 1, 0.1]], null, null);
  }
  return 100 + s;
}

test('two boards keep their own trails', () => {
  const a = createBubbles();
  const b = createBubbles();
  const now = ridden(a, 5);
  ridden(b, 5, 30);
  for (const [air, x] of [[a, 0], [b, 30]]) {
    const out = room();
    const n = air.fill(out, now, [0, 0, 0]);
    assert.ok(n > 500);
    for (let i = 0; i < n; i++) assert.ok(Math.abs(out.pos[i * 3] - x) < 6);
    const veil = { pos: new Float32Array(VEILS * VEIL_N * 3), tan: new Float32Array(VEILS * VEIL_N * 3), look: new Float32Array(VEILS * VEIL_N * 4) };
    assert.equal(air.veils(veil, now, [0, 0, 0]), true);
  }
});

test('a smaller share draws fewer bubbles, and can change', () => {
  const air = createBubbles(1);
  const now = ridden(air, 5);
  const all = air.fill(room(), now, [0, 0, 0]);
  air.share = 0.25;
  const some = air.fill(room(), now, [0, 0, 0]);
  assert.ok(some < all * 0.35 && some > all * 0.15, `${some} of ${all}`);
});

test('a trail is in view from beside it, not with one’s back to it or far off', () => {
  const air = createBubbles();
  assert.equal(air.seenFrom(0, 0, 0, 1, 45), false);
  ridden(air, 5);
  assert.equal(air.seenFrom(10, 25, -1, 0, 45), true);
  assert.equal(air.seenFrom(10, 25, 1, 0, 45), false);
  assert.equal(air.seenFrom(90, 25, -1, 0, 45), false);
});
