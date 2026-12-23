// Bake a French venue's town: real ground, buildings and an aerial photo.
//
//   node tools/bakeTown.mjs <venue id> [cache folder]
//
// Reads IGN's open data (Géoplateforme, no key): LiDAR HD ground (MNT) and
// surface (MNS) heights, BD TOPO building outlines and BD ORTHO photos.
// Writes data/venues/<id>-town.bin (townFile.js), <id>-town-near.jpg and
// <id>-town-far.jpg, and marks the venue in index.json. Downloads about
// 100 MB once into the cache folder.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FAR_GRID, NEAR_GRID, FLAT, PITCHED, TOWER, packTown, spanOf } from '../townFile.js';

const OUT = new URL('../data/venues/', import.meta.url);
const indexFile = new URL('index.json', OUT);
const index = JSON.parse(readFileSync(indexFile, 'utf8'));
const venue = index.venues.find(v => v.id === process.argv[2]);
if (!venue) throw new Error('usage: node tools/bakeTown.mjs <venue id> [cache folder]');
const cache = process.argv[3] || join(tmpdir(), `town-${venue.id}`);
mkdirSync(cache, { recursive: true });

// The same metres as trackSchema.js.
const M = 111320;
const C = Math.cos(venue.lat * Math.PI / 180);
const box = (x0, y0, x1, y1) =>
  [venue.lat + y0 / M, venue.lng + x0 / (M * C), venue.lat + y1 / M, venue.lng + x1 / (M * C)].join(',');

async function get(name, url) {
  const file = join(cache, name);
  if (existsSync(file)) return readFileSync(file);
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(90000), headers: { 'User-Agent': 'venue-bake/1.0' } });
      const body = Buffer.from(await res.arrayBuffer());
      if (!res.ok || /xml/.test(res.headers.get('content-type') || '')) throw new Error(`${res.status} ${body.toString('utf8', 0, 200)}`);
      writeFileSync(file, body);
      return body;
    } catch (err) {
      if (i >= 5) throw err;
      await new Promise(r => setTimeout(r, 1500 * i));
    }
  }
}

const WMS = 'https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:4326';
const WFS = 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&TYPENAMES=BDTOPO_V3:batiment';
const R = 2048;

/** A height model as four quarters; at(x, y) in metres, NaN where it has none. */
async function heights(name, layer, step) {
  const n = R / step + 1;
  const quarters = await Promise.all([[0, 0], [1, 0], [0, 1], [1, 1]].map(async ([qx, qy]) => {
    const x0 = -R + qx * R;
    const y0 = -R + qy * R;
    const h = step / 2;
    const b = await get(`${name}_${qx}${qy}.bil`, `${WMS}&LAYERS=IGNF_LIDAR-HD_${layer}_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93`
      + `&BBOX=${box(x0 - h, y0 - h, x0 + R + h, y0 + R + h)}&WIDTH=${n}&HEIGHT=${n}&FORMAT=${encodeURIComponent('image/x-bil;bits=32')}`);
    return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  }));
  return (x, y) => {
    const qx = x >= 0 ? 1 : 0;
    const qy = y >= 0 ? 1 : 0;
    const i = Math.round((x + R - qx * R) / step);
    const j = Math.round((R - (y + R - qy * R)) / step);
    if (i < 0 || j < 0 || i >= n || j >= n) return NaN;
    const v = quarters[qy * 2 + qx][j * n + i];
    return v > -20 && v < 4000 ? v : NaN;
  };
}

const photo = (name, g) => get(name, `${WMS}&LAYERS=HR.ORTHOIMAGERY.ORTHOPHOTOS&BBOX=${box(g.x, g.y, g.x + spanOf(g), g.y + spanOf(g))}&WIDTH=2048&HEIGHT=2048&FORMAT=image/jpeg`);

async function outlines() {
  const all = [];
  for (let at = 0; ; at += 5000) {
    const d = JSON.parse(await get(`bat_${at}.json`, `${WFS}&COUNT=5000&STARTINDEX=${at}&SORTBY=cleabs&BBOX=${box(-R, -R, R, R)},urn:ogc:def:crs:EPSG::4326`));
    all.push(...d.features);
    if (d.features.length < 5000) return all;
  }
}

const [mnt, mns, feats, nearJpg, farJpg] = await Promise.all([
  heights('mnt', 'MNT', 2), heights('mns', 'MNS', 1), outlines(), photo('near.jpg', NEAR_GRID), photo('far.jpg', FAR_GRID)
]);

// The Mediterranean stands at 0 to 0.2 m in these heights.
const SEA = 0.35;
const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];

function inside(ring, x, y) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
const area = r => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

/** Drop corners that change the outline by less than `tol` metres. */
function tidy(ring, tol) {
  const r = ring.slice();
  for (let i = 0; r.length > 3 && i < r.length;) {
    const a = r[(i + r.length - 1) % r.length];
    const b = r[i];
    const c = r[(i + 1) % r.length];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const off = len < 0.1 ? 0 : Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / len;
    if (off < tol) r.splice(i, 1); else i++;
  }
  return r;
}

const built = new Uint8Array((2 * R) ** 2);
const buildings = [];
let towers = 0;
for (const f of feats) {
  if (f.properties.etat_de_l_objet !== 'En service') continue;
  const polys = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates];
  for (const [outer] of polys) {
    let ring = outer.slice(0, -1).map(([lng, lat]) => [(lng - venue.lng) * M * C, (lat - venue.lat) * M]);
    if (ring.some(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) > R - 12)) continue;
    if (area(ring) < 0) ring.reverse();
    ring = tidy(ring, 0.35);
    const size = area(ring);
    if (ring.length < 3 || size < 14) continue;
    const xs = ring.map(p => p[0]);
    const ys = ring.map(p => p[1]);
    const cells = [];
    for (let y = Math.floor(Math.min(...ys)) + 0; y <= Math.max(...ys); y++) {
      for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
        if (!inside(ring, x, y)) continue;
        built[(y + R) * 2 * R + x + R] = 1;
        const z = mns(x, y);
        if (Number.isFinite(z)) cells.push([x, y, z]);
      }
    }
    if (cells.length < 6) continue;
    const top = cells.map(c => c[2]).sort((a, b) => a - b);
    const foot = ring.map(([x, y]) => mnt(x, y)).filter(Number.isFinite);
    if (!foot.length) continue;
    const base = Math.min(...foot);
    let eave = pct(top, 0.3);
    let ridge = pct(top, 0.93);
    // Demolished since, or a scan of the street beside it.
    if (pct(top, 0.6) - base < 2.2) continue;
    const seed = Math.abs(Math.round(ring[0][0] * 7.3 + ring[0][1] * 13.7)) % 256;
    // A bell tower: a small part of the roof standing well above the rest.
    const high = cells.filter(c => c[2] > ridge + 5 && c[2] > base + 14);
    if (high.length >= 9 && high.length < 140 && /Eglise|Chapelle|Tour/.test(f.properties.nature)) {
      const cx = high.reduce((s, c) => s + c[0], 0) / high.length;
      const cy = high.reduce((s, c) => s + c[1], 0) / high.length;
      const half = Math.sqrt(high.length) / 2;
      const zs = high.map(c => c[2]).sort((a, b) => a - b);
      towers++;
      console.log(`tower at ${cx.toFixed(0)}, ${cy.toFixed(0)}: ${(2 * half).toFixed(0)} m wide, top ${zs.at(-1).toFixed(0)} m`);
      buildings.push({
        kind: TOWER, seed, base, eave: pct(zs, 0.45), ridge: zs.at(-1),
        ring: [[cx - half, cy - half], [cx + half, cy - half], [cx + half, cy + half], [cx - half, cy + half]]
      });
    }
    let kind = PITCHED;
    if (ridge - eave < 0.9) {
      kind = FLAT;
      eave = ridge = pct(top, 0.5);
    }
    ridge = Math.min(ridge, eave + 6);
    buildings.push({ kind, seed, base: base - 0.8, eave, ridge, ring });
  }
}

/** Ground, plus the tree tops where a wood closes over it. Below the sea: -1. */
function groundAt(x, y, reach) {
  let sum = 0;
  let n = 0;
  for (const dx of [-reach, 0, reach]) for (const dy of [-reach, 0, reach]) {
    const z = mnt(x + dx, y + dy);
    if (Number.isFinite(z)) { sum += z; n++; }
  }
  const z = mnt(x, y);
  if (!n || !Number.isFinite(z)) return NaN;
  return z < SEA ? Math.min(z - SEA, -0.05) : (reach ? Math.max(sum / n, SEA + 0.05) : z);
}
function woodsAt(x, y) {
  const over = [];
  for (let dy = -10; dy <= 10; dy += 2) {
    for (let dx = -10; dx <= 10; dx += 2) {
      const i = (Math.round(y + dy) + R) * 2 * R + Math.round(x + dx) + R;
      if (built[i]) return 0;
      over.push(mns(x + dx, y + dy) - mnt(x + dx, y + dy));
    }
  }
  over.sort((a, b) => a - b);
  const mid = pct(over, 0.5);
  return Number.isFinite(mid) && mid > 2 ? Math.min(mid, 14) : 0;
}

/** Sinks scraps of land too small to be real: boats and buoys the scan caught. */
function sinkScraps(z, w, cell) {
  const seen = new Uint8Array(z.length);
  let sunk = 0;
  for (let k = 0; k < z.length; k++) {
    if (seen[k] || !(z[k] > 0)) continue;
    const patch = [k];
    seen[k] = 1;
    for (let q = 0; q < patch.length; q++) {
      const at = patch[q];
      const i = at % w;
      for (const to of [i ? at - 1 : -1, i < w - 1 ? at + 1 : -1, at - w, at + w]) {
        if (to < 0 || to >= z.length || seen[to] || !(z[to] > 0)) continue;
        seen[to] = 1;
        patch.push(to);
      }
    }
    if (patch.length * cell * cell > 700) continue;
    for (const at of patch) z[at] = -0.5;
    sunk++;
  }
  return sunk;
}

const side = FAR_GRID.n + 1;
const farZ = new Float64Array(side * side);
const woods = new Float64Array(side * side);
for (let j = 0; j < side; j++) {
  for (let i = 0; i < side; i++) {
    const x = FAR_GRID.x + i * FAR_GRID.cell;
    const y = FAR_GRID.y + j * FAR_GRID.cell;
    const z = groundAt(x, y, 0);
    woods[j * side + i] = z > 1 ? woodsAt(x, y) : 0;
    farZ[j * side + i] = Number.isFinite(z) ? z : -3;
  }
}
sinkScraps(farZ, side, FAR_GRID.cell);
const mix = (g, x, y) => {
  const u = Math.min(FAR_GRID.n - 1e-6, (x - FAR_GRID.x) / FAR_GRID.cell);
  const v = Math.min(FAR_GRID.n - 1e-6, (y - FAR_GRID.y) / FAR_GRID.cell);
  const i = Math.floor(u);
  const j = Math.floor(v);
  const k = j * side + i;
  const a = g[k] + (g[k + 1] - g[k]) * (u - i);
  const b = g[k + side] + (g[k + side + 1] - g[k + side]) * (u - i);
  return a + (b - a) * (v - j);
};
const near = [];
for (let j = 0; j <= NEAR_GRID.n; j++) {
  for (let i = 0; i <= NEAR_GRID.n; i++) {
    const x = NEAR_GRID.x + i * NEAR_GRID.cell;
    const y = NEAR_GRID.y + j * NEAR_GRID.cell;
    const edge = i === 0 || j === 0 || i === NEAR_GRID.n || j === NEAR_GRID.n;
    const z = edge ? mix(farZ, x, y) : groundAt(x, y, 0);
    near.push(Number.isFinite(z) ? z : -3);
  }
}
console.log(`${sinkScraps(near, NEAR_GRID.n + 1, NEAR_GRID.cell)} scraps sunk`);
for (let k = 0; k < near.length; k++) {
  const x = NEAR_GRID.x + (k % (NEAR_GRID.n + 1)) * NEAR_GRID.cell;
  const y = NEAR_GRID.y + Math.floor(k / (NEAR_GRID.n + 1)) * NEAR_GRID.cell;
  near[k] = Math.round(10 * (near[k] + (near[k] > 0 ? mix(woods, x, y) : 0)));
}
const far = Array.from(farZ, (z, k) => Math.round(10 * (z + woods[k])));

const data = packTown({ far, near, buildings });
writeFileSync(new URL(`${venue.id}-town.bin`, OUT), Buffer.from(data.buffer));
writeFileSync(new URL(`${venue.id}-town-near.jpg`, OUT), nearJpg);
writeFileSync(new URL(`${venue.id}-town-far.jpg`, OUT), farJpg);
venue.town = true;
writeFileSync(indexFile, JSON.stringify(index, null, 1).replace(/\[\s+([-\d.,\s]+?)\s+\]/g, (_, n) => `[${n.replace(/\s+/g, ' ')}]`) + '\n');
const count = k => buildings.filter(b => b.kind === k).length;
console.log(`${buildings.length} buildings (${count(PITCHED)} pitched, ${count(FLAT)} flat, ${towers} towers), ${(data.byteLength / 1024).toFixed(0)}k, photos ${(nearJpg.length / 1024).toFixed(0)}k and ${(farJpg.length / 1024).toFixed(0)}k`);
