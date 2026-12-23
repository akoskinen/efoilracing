import test from 'node:test';
import assert from 'node:assert/strict';
import { REEF, reefDepthAt, reefTile } from './reef.js';
import { SURF_SPOTS, placeSurf, surfTable, SURF_Q, SURF_T } from './surf.js';

test('the reef is shallow where the wave breaks and deep before it', () => {
  const p = placeSurf(SURF_SPOTS[0], { x: 0, y: 0 }, 4);
  for (const side of [0, 40, 120]) {
    // Where the crest is when the lip throws there.
    const along = p.speed * (Math.sqrt(side * side + 9) - 3) / p.peel;
    assert.ok(reefDepthAt(along, side) < REEF.shallowM + 0.3);
    assert.ok(reefDepthAt(along - 7 * p.speed, side) > REEF.deepM - 0.1);
  }
});

test('the bottom tile repeats without a seam', () => {
  const n = 64;
  const t = reefTile(n);
  const jump = (a, b) => Math.abs(t[a * 4 + 1] - t[b * 4 + 1]);
  let edge = 0;
  let mid = 0;
  for (let i = 0; i < n; i++) {
    edge += jump(i * n, i * n + n - 1) + jump(i, (n - 1) * n + i);
    mid += jump(i * n + 31, i * n + 32) + jump(31 * n + i, 32 * n + i);
  }
  assert.ok(edge < mid * 1.8, `${edge} against ${mid}`);
});

test('the wave has unit normals and no corner before the lip throws', () => {
  const t = surfTable();
  const row = (k, q) => t.subarray((k * SURF_Q + q) * 7, (k * SURF_Q + q) * 7 + 7);
  for (let k = 0; k < SURF_T; k += 5) for (let q = 0; q < SURF_Q; q++) assert.ok(Math.abs(Math.hypot(row(k, q)[2], row(k, q)[3]) - 1) < 1e-3);
  // Three seconds before it throws the crest is round.
  for (let q = 1; q < SURF_Q; q++) {
    const a = row(90, q - 1);
    const b = row(90, q);
    assert.ok(a[2] * b[2] + a[3] * b[3] > 0.8, `row ${q}`);
  }
});
