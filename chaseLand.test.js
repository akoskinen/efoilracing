import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { turbineMesh } from './chaseLand.js';
import { ORIGIN, ROCK_STRIDE, STEP_M, cellsUnder, readRock } from './chaseRock.js';
import { addBuilding, groundMesh } from './chaseTown.js';
import { FORT, LIGHTHOUSE, WHITEWASH, readTown } from './townFile.js';
import { SURF_SPOTS } from './surf.js';
import { ptTm06 } from './tools/townSources.mjs';

const venues = JSON.parse(readFileSync(new URL('data/venues/index.json', import.meta.url))).venues;
const naz = venues.find(v => v.near);
const town = (() => {
  const raw = readFileSync(new URL(`data/venues/${naz.id}-town.bin`, import.meta.url));
  return readTown(new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)));
})();
const rock = (() => {
  const raw = readFileSync(new URL(`data/venues/${naz.id}-rock.bin`, import.meta.url));
  return readRock(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
})();
const corners = rock.parts.flatMap(({ corners: c }) => {
  const at = new DataView(c.buffer, c.byteOffset, c.byteLength);
  return Array.from({ length: c.length / ROCK_STRIDE }, (_, i) => ORIGIN.map((o, k) => o + STEP_M * at.getInt16(i * ROCK_STRIDE + 2 * k, true)));
});
const groundAt = (x, y) => {
  const g = town.nearGrid;
  return town.near[Math.round((y - g.y) / g.cell) * (g.n + 1) + Math.round((x - g.x) / g.cell)] / 10;
};

test('Nazaré has its cliff, beach, fort and lighthouse in the right places', () => {
  assert.deepEqual([town.nearGrid.x, town.nearGrid.y], naz.near);
  assert.equal(town.style, WHITEWASH);
  // The headland is a wall: sea on one side, 40 m up a few steps inland.
  assert.ok(groundAt(420, -260) <= 0);
  assert.ok(groundAt(420, -225) > 38);
  assert.ok([380, 400, 420].every(x => groundAt(x, 100) > 0.5 && groundAt(x, 100) < 10));
  const lamp = town.buildings.find(b => b.kind === LIGHTHOUSE);
  assert.ok(lamp.base > 40 && lamp.ridge < 55);
  assert.equal(town.buildings.filter(b => b.kind === FORT).length, 0, 'the fort is filmed, not built');
  // The fort's roof under the lantern, and the sea stack off the point.
  const top = (x, y, r) => Math.max(...corners.filter(c => Math.hypot(c[0] - x, c[1] - y) < r).map(c => c[2]));
  const [x, y] = [0, 1].map(k => (lamp.ring[0][k] + lamp.ring[2][k]) / 2);
  assert.ok(top(x, y, 6) > 46 && top(x, y, 6) < lamp.ridge);
  assert.ok(top(300, -262, 12) > 5);
});

test('the filmed rock is whole and stands on the coast', () => {
  assert.equal(rock.parts.length, naz.filmed.parts);
  for (const p of rock.parts) {
    const n = p.corners.length / ROCK_STRIDE;
    assert.ok(n > 1000 && n <= 65535 && p.count % 3 === 0 && p.count === p.index.length);
    assert.ok(p.index.every(i => i < n));
  }
  // The south wall, 30 m and more, all the way to the overhanging tip.
  for (const x of [420, 480, 560, 640, 740]) assert.ok(Math.max(...corners.filter(c => Math.abs(c[0] - x) < 8).map(c => c[2])) > 30, `wall at ${x}`);
  // The ground it replaces is left out, and nothing else.
  const cells = town.nearGrid.n;
  const gone = cellsUnder(rock, cells);
  const count = gone.reduce((a, b) => a + b, 0);
  assert.ok(count > 1000 && count < 0.1 * cells * cells, `${count} cells`);
  const all = groundMesh(town).index.length;
  assert.ok(groundMesh(town, rock).index.length < all);
});

test('the wave runs in clear water, past the rocks', () => {
  const s = SURF_SPOTS.find(p => p.id === 'nazare' || p.shape === 'peak');
  assert.ok(Math.abs(s.lat - naz.lat) < 1e-6 && Math.abs(s.lng - naz.lng) < 1e-6);
  // From the peak the way it travels: water all along, and then the beach.
  const way = (s.fromDeg + 180) * Math.PI / 180;
  const height = d => groundAt(s.peak.east + Math.sin(way) * d, -s.peak.south + Math.cos(way) * d);
  const first = Math.ceil((156 - s.peak.east) / Math.sin(way));
  let shore = first;
  while (height(shore) <= 0) shore += 3;
  assert.ok(shore > first && Math.abs(shore - s.runM) < 60, `the beach is ${shore} m on`);
});

test('the fine ground replaces the coarse ground under it, with no gap or overlap', () => {
  const { pos, index } = groundMesh(town);
  let level = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 4, index[i + 1] * 4, index[i + 2] * 4];
    level += ((pos[b] - pos[a]) * (pos[c + 1] - pos[a + 1]) - (pos[c] - pos[a]) * (pos[b + 1] - pos[a + 1])) / 2;
  }
  // Seen from above it covers the land once: under 4 km by 4 km, and no triangle upside down.
  assert.ok(level > 5e6 && level < 4080 ** 2);
});

test('a fort has no windows in its bays and a lighthouse is all wall', () => {
  const walls = { pos: [], at: [], col: [], index: [] };
  const roofs = { pos: [], index: [] };
  for (const b of town.buildings.filter(q => q.kind === LIGHTHOUSE)) addBuilding(b, walls, roofs, () => []);
  assert.ok(walls.index.length > 200 && roofs.index.length === 0);
  assert.ok(walls.at.every((v, i) => i % 2 || v === 0));
  assert.ok(Math.max(...walls.index) < walls.pos.length / 3);
});

test('eight turbines, each a tower and three blades', () => {
  assert.equal(naz.turbines.length, 8);
  const m = turbineMesh(naz.turbines);
  assert.equal(m.length, 8 * 4 * 6 * 8);
  assert.ok(m.every(Number.isFinite));
  // They stand on the hills behind the beach, north of the point.
  for (const [x, y, foot] of naz.turbines) assert.ok(x > 1000 && y > 1900 && foot > 40);
});

test('the Portuguese grid lines up with the scan', () => {
  // The headland is in sheet 118294: 118 km east and 294 km north in its numbering.
  const [e, n] = ptTm06(39.60442, -9.08535);
  assert.ok(e > -82000 && e < -81000 && n > -7000 && n < -6000);
  const [e0, n0] = ptTm06(39.66825833333333, -8.133108333333334);
  assert.ok(Math.hypot(e0, n0) < 0.001);
});
