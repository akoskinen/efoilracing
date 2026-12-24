// Prepare the water mask and the far hills for every course venue.
//
//   node tools/bakeVenues.mjs [tracks.json ...]
//
// Reads the courses' places, fetches OpenStreetMap water (OpenFreeMap vector
// tiles) and terrain heights (AWS Terrain Tiles), and writes data/venues/:
// index.json, <id>-near.png, <id>-far.png and <id>-hills.bin. What was set by hand
// in index.json is kept: `tint`, the water's colour, and `shoalM`, how far out
// the photo shows through; and `town`, set by bakeTown.mjs. Run it again when a new venue is added; a
// course without one still works, but loads its water live.
import { deflateSync, inflateSync } from 'node:zlib';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { maskAt, maskWindow, readWater, waterMask, windowTiles } from '../waterMask.js';
import { HILL_FAR_M, HILL_ZOOM, hillRing, terrarium } from '../hillRing.js';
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

function crc(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

/** 8-bit grey PNG. */
function greyPng(bytes, n) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(n, 0);
  head.writeUInt32BE(n, 4);
  head[8] = 8;
  const raw = Buffer.alloc(n * (n + 1));
  for (let y = 0; y < n; y++) {
    raw[y * (n + 1)] = 2;
    for (let x = 0; x < n; x++) raw[y * (n + 1) + 1 + x] = bytes[y * n + x] - (y ? bytes[(y - 1) * n + x] : 0);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))
  ]);
}

/** Pixels of an 8-bit RGB or RGBA PNG without interlacing, as terrain tiles are. */
function readPng(buf) {
  let at = 8;
  let w = 0;
  let h = 0;
  let ch = 3;
  const idat = [];
  while (at < buf.length) {
    const len = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    const data = buf.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      if (data[8] !== 8 || (data[9] !== 2 && data[9] !== 6) || data[12]) throw new Error('unexpected PNG');
      ch = data[9] === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(data);
    at += len + 12;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const row = w * ch;
  const px = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let i = 0; i < row; i++) {
      const a = i >= ch ? px[y * row + i - ch] : 0;
      const b = y ? px[(y - 1) * row + i] : 0;
      const c = y && i >= ch ? px[(y - 1) * row + i - ch] : 0;
      let p = 0;
      if (f === 1) p = a;
      else if (f === 2) p = b;
      else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) {
        const e = a + b - c;
        const [pa, pb, pc] = [Math.abs(e - a), Math.abs(e - b), Math.abs(e - c)];
        p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[y * row + i] = raw[y * (row + 1) + 1 + i] + p;
    }
  }
  return { w, h, ch, px };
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
  for (const [name, spec] of [['near', NEAR], ['far', FAR]]) {
    const win = maskWindow(v.lat, v.lng, spec.n, spec.cellM);
    const tiles = await Promise.all(windowTiles(win, WATER_TILES[name]).map(async t =>
      readWater(new Uint8Array(await (await get(fill(source, t))).arrayBuffer()), t)));
    const mask = waterMask(tiles, win, spec.stepM);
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
  const old = before.find(b => b.id === id);
  return { id, lat: v.lat, lng: v.lng, name: v.names[0], hills: !!ring, ...(old?.tint ? { tint: old.tint } : {}), ...(old?.shoalM ? { shoalM: old.shoalM } : {}), ...(old?.town ? { town: true } : {}) };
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
