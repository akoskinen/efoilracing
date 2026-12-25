////////////////////////////////////////////////////////////
// fixFoil.mjs — reshape the foil in assets/board/efoil.glb, once.
//
//   git show 774b00b:assets/board/efoil.glb > scan.glb
//   node tools/fixFoil.mjs scan.glb
//
// The scanned board is one welded skin. This moves the front wing forward, so
// its leading edge is the foremost edge and the fuselage ends inside it (Antti,
// 25 December 2026: there is no tip ahead of the wing). The scan's folded
// propeller and the end of its motor are too rough to use: they go, and a new
// end, hub and blades are built here (propeller.js has their measures). The
// blades are drawn out, blade A up and B down, as the parts `hub`, `bladeA` and
// `bladeB`, which chaseBoard3d.js turns and folds. All in model units, half a metre each.
////////////////////////////////////////////////////////////

import fs from 'node:fs';
import { bladeChord, bladeSet, PROP } from '../propeller.js';

const FILE = new URL('../assets/board/efoil.glb', import.meta.url);
if (!process.argv[2]) throw new Error('give the scanned board, see the top of this file');
const file = fs.readFileSync(process.argv[2]);
const jsonLen = file.readUInt32LE(12);
const json = JSON.parse(file.subarray(20, 20 + jsonLen));
const bin = file.subarray(28 + jsonLen);
if (json.asset.extras?.foil) {
  throw new Error('that one has been through here already');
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
// Off with the scan's, and the rounded end of the motor.
const END = -0.446;
const isTail = i => pos[i][2] < END && pos[i][1] > 0.12 && pos[i][1] < 0.35;
const body = tris.filter(t => !t.some(isTail));
const dark = uv[tris.find(t => t.every(i => isTail(i) && pos[i][2] < -0.52))[0]];

// A new piece from rings of points, all alike in number. Smooth, and lit from outside.
const minus = (a, b) => a.map((v, k) => v - b[k]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function loft(rings) {
  const n = rings[0].length;
  const first = pos.length;
  const out = [];
  rings.flat().forEach(p => { pos.push([p[0] + PROP.x, p[1] + PROP.y, p[2] + PROP.z]); nor.push([0, 0, 0]); uv.push(dark); });
  const at = (i, k) => first + i * n + k % n;
  for (let i = 1; i < rings.length; i++) {
    for (let k = 0; k < n; k++) out.push([at(i - 1, k), at(i - 1, k + 1), at(i, k)], [at(i - 1, k + 1), at(i, k + 1), at(i, k)]);
  }
  for (const i of [0, rings.length - 1]) {
    // Its own points, so the end stays flat with a clear edge.
    const mine = rings[i].map(p => { pos.push([p[0] + PROP.x, p[1] + PROP.y, p[2] + PROP.z]); nor.push([0, 0, 0]); uv.push(dark); return pos.length - 1; });
    for (let k = 2; k < n; k++) out.push(i ? [mine[0], mine[k - 1], mine[k]].reverse() : [mine[0], mine[k - 1], mine[k]]);
  }
  // Which way round is outside: by the volume it holds.
  const volume = out.reduce((s, [a, b, c]) => s + dot(minus(pos[a], pos[first]), cross(minus(pos[b], pos[first]), minus(pos[c], pos[first]))), 0);
  if (volume < 0) out.forEach(t => t.reverse());
  for (const t of out) {
    const face = cross(minus(pos[t[1]], pos[t[0]]), minus(pos[t[2]], pos[t[0]]));
    for (const i of t) for (let k = 0; k < 3; k++) nor[i][k] += face[k];
  }
  for (let i = first; i < pos.length; i++) { const l = Math.hypot(...nor[i]) || 1; nor[i] = nor[i].map(v => v / l); }
  return out;
}
const N = 36;
const round = (radius, z) => Array.from({ length: N }, (_, k) =>
  [Math.cos(k / N * 2 * Math.PI) * radius, Math.sin(k / N * 2 * Math.PI) * radius, z - PROP.z]);
// The motor narrows to the hub, which turns.
body.push(...loft([[0.0505, -0.436], [0.0512, -0.439], [0.0512, -0.4445], [0.0502, -0.4480], [0.0432, -0.4760], [0.0415, -0.4770]].map(a => round(...a))));
const hub = loft([[0.0395, -0.4755], [0.0420, -0.4770], [0.0418, -0.4850], [0.0407, -0.4950], [0.0388, -0.5050], [0.0360, -0.5150], [0.0325, -0.5240],
  [0.0287, -0.5320], [0.0255, -0.5375], [0.0235, -0.5395]].map(a => round(...a)));

// A plate square to the hinge pins, from x0 to x1: a line of round ends, `r` thick, between two spots.
function plate(x0, x1, from, to, r) {
  const along = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const edge = [];
  for (const [c, turn] of [[to, -Math.PI / 2], [from, Math.PI / 2]]) {
    for (let k = 0; k <= 8; k++) {
      const a = along + turn + k / 8 * Math.PI;
      edge.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]);
    }
  }
  const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  const ring = (x, f) => edge.map(([y, z]) => [x, mid[0] + (y - mid[0]) * f, mid[1] + (z - mid[1]) * f]);
  const soft = Math.min(0.0012, (x1 - x0) / 4);
  return loft([ring(x0, 0.93), ring(x0 + soft, 1), ring(x1 - soft, 1), ring(x1, 0.93)]);
}
// The tongue that holds both pins, and its foot in the hub.
hub.push(...plate(-0.0048, 0.0048, [-PROP.hinge, 0], [PROP.hinge, 0], 0.0088));
hub.push(...plate(-0.0048, 0.0048, [-0.009, 0.010], [0.009, 0.010], 0.0088));

const mix = (a, b, t) => a + (b - a) * t;
function blade() {
  // Two prongs round the pin.
  const out = [];
  for (const side of [-1, 1]) {
    const x = [side * 0.0054, side * 0.0122].sort((a, b) => a - b);
    out.push(...plate(x[0], x[1], [PROP.hinge, 0], [0.025, 0], 0.0085));
  }
  // The blade itself: sections from the prongs to the tip.
  const rings = [];
  const M = 28;
  const STEPS = 34;
  for (let i = 0; i <= STEPS; i++) {
    const f = mix(0.17, 1, 1 - (1 - i / STEPS) ** 1.7);
    // From a square block at the prongs, twisting into the blade.
    const t = smooth(0.17, 0.36, f);
    const chord = bladeChord(f);
    const thick = f < 0.36 ? mix(0.0150, 0.0062, t) : mix(0.0062, 0.0022, (f - 0.36) / 0.64) * Math.min(1, chord / 0.018);
    const set = bladeSet(f) * smooth(0.14, 0.40, f);
    const bend = 0.045 * chord * t;
    const ring = [];
    for (let k = 0; k < M; k++) {
      const a = k / M * 2 * Math.PI;
      const c = Math.cos(a);
      // Boxy at the root, a thin lens further out.
      const e = mix(0.5, 1, t);
      const u = Math.sign(c) * Math.abs(c) ** e * chord / 2;
      const v = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** e * thick / 2 + bend * (1 - (2 * u / chord) ** 2);
      // The way it goes round is to port (-x). `v` is its front.
      ring.push([-u * Math.cos(set) + v * Math.sin(set), f * PROP.radius, u * Math.sin(set) + v * Math.cos(set)]);
    }
    rings.push(ring);
  }
  out.push(...loft(rings));
  return out;
}
const bladeA = blade();
// The other one is the same, half a turn on.
const twin = new Map();
const bladeB = bladeA.map(t => t.map(i => {
  if (!twin.has(i)) {
    twin.set(i, pos.length);
    pos.push([2 * PROP.x - pos[i][0], 2 * PROP.y - pos[i][1], pos[i][2]]);
    nor.push([-nor[i][0], -nor[i][1], nor[i][2]]);
    uv.push(dark);
  }
  return twin.get(i);
}));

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
const packed = [body, hub, bladeA, bladeB].map(ts => ts.flat().map(i => {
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
const names = ['body', 'hub', 'bladeA', 'bladeB'];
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
console.log(`Body ${body.length}, hub ${hub.length}, blades ${bladeA.length} + ${bladeB.length} triangles, ${P.length} points.`);
