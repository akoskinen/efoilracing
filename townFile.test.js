import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { FAR_GRID, NEAR_GRID, PITCHED, TOWER, packTown, readTown } from './townFile.js';

const venues = JSON.parse(readFileSync(new URL('data/venues/index.json', import.meta.url))).venues;

test('a town survives being packed and read', () => {
  const far = new Array((FAR_GRID.n + 1) ** 2).fill(-5);
  const near = new Array((NEAR_GRID.n + 1) ** 2).fill(12);
  const b = { kind: PITCHED, seed: 7, base: 1.2, eave: 9.5, ridge: 11.3, ring: [[-3, 0], [4.5, 0], [4.5, 6]] };
  const back = readTown(packTown({ far, near, buildings: [b, { ...b, kind: TOWER }] }));
  assert.equal(back.near[0], 12);
  assert.deepEqual(back.buildings[0], b);
  assert.equal(back.buildings[1].kind, TOWER);
});

test('the near grid sits on corners of the far grid', () => {
  for (const k of ['x', 'y']) assert.equal((NEAR_GRID[k] - FAR_GRID[k]) % FAR_GRID.cell, 0);
  assert.equal(FAR_GRID.cell % NEAR_GRID.cell, 0);
  assert.equal(NEAR_GRID.n * NEAR_GRID.cell % FAR_GRID.cell, 0);
});

test('every baked town is there, sound, and under 10 MB', () => {
  const towns = venues.filter(v => v.town);
  assert.ok(towns.length);
  for (const v of towns) {
    let size = 0;
    for (const f of ['.bin', '-near.jpg', '-far.jpg']) {
      const at = new URL(`data/venues/${v.id}-town${f}`, import.meta.url);
      assert.ok(existsSync(at), at.pathname);
      size += readFileSync(at).length;
    }
    assert.ok(size < 10e6);
    const raw = readFileSync(new URL(`data/venues/${v.id}-town.bin`, import.meta.url));
    const town = readTown(new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)));
    assert.ok(town.buildings.length > 1000);
    for (const b of town.buildings) {
      assert.ok(b.ring.length >= 3 && b.eave > b.base && b.ridge >= b.eave);
      assert.ok(b.ring.every(([x, y]) => Math.abs(x) <= 2048 && Math.abs(y) <= 2048));
    }
    // The course itself is on open water.
    const mid = (-FAR_GRID.y / FAR_GRID.cell) * (FAR_GRID.n + 1) - FAR_GRID.x / FAR_GRID.cell;
    assert.ok(town.far[mid + 10] <= 0);
  }
});
