// The water mask, the far hills and the shipped venue files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fillRings, maskAt, maskWindow, mercator, mercatorPerMetre, waterMask, windowTiles } from './waterMask.js';
import { HILL_AZ, HILL_RINGS, HILL_ZOOM, earthDrop, hillRadius, hillRing, terrarium } from './hillRing.js';
import { hillClearM } from './chaseHills.js';
import { VENUE_REACH_M } from './venueScape.js';

const LAT = 43.78;
const LNG = 7.5;
const perM = mercatorPerMetre(LAT);
const at = mercator(LAT, LNG);
// A square ring in metres round the centre, x east and y south.
const square = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]
  .map(([x, y]) => ({ x: at.x + x * perM, y: at.y + y * perM }));
const latLng = (x, y) => [LAT - y / 111320, LNG + x / (111320 * Math.cos(LAT * Math.PI / 180))];

test('the mask is the signed distance to the shore', () => {
  const win = maskWindow(LAT, LNG, 128, 2);
  const bytes = waterMask([{ waters: [[square(-50, -50, 50, 50)]], piers: [] }], win, 0.5);
  const d = (x, y) => maskAt(bytes, win, 0.5, ...latLng(x, y));
  assert.ok(Math.abs(d(0, 0) - 50) < 3, 'the middle is 50 m out');
  assert.ok(Math.abs(d(40, 0) - 10) < 3, 'ten metres from the east bank');
  assert.ok(Math.abs(d(70, 0) + 20) < 3, 'twenty metres inland');
  assert.equal(d(500, 0), null, 'nothing outside the window');
});

test('an island is land and a pier cuts the water', () => {
  const win = maskWindow(LAT, LNG, 128, 2);
  const bytes = waterMask([{
    waters: [[square(-100, -100, 100, 100), square(-60, -20, -20, 20)]],
    piers: [{ area: false, parts: [[square(40, -80, 41, 80)[0], square(40, -80, 41, 80)[3]]] }]
  }], win, 0.5);
  const d = (x, y) => maskAt(bytes, win, 0.5, ...latLng(x, y));
  assert.ok(d(-40, 0) < 0, 'the island');
  assert.ok(d(40, 0) < 1, 'the pier');
  assert.ok(d(70, 0) > 10, 'open water past the pier');
});

test('no water, no mask', () => {
  assert.equal(waterMask([{ waters: [], piers: [] }], maskWindow(LAT, LNG, 32, 2), 0.5), null);
});

test('rings that cross a cell row twice fill once', () => {
  const grid = new Uint8Array(100);
  fillRings(grid, 10, [[{ x: 2, y: 2 }, { x: 8, y: 2 }, { x: 8, y: 8 }, { x: 2, y: 8 }, { x: 2, y: 2 }]], 1);
  assert.equal(grid.reduce((a, b) => a + b, 0), 36);
});

test('the window is covered by its tiles', () => {
  const win = maskWindow(LAT, LNG, 1024, 2);
  const tiles = windowTiles(win, 14);
  assert.ok(tiles.length >= 1 && tiles.length <= 9);
  assert.ok(tiles.every(t => t.z === 14));
});

test('a mountain shows and flat land does not', () => {
  assert.equal(terrarium(128, 0, 0), 0);
  assert.equal(hillRing(LAT, LNG, () => 3), null, 'a plain has no hills');
  assert.equal(hillRing(LAT, LNG, () => NaN), null, 'no terrain, no hills');
  // High ground to the north, sea elsewhere.
  const ring = hillRing(LAT, LNG, lat => (lat > LAT + 0.05 ? 900 : 0));
  const j = HILL_RINGS - 8;
  assert.ok(hillRadius(j) > 8000);
  const north = ring[j * HILL_AZ + HILL_AZ * 3 / 4];
  const south = ring[j * HILL_AZ + HILL_AZ / 4];
  assert.ok(north > 8000, 'north is 900 m high, in decimetres');
  assert.equal(south, 0);
  assert.ok(earthDrop(32000) > 50 && earthDrop(32000) < 80);
  assert.equal(HILL_ZOOM, 10);
});

test('the rider never ends up under a hill', () => {
  // Every corner of the mesh cell over the rider, and of its neighbours, is
  // close enough to be flat, wherever the ride goes.
  for (let away = 0; away <= 20000; away += 50) {
    let j = 0;
    while (j < HILL_RINGS - 2 && hillRadius(j + 1) < away) j++;
    if (away < hillRadius(0)) continue;
    const half = Math.PI / HILL_AZ;
    for (const ring of [j, j + 1]) {
      for (const a of [0, half, 2 * half]) {
        const r = hillRadius(ring);
        const d = Math.hypot(r * Math.cos(a) - away, r * Math.sin(a));
        assert.ok(d < hillClearM(away), `${away} m out, a corner ${Math.round(d)} m away`);
      }
    }
  }
});

test('every shared track has a shipped venue with its files', () => {
  const { venues } = JSON.parse(fs.readFileSync('data/venues/index.json', 'utf8'));
  const { tracks } = JSON.parse(fs.readFileSync('efoil-tracks-2026.json', 'utf8'));
  for (const v of venues) {
    assert.ok(fs.existsSync(`data/venues/${v.id}-near.png`), v.name);
    assert.ok(fs.existsSync(`data/venues/${v.id}-far.png`), v.name);
    if (v.hills) assert.equal(fs.statSync(`data/venues/${v.id}-hills.bin`).size, HILL_AZ * HILL_RINGS * 2, v.name);
    assert.ok(v.tint.length === 3 && v.tint.every(c => c > 0 && c < 0.4), v.name);
    assert.ok(v.seeM >= 1 && v.seeM <= 20, `${v.name}: how clear is the water?`);
  }
  for (const t of Object.values(tracks)) {
    const o = t.geo && t.geo.origin;
    if (!o) continue;
    const near = venues.some(v => Math.hypot((v.lat - o.lat) * 111320,
      (v.lng - o.lng) * 111320 * Math.cos(o.lat * Math.PI / 180)) < VENUE_REACH_M);
    assert.ok(near, `${t.name} has no water map: run node tools/bakeVenues.mjs`);
  }
});
