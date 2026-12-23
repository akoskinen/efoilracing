import test from 'node:test';
import assert from 'node:assert/strict';
import { hillMesh } from './chaseHills.js';
import { HILL_AZ, HILL_RINGS, HILL_FAR_M } from './hillRing.js';

test('the far hills have no hole in the middle', () => {
  const { data, index } = hillMesh(new Int16Array(HILL_AZ * HILL_RINGS));
  // The triangles together cover the whole disc, once.
  let area = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => index[i + k] * 5);
    area += Math.abs((data[b] - data[a]) * (data[c + 1] - data[a + 1]) - (data[c] - data[a]) * (data[b + 1] - data[a + 1])) / 2;
  }
  const disc = Math.PI * HILL_FAR_M ** 2;
  assert.ok(Math.abs(area / disc - 1) < 0.002, `${area / disc}`);
  assert.ok(Math.max(...index) * 5 + 4 < data.length);
});
