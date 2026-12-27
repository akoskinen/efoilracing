// Prepare the water mask and the far hills for every course venue.
//
//   node tools/bakeVenues.mjs [tracks.json ...]
//
// Reads the courses' places, fetches OpenStreetMap water (OpenFreeMap vector
// tiles) and terrain heights (AWS Terrain Tiles), and writes data/venues/:
// index.json, <id>-near.png, <id>-far.png and <id>-hills.bin. What was set by hand
// in index.json is kept: `tint`, the water's colour, `shoalM`, how far out the
// photo shows through, and `shoreFromLand` (bakeShore.mjs); and `town`, set by
// bakeTown.mjs. Run it again when a new venue is added; a
// course without one still works, but loads its water live.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { maskAt, maskWindow, readWater, waterMask, windowTiles } from '../waterMask.js';
import { HILL_FAR_M, HILL_ZOOM, hillRing, terrarium } from '../hillRing.js';
import { greyPng, readPng } from './png.mjs';
import { shoreFromLand } from './bakeShore.mjs';
import { FAR, NEAR, VENUE_REACH_M, WATER_TILES, terrainTiles, terrainSampler } from '../venueScape.js';

const OUT = new URL('../data/venues/', import.meta.url);
const files = process.argv.slice(2);
if (!files.length) files.push(new URL('../efoil-tracks-2026.json', import.meta.url).pathname);

async function get(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'venue-bake/1.0' } });
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return res;
    } catch (err) {
      if (i >= tries) throw err;
      await new Promise(r => setTimeout(r, 1000 * i));
    }
  }
}

const metres = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180));

const places = [];
for (const file of files) {
  const lib = JSON.parse(readFileSync(file, 'utf8'));
  for (const t of Object.values(lib.tracks || lib)) {
    const at = t.track?.geo?.origin || t.geo?.origin || t.place;
    if (at && Number.isFinite(at.lat)) places.push({ lat: at.lat, lng: at.lng, name: t.name });
  }
}
const venues = [];
for (const p of places) {
  const near = venues.find(v => metres(v, p) < VENUE_REACH_M);
  if (near) near.names.push(p.name);
  else venues.push({ lat: p.lat, lng: p.lng, names: [p.name] });
}

const indexFile = new URL('index.json', OUT);
const before = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, 'utf8')).venues : [];
mkdirSync(OUT, { recursive: true });
const source = (await (await get('https://tiles.openfreemap.org/planet')).json()).tiles[0];
const fill = (url, t) => url.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y);

async function bake(v) {
  const id = `${v.lat.toFixed(3)}_${v.lng.toFixed(3)}`;
  const note = [];
  const old = before.find(b => b.id === id);
  for (const [name, spec] of [['near', NEAR], ['far', FAR]]) {
    const win = maskWindow(v.lat, v.lng, spec.n, spec.cellM);
    const tiles = await Promise.all(windowTiles(win, WATER_TILES[name]).map(async t =>
      readWater(new Uint8Array(await (await get(fill(source, t))).arrayBuffer()), t)));
    let mask = waterMask(tiles, win, spec.stepM);
    if (mask && old?.shoreFromLand) mask = shoreFromLand(id, v, mask, win, spec.stepM);
    if (!mask) throw new Error(`no water near ${v.names[0]}`);
    const shore = maskAt(mask, win, spec.stepM, v.lat, v.lng);
    const png = greyPng(mask, spec.n);
    writeFileSync(new URL(`${id}-${name}.png`, OUT), png);
    note.push(`${name} ${(png.length / 1024).toFixed(0)}k, course ${shore.toFixed(0)} m from shore`);
  }
  const heights = await Promise.all(terrainTiles(v.lat, v.lng, HILL_FAR_M, HILL_ZOOM).map(async t =>
    ({ ...t, ...readPng(Buffer.from(await (await get(t.url)).arrayBuffer())) })));
  const ring = hillRing(v.lat, v.lng, terrainSampler(heights, HILL_ZOOM, terrarium));
  if (ring) writeFileSync(new URL(`${id}-hills.bin`, OUT), Buffer.from(ring.buffer));
  note.push(ring ? `hills to ${Math.max(...ring) / 10} m` : 'flat');
  console.log(v.names[0], '|', note.join(' | '));
  return { ...old, id, lat: v.lat, lng: v.lng, name: v.names[0], hills: !!ring };
}

const done = [];
const queue = venues.slice();
await Promise.all([0, 1, 2].map(async () => {
  while (queue.length) {
    const v = queue.shift();
    try { done.push(await bake(v)); } catch (err) { console.log('FAILED', v.names[0], err.message); }
  }
}));
done.sort((a, b) => a.id < b.id ? -1 : 1);
writeFileSync(indexFile, JSON.stringify({ venues: done }, null, 1).replace(/\[\s+([-\d.,\s]+?)\s+\]/g, (_, n) => `[${n.replace(/\s+/g, ' ')}]`) + '\n');
console.log(`${done.length} of ${venues.length} venues`);
