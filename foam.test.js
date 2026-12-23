import test from 'node:test';
import assert from 'node:assert/strict';
import { foamTile } from './foam.js';

test('the foam tile repeats without a seam and uses its range', () => {
  const n = 64;
  const t = foamTile(n);
  for (const c of [0, 1]) {
    const jump = (a, b) => Math.abs(t[a * 4 + c] - t[b * 4 + c]);
    let edge = 0;
    let mid = 0;
    for (let i = 0; i < n; i++) {
      edge += jump(i * n, i * n + n - 1) + jump(i, (n - 1) * n + i);
      for (const k of [11, 23, 37, 51]) mid += (jump(i * n + k, i * n + k + 1) + jump(k * n + i, (k + 1) * n + i)) / 4;
    }
    assert.ok(edge < mid * 1.6, `channel ${c}: ${edge} against ${mid}`);
    const v = Array.from({ length: n * n }, (_, i) => t[i * 4 + c]).sort((a, b) => a - b);
    assert.ok(v[n * n * 0.9 | 0] - v[n * n * 0.1 | 0] > 90, 'light and dark');
  }
});
