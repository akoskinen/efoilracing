import test from 'node:test';
import assert from 'node:assert/strict';
import { OPEN_SCAPE, openWater } from './openWater.js';
import { hillMesh } from './chaseHills.js';

test('the map of open water says far from any shore', () => {
  for (const m of [OPEN_SCAPE.near, OPEN_SCAPE.far]) {
    assert.equal(m.bytes.length, m.win.n * m.win.n);
    assert.ok((m.bytes[0] - 128) * m.stepM > 24);
  }
});

test('its horizon is level water all round', () => {
  const { data } = hillMesh(OPEN_SCAPE.hills);
  for (let i = 2; i < data.length; i += 5) assert.ok(data[i] <= 0);
});

test('it lies round the course, in the course\'s own scale', () => {
  const v = openWater({ x: 500, y: -40 }, 4, 1);
  assert.deepEqual(v.toWorld(0.5, 0.5), { x: 500, y: -40 });
  assert.equal(v.toWorld(1, 0).x - v.toWorld(0, 0).x, 12288 * 4);
  assert.deepEqual(v.toWorldLatLng(0, 0), { x: 500, y: -40 });
});
