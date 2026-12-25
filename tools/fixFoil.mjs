////////////////////////////////////////////////////////////
// fixFoil.mjs — reshape the foil in assets/board/efoil.glb, once.
//
//   node tools/fixFoil.mjs
//
// The scanned board is one welded skin. This moves the front wing forward, so
// its leading edge is the foremost edge and the fuselage ends inside it
// (Antti, 25 December 2026: there is no tip ahead of the wing), and cuts the folded
// propeller out as parts of its own: `hub`, `bladeR` and `bladeL`, which
// chaseBoard3d.js turns. Everything is in model units, half a metre each.
// It marks the file, and does nothing to one it has already done.
////////////////////////////////////////////////////////////

import fs from 'node:fs';
import { PROP } from '../propeller.js';

const FILE = new URL('../assets/board/efoil.glb', import.meta.url);
const file = fs.readFileSync(FILE);
const jsonLen = file.readUInt32LE(12);
const json = JSON.parse(file.subarray(20, 20 + jsonLen));
const bin = file.subarray(28 + jsonLen);
if (json.asset.extras?.foil) {
  console.log('efoil.glb is already done.');
  process.exit(0);
}

const TYPES = { 5126: ['readFloatLE', 4], 5125: ['readUInt32LE', 4], 5123: ['readUInt16LE', 2] };
function read(index) {
  const a = json.accessors[index];
  const view = json.bufferViews[a.bufferView];
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type];
  const [get, width] = TYPES[a.componentType];
  const stride = view.byteStride || comps * width;
  const start = (view.byteOffset || 0) + (a.byteOffset || 0);
  return Array.from({ length: a.count }, (_, i) =>
    Array.from({ length: comps }, (_, k) => bin[get](start + i * stride + k * width)));
}
const prim = json.meshes[0].primitives[0];
const pos = read(prim.attributes.POSITION);
const nor = read(prim.attributes.NORMAL);
const uv = read(prim.attributes.TEXCOORD_0);
const index = read(prim.indices).map(v => v[0]);
const tris = [];
for (let i = 0; i < index.length; i += 3) tris.push([index[i], index[i + 1], index[i + 2]]);

// --- The front wing ---
const smooth = (lo, hi, v) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };
const FORWARD = 0.164;     // 8.2 cm: the leading edge ends 1.5 cm ahead of where the tip was
const WING_BACK = 0.115;   // where the wing's own skin starts, and its leading edge
const WING_FRONT = 0.334;
for (const p of pos) {
  const [x, y, z] = p;
  if (y > 0.12 || z < 0.1) continue;
  if (y > 0.039) {
    // The fuselage in front of the mast: its end sinks into the wing.
    p[1] = y - 0.016 * smooth(0.2, 0.45, z);
    p[2] = z - 0.007 * smooth(0.2, 0.467, z);
  } else if (Math.abs(x) > 0.0145) p[2] = z + FORWARD;
  // The strip under the fuselage, no wider than that, stays joined to it, and stretches.
  else p[2] = z + FORWARD * Math.max(0, Math.min(1, (z - WING_BACK) / (WING_FRONT - WING_BACK)));
}

// --- The propeller ---
// The scan's skin splits at seams, so follow points by where they are.
const spots = new Map();
const spot = pos.map(p => {
  const key = p.map(v => Math.round(v * 1e4)).join();
  if (!spots.has(key)) spots.set(key, spots.size);
  return spots.get(key);
});
const isTail = i => pos[i][2] < -0.496 && pos[i][1] > 0.12 && pos[i][1] < 0.35;
const tail = tris.filter(t => t.every(isTail));
const root = [...spots.values()];
const find = a => { while (root[a] !== a) a = root[a] = root[root[a]]; return a; };
for (const t of tail) for (const k of [1, 2]) root[find(spot[t[k]])] = find(spot[t[0]]);
const parts = new Map();
for (const t of tail) {
  const r = find(spot[t[0]]);
  if (!parts.has(r)) parts.set(r, []);
  parts.get(r).push(t);
}
const back = ts => Math.min(...ts.flat().map(i => pos[i][2]));
const big = [...parts.values()].filter(ts => ts.length > 50).sort((a, b) => back(a) - back(b));
if (big.length !== 2) throw new Error(`expected the blades and the hub, found ${big.length} parts`);
const [blades, hub] = big;

// The blades touch behind the hub. Cut them apart in the middle, and close the ends.
const add = (p, n, t) => { pos.push(p); nor.push(n); uv.push(t); return pos.length - 1; };
const between = (a, b) => {
  const f = (PROP.x - pos[a][0]) / (pos[b][0] - pos[a][0]);
  const mix = l => l[a].map((v, k) => v + (l[b][k] - v) * f);
  return add(mix(pos), mix(nor), mix(uv));
};
function half(sign) {
  const out = [];
  const rim = [];
  const inside = i => (pos[i][0] - PROP.x) * sign >= 0;
  for (const t of blades) {
    const poly = [];
    const cut = [];
    t.forEach((a, k) => {
      const b = t[(k + 1) % 3];
      if (inside(a)) poly.push(a);
      if (inside(a) !== inside(b)) { const m = between(a, b); poly.push(m); cut.push(m); }
    });
    for (let k = 2; k < poly.length; k++) out.push([poly[0], poly[k - 1], poly[k]]);
    if (cut.length === 2) rim.push(cut);
  }
  const mid = [0, 1, 2].map(k => rim.flat().reduce((s, i) => s + pos[i][k], 0) / (rim.length * 2));
  const c = add(mid, [-sign, 0, 0], uv[rim[0][0]]);
  for (const [a, b] of rim) out.push([c, a, b]);
  return out;
}
const bladeR = half(1);
const bladeL = half(-1);
const gone = new Set([...blades, ...hub]);
const body = tris.filter(t => !gone.has(t));

// Where they went into the motor there are holes now: a low round cap.
const dark = uv[hub[0][0]];
const RINGS = [[0.046, -0.490], [0.042, -0.500], [0.026, -0.508], [0, -0.511]];
const N = 24;
const ring = RINGS.map(([r, z]) => Array.from({ length: r ? N : 1 }, (_, k) => {
  const a = k / N * 2 * Math.PI;
  const n = [Math.cos(a) * r / 0.05, Math.sin(a) * r / 0.05, -1 + r / 0.06];
  const l = Math.hypot(...n);
  return add([PROP.x + Math.cos(a) * r, PROP.y + Math.sin(a) * r, z], n.map(v => v / l), dark);
}));
for (let i = 1; i < ring.length; i++) {
  for (let k = 0; k < N; k++) {
    const a = ring[i - 1][k];
    const b = ring[i - 1][(k + 1) % N];
    if (ring[i].length === 1) hub.push([a, b, ring[i][0]]);
    else hub.push([a, b, ring[i][k]], [b, ring[i][(k + 1) % N], ring[i][k]]);
  }
}

// --- Write it again ---
const image = json.bufferViews[json.images[0].bufferView];
const chunks = [];
const views = [];
let size = 0;
const put = (buffer, target) => {
  views.push({ buffer: 0, byteOffset: size, byteLength: buffer.length, ...(target ? { target } : null) });
  const pad = (4 - buffer.length % 4) % 4;
  chunks.push(buffer, Buffer.alloc(pad));
  size += buffer.length + pad;
  return views.length - 1;
};
const floats = list => Buffer.from(new Float32Array(list.flat()).buffer);
const picture = put(bin.subarray(image.byteOffset || 0, (image.byteOffset || 0) + image.byteLength));
const accessors = [];
const give = (bufferView, componentType, type, count, more) =>
  accessors.push({ bufferView, componentType, type, count, ...more }) - 1;
// Drop the points nothing uses any more.
const used = new Map();
const packed = [body, hub, bladeR, bladeL].map(ts => ts.flat().map(i => {
  if (!used.has(i)) used.set(i, used.size);
  return used.get(i);
}));
if (used.size > 65535) throw new Error('too many points for short indices');
const keep = [...used.keys()];
const P = keep.map(i => pos[i]);
const bound = pick => [0, 1, 2].map(k => pick(P.map(p => Math.fround(p[k]))));
const attributes = {
  POSITION: give(put(floats(P), 34962), 5126, 'VEC3', P.length,
    { min: bound(l => l.reduce((a, b) => Math.min(a, b))), max: bound(l => l.reduce((a, b) => Math.max(a, b))) }),
  NORMAL: give(put(floats(keep.map(i => nor[i])), 34962), 5126, 'VEC3', P.length),
  TEXCOORD_0: give(put(floats(keep.map(i => uv[i])), 34962), 5126, 'VEC2', P.length)
};
const names = ['body', 'hub', 'bladeR', 'bladeL'];
json.meshes = [{
  primitives: packed.map((list, k) => ({
    attributes, mode: 4, material: 0, extras: { part: names[k] },
    indices: give(put(Buffer.from(new Uint16Array(list).buffer), 34963), 5123, 'SCALAR', list.length)
  }))
}];
json.images[0].bufferView = picture;
json.accessors = accessors;
json.bufferViews = views;
json.buffers = [{ byteLength: size }];
json.asset.extras = { ...json.asset.extras, foil: 'tools/fixFoil.mjs' };

let text = Buffer.from(JSON.stringify(json));
text = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 0x20)]);
const head = Buffer.alloc(20);
head.write('glTF', 0);
head.writeUInt32LE(2, 4);
head.writeUInt32LE(28 + text.length + size, 8);
head.writeUInt32LE(text.length, 12);
head.write('JSON', 16);
const mid = Buffer.alloc(8);
mid.writeUInt32LE(size, 0);
mid.write('BIN\0', 4);
fs.writeFileSync(FILE, Buffer.concat([head, text, mid, ...chunks]));
console.log(`Body ${body.length}, hub ${hub.length}, blades ${bladeR.length} + ${bladeL.length} triangles, ${P.length} points.`);
