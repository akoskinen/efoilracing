// Finds a venue's trees in the laser scan and writes data/venues/<id>-trees.bin (townTrees.js).
//
//   node tools/bakeTrees.mjs <venue id> [cache folder]
//
// A tree is something tall that is no building and green in the aerial photo.
// Its top is the highest point near, its crown reaches to where the scan drops.
// What kind it is goes by the shape and the place, since the scan doesn't say:
// low by the sea with a small crown is a palm, tall and thin a cypress.
// Same sources and cache as bakeTown.mjs, which has to run first.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FAR_GRID, NEAR_GRID as NEAR_HOME, readTown, spanOf } from '../townFile.js';
import { BROAD, CYPRESS, PALM, packTrees } from '../townTrees.js';
import { sourceFor } from './townSources.mjs';
import { bmp } from './rock/lib.mjs';

const OUT = new URL('../data/venues/', import.meta.url);
const index = JSON.parse(readFileSync(new URL('index.json', OUT), 'utf8'));
const venue = index.venues.find(v => v.id === process.argv[2]);
if (!venue) throw new Error('usage: node tools/bakeTrees.mjs <venue id> [cache folder]');
const cache = process.argv[3] || join(tmpdir(), `town-${venue.id}`);
mkdirSync(cache, { recursive: true });
const NEAR = venue.near ? { ...NEAR_HOME, x: venue.near[0], y: venue.near[1] } : NEAR_HOME;
const M = 111320;
const C = Math.cos(venue.lat * Math.PI / 180);

const { ground, surface, outlines, photo, sea } = await sourceFor(venue)(venue, cache);
const picture = async (name, grid) => {
  await photo(name, grid);
  const out = join(cache, name.replace('.jpg', '.trees.bmp'));
  execFileSync('sips', ['-s', 'format', 'bmp', join(cache, name), '--out', out], { stdio: 'ignore' });
  const b = bmp(out);
  return (x, y) => b.at((x - grid.x) / spanOf(grid) * b.w, (1 - (y - grid.y) / spanOf(grid)) * b.h);
};
const nearAt = await picture('near.jpg', NEAR);
const farAt = await picture('far.jpg', FAR_GRID);
const inNear = (x, y) => x > NEAR.x + 6 && y > NEAR.y + 6 && x < NEAR.x + spanOf(NEAR) - 6 && y < NEAR.y + spanOf(NEAR) - 6;
const colour = (x, y) => (inNear(x, y) ? nearAt : farAt)(x, y);

// The window: the fine grid, and as much again to the east and north.
const X0 = NEAR.x;
const Y0 = NEAR.y;
const W = 2000;
const H = 1500;
const at = (i, j) => j * W + i;
const built = new Uint8Array(W * H);
for (const f of outlines) for (const outer of f.rings) {
  const ring = outer.map(([lng, lat]) => [(lng - venue.lng) * M * C - X0, (lat - venue.lat) * M - Y0]);
  const xs = ring.map(p => p[0]);
  const ys = ring.map(p => p[1]);
  for (let j = Math.max(0, Math.floor(Math.min(...ys))); j <= Math.min(H - 1, Math.max(...ys)); j++) {
    for (let i = Math.max(0, Math.floor(Math.min(...xs))); i <= Math.min(W - 1, Math.max(...xs)); i++) {
      let hit = false;
      for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
        const [xa, ya] = ring[a];
        const [xb, yb] = ring[b];
        if ((ya > j) !== (yb > j) && i < (xb - xa) * (j - ya) / (yb - ya) + xa) hit = !hit;
      }
      if (hit) built[at(i, j)] = 1;
    }
  }
}
const tall = new Float32Array(W * H);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const x = X0 + i;
  const y = Y0 + j;
  const g = ground(x, y);
  const h = surface(x, y) - g;
  tall[at(i, j)] = Number.isFinite(h) && g > sea + 0.6 && !built[at(i, j)] ? h : 0;
}
const isGreen = ([r, g, b]) => g >= r * 0.95 && g > b * 0.98;

const spots = [];
for (let j = 5; j < H - 5; j++) for (let i = 5; i < W - 5; i++) {
  const h = tall[at(i, j)];
  if (h < 2.6 || h > 32) continue;
  const reach = h < 6 ? 2 : h < 14 ? 3 : 4;
  let top = true;
  for (let b = -reach; top && b <= reach; b++) for (let a = -reach; a <= reach; a++) {
    const o = tall[at(i + a, j + b)];
    if (o > h || (o === h && (b < 0 || (b === 0 && a < 0)))) { top = false; break; }
  }
  if (top) spots.push([h, i, j]);
}
spots.sort((a, b) => b[0] - a[0]);
const trees = [];
const taken = new Uint8Array(W * H);
for (const [h, i, j] of spots) {
  if (taken[at(i, j)]) continue;
  let sum = 0;
  let green = 0;
  let seen = 0;
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6;
    let r = 0.5;
    for (; r < 6; r += 0.5) {
      const p = at(Math.round(i + Math.cos(a) * r), Math.round(j + Math.sin(a) * r));
      if (!(tall[p] > 0.45 * h) || built[p]) break;
      seen++;
      if (isGreen(colour(X0 + i + Math.cos(a) * r, Y0 + j + Math.sin(a) * r))) green++;
    }
    sum += r;
  }
  const radius = sum / 12;
  const x = X0 + i;
  const y = Y0 + j;
  if (radius < 0.9 || seen < 6 || green < 0.45 * seen) continue;
  // Far from the course only what the eye can still make out.
  const off = Math.hypot(x - 150, y - 60);
  if (off > 700 && (radius < 2 || h < 5)) continue;
  const base = ground(x, y) - sea;
  const kind = base < 7.5 && radius < 3.6 && h > 3 && h < 16 ? PALM : radius / h < 0.2 && h > 7 ? CYPRESS : BROAD;
  trees.push({ kind, x, y, base, tall: h, radius });
  const keep = Math.max(1.5, radius * 0.75);
  for (let b = -6; b <= 6; b++) for (let a = -6; a <= 6; a++) {
    if (Math.hypot(a, b) < keep && i + a >= 0 && j + b >= 0 && i + a < W && j + b < H) taken[at(i + a, j + b)] = 1;
  }
}
const count = k => trees.filter(t => t.kind === k).length;
console.log(`${trees.length} trees: ${count(PALM)} palms, ${count(CYPRESS)} cypresses, ${count(BROAD)} others;`,
  `${trees.filter(t => Math.hypot(t.x - 150, t.y - 60) < 450).length} within 450 m of the course`);
writeFileSync(new URL(`${venue.id}-trees.bin`, OUT), Buffer.from(packTrees(trees).buffer));
if (!venue.trees) {
  venue.trees = true;
  writeFileSync(new URL('index.json', OUT), JSON.stringify(index, null, 1).replace(/\[\s+([-\d.,\s]+?)\s+\]/g, (_, n) => `[${n.replace(/\s+/g, ' ')}]`) + '\n');
}
