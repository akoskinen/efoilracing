import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSwell, openSea, placeSwell, reachFade, slopePush, swellAt, swellWaves, sweep, travelDir, SWELL_REACH_M, swellPeriod, shoreShare } from './swell.js';
import { cameraAt, makeCamera, project, projectHeight } from './chaseCam.js';

const N = 128;
/** A water map: land(x, y) in cells, shore distances in whole cells. */
function map(land, size, stepM = 1) {
  const cellM = size;
  const bytes = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) bytes[y * N + x] = land(x, y) ? 0 : 255;
  }
  return { bytes, stepM, win: { n: N, cellM, x: 0.5 - N * cellM / 2e7, y: 0.5 - N * cellM / 2e7, size: N * cellM / 1e7 } };
}
const at = (g, x, y) => g.bytes[y * g.n + x] / 255;

test('a swell from the south travels north', () => {
  const d = travelDir(180);
  assert.ok(Math.abs(d.x) < 1e-9 && d.y < 0);
  assert.ok(swellWaves({ fromDeg: 180 })[0].ky < 0);
});

test('the slope is the change in height', () => {
  const w = swellWaves({ fromDeg: 145, heightM: 1.2 });
  for (const [x, y, t] of [[3, 7, 1], [120, -80, 9], [-44, 31, 30]]) {
    const e = 0.01;
    const s = swellAt(w, x, y, t);
    assert.ok(Math.abs((swellAt(w, x + e, y, t).h - swellAt(w, x - e, y, t).h) / (2 * e) - s.sx) < 1e-4);
    assert.ok(Math.abs((swellAt(w, x, y + e, t).h - swellAt(w, x, y - e, t).h) / (2 * e) - s.sy) < 1e-4);
  }
});

test('the waves have the height asked for', () => {
  const w = swellWaves({ fromDeg: 0, heightM: 1.2 });
  let sum = 0;
  const many = 20000;
  for (let i = 0; i < many; i++) sum += swellAt(w, i * 7.3, i * 3.1, i * 0.37).h ** 2;
  assert.ok(Math.abs(4 * Math.sqrt(sum / many) - 1.2) < 0.1);
});

test('nothing arrives straight behind a wall, all of it beside it', () => {
  const wet = new Uint8Array(N * N).fill(1);
  for (let x = 40; x < 80; x++) wet[60 * N + x] = 0;
  const out = sweep(wet, N, travelDir(180), () => 1);
  assert.equal(out[30 * N + 60], 0);
  assert.equal(out[90 * N + 60], 1);
  assert.equal(out[30 * N + 20], 1);
});

test('a lake is calm, and a harbour stays flat behind its breakwater', async () => {
  const lake = (x, y) => Math.hypot(x - 64, y - 64) > 20;
  assert.equal(await buildSwell(map(lake, 2), map(lake, 24)), null);
  // Land to the north, open sea to the south, a long wall in the near map.
  const near = map((x, y) => y < 20 || (y >= 60 && y < 64 && x < 100), 2);
  const far = map((x, y) => y < 60, 24);
  const s = await buildSwell(near, far, { fromDeg: 180, heightM: 1 });
  assert.ok(at(s.near, 50, 90) > 0.95, 'open sea');
  assert.ok(at(s.near, 20, 52) < 0.05, 'behind the wall');
  assert.equal(at(s.near, 50, 5), 0, 'on land');
  const placed = placeSwell(s, (x, y) => ({ x: x * 1e7, y: y * 1e7 }), 2);
  const spot = (cx, cy) => [(near.win.x * 1e7 + cx * 2), (near.win.y * 1e7 + cy * 2)];
  assert.equal(placed.heightAt(...spot(20, 52), 4), 0);
  assert.equal(placed.slopeAlong(...spot(20, 52), 0, 4), 0);
  assert.ok([0, 1, 2, 3].some(t => Math.abs(placed.heightAt(...spot(50, 90), t)) > 0.1));
});

test('the open side is found on its own', () => {
  const far = { n: 512, win: { n: 512, cellM: 24 }, shore: new Float32Array(512 * 512) };
  for (let i = 0; i < far.shore.length; i++) far.shore[i] = Math.floor(i / 512) < 240 ? -10 : 10;
  const o = openSea(far);
  assert.ok(Math.abs(o.fromDeg - 180) <= 10);
});

test('down a face the board is pushed, up one it is held back', () => {
  assert.ok(slopePush(-0.05) > 1.5 && slopePush(-0.05) < 2);
  assert.ok(slopePush(0.05) < 0);
  assert.equal(reachFade(SWELL_REACH_M), 0);
  assert.equal(reachFade(50), 1);
});

test('the camera puts things on top of the swell', () => {
  const flat = { lx: 0, ly: 0, scale: 1, pitch: 1.2, bearing: 0, viewW: 800, viewH: 600, distance: 200 };
  const still = makeCamera(flat);
  const cam = makeCamera({ ...flat, sea: () => 12 });
  assert.deepEqual(project(cam, 30, 10), projectHeight(still, 30, 10, 12));
  const local = cameraAt(cam, 30, 10);
  const a = projectHeight(local, 30, 10, 5);
  const b = projectHeight(still, 30, 10, 17);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-9);
  assert.equal(cameraAt(still, 1, 1), still);
});

test('a higher swell is longer, not steeper', () => {
  assert.equal(swellPeriod(0.5), swellPeriod(1.2));
  const steep = h => h / (9.81 * swellPeriod(h) ** 2 / (2 * Math.PI));
  assert.ok(swellPeriod(12) > 15);
  assert.ok(Math.abs(steep(12) - steep(1.2)) < 1e-3);
});

test('near the shore a higher swell is never the lower one, and it lies down at the edge', () => {
  for (const d of [5, 15, 40, 90, 200, 500]) {
    let last = 0;
    for (let h = 0.5; h <= 30; h += 0.5) {
      const here = h * shoreShare(h, d);
      assert.ok(here >= last - 1e-9, `${h} m, ${d} m out`);
      assert.ok(here <= d / 6, `${here} m high ${d} m from the shore`);
      last = here;
    }
  }
  assert.equal(shoreShare(30, 2), 0);
  assert.equal(shoreShare(1.2, 60), 1);
});
