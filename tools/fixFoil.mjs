////////////////////////////////////////////////////////////
// fixFoil.mjs — make the board in assets/board/efoil.glb from the scan.
//
//   git show 774b00b:assets/board/efoil.glb > scan.glb
//   node tools/mastArt.mjs scan.glb foil.jpg
//   node tools/fixFoil.mjs scan.glb [art.jpg or ''] [foil.jpg]
//
// Of the scan, a Lift X, only the mast and the motor body are left. The game
// has the model's +X to starboard, which makes a glTF its own mirror image, so the
// foil is turned over here and the Lift logos on the mast read the right way.
//
// - The scan's wings and fuselage are cut off under the mast. The wings one can
//   choose from, each with its own piece of fuselage, are made in foilShapes.js.
// - The mast's leading edge gets a clean piece over a dent by the motor's nose.
// - The scan's folded propeller and the end of its motor are too rough to use. A
//   new end, hub and blades are built here (propeller.js has their measures).
//   The blades are drawn out, blade A up and B down, as the parts `hub`, `bladeA`
//   and `bladeB`, which chaseBoard3d.js turns and folds.
// - The board is Antti's own, the Lift5 Laird 5'2: lairdShape.mjs has its shape,
//   lairdArt.mjs makes its skin. Without a new art.jpg the skin in the present
//   efoil.glb is kept.
// - The foil's own picture is the scan's, cleaned up by mastArt.mjs. Without a
//   new one the present one is kept, too.
//
// All in model units, half a metre each.
////////////////////////////////////////////////////////////

import fs from 'node:fs';
import { ART, deckAt, MAST_Y, PAD_FROM, PAD_TO, padHalf, PX, section } from './lairdShape.mjs';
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

const smooth = (lo, hi, v) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };

// --- The propeller ---
// Off with the scan's, and the rounded end of the motor.
const END = -0.446;
const isTail = i => pos[i][2] < END && pos[i][1] > 0.12 && pos[i][1] < 0.35;
const dark = uv[tris.find(t => t.every(i => isTail(i) && pos[i][2] < -0.52))[0]];
// Off with the scan's board too: cut the mast where the new one's flare takes over.
const CUT = 1.655;
// And at the foot, inside the new fuselage.
const FOOT = 0.076;
const cuts = new Map();
const cutAt = (a, b, high) => {
  const key = `${high}|${a < b ? `${a},${b}` : `${b},${a}`}`;
  if (!cuts.has(key)) {
    const f = (high - pos[a][1]) / (pos[b][1] - pos[a][1]);
    for (const list of [pos, nor, uv]) list.push(list[a].map((v, k) => v + (list[b][k] - v) * f));
    cuts.set(key, pos.length - 1);
  }
  return cuts.get(key);
};
const body = [];
for (const t of tris) {
  if (t.some(isTail)) continue;
  let poly = t;
  for (const [high, side] of [[CUT, 1], [FOOT, -1]]) {
    const over = i => (pos[i][1] - high) * side;
    poly = poly.flatMap((a, k) => {
      const b = poly[(k + 1) % poly.length];
      return [...(over(a) <= 0 ? [a] : []), ...(over(a) * over(b) < 0 ? [cutAt(a, b, high)] : [])];
    });
  }
  for (let k = 2; k < poly.length; k++) body.push([poly[0], poly[k - 1], poly[k]]);
}
// Turned over, port to starboard.
for (const i of new Set(body.flat())) { pos[i][0] *= -1; nor[i][0] *= -1; }
body.forEach(t => t.reverse());

// The scan has a dent in the mast's leading edge where the motor's nose runs into it.
// A clean front goes over it: the mast's own from just above, light and picture too,
// carried straight down. Its rim lies a hair inside the mast and the motor.
{
  const FROM = 0.185;
  const TOP = 0.300;
  const BACK = 0.066;
  // How the picture runs up the mast, on its front and on either side.
  const up = ([u, v]) => (u < 0.3 ? [-0.3205, 0] : v < 0.5 ? [-0.318, 0] : [0, -0.310]);
  const rows = Array.from({ length: 24 }, (_, i) => FROM + (TOP - FROM) * i / 23);
  const front = [];
  for (const t of body) {
    const ends = t.flatMap((a, k) => {
      const b = t[(k + 1) % 3];
      if ((pos[a][1] - TOP) * (pos[b][1] - TOP) >= 0) return [];
      const f = (TOP - pos[a][1]) / (pos[b][1] - pos[a][1]);
      return [[pos, nor, uv].map(list => list[a].map((v, k) => v + (list[b][k] - v) * f))];
    });
    if (ends.length === 2 && ends.some(e => e[0][2] > BACK)) front.push(ends);
  }
  for (const ends of front) {
    const lines = ends.map(([p, n, w]) => {
      const flat = Math.hypot(n[0], n[2]);
      const [du, dv] = up(w);
      return rows.map(y => {
        const over = smooth(FROM, FROM + 0.02, y) * (1 - smooth(TOP - 0.035, TOP, y)) * smooth(BACK, BACK + 0.014, p[2]);
        const out = -0.0004 + 0.0010 * over;
        pos.push([p[0] + n[0] / flat * out, y, p[2] + n[2] / flat * out - (TOP - y) * 0.0017]);
        nor.push([n[0] / flat, 0, n[2] / flat]);
        // Mirrored, so the weave goes on where the two meet.
        uv.push([w[0] + du * (TOP - y), w[1] + dv * (TOP - y)]);
        return pos.length - 1;
      });
    });
    for (let i = 1; i < rows.length; i++) {
      const [a, b, c, d] = [lines[0][i - 1], lines[1][i - 1], lines[0][i], lines[1][i]];
      for (const t of [[a, b, c], [b, d, c]]) {
        const [p, q, r] = t.map(k => pos[k]);
        const x = (q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]);
        const z = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        body.push(x * nor[a][0] + z * nor[a][2] < 0 ? t.reverse() : t);
      }
    }
  }
}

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

// --- The board ---
// Its own points: place, normal, and where it is in the art.
const deck = { pos: [], nor: [], uv: [], tris: [] };
const shared = new Map();      // corners at one place in one smooth surface share their light
const corners = [];
const KEEL = section(MAST_Y).keel[1][1];
const UNDER = 1.702;           // the hull over the wing, at the mast
const spot = (x, y, h) => [x * PX, UNDER + (KEEL - h) * PX, (MAST_Y - y) * PX];
function point(surface, p, u, v) {
  const key = `${surface}|${p.map(c => c.toFixed(4))}`;
  if (!shared.has(key)) shared.set(key, [0, 0, 0]);
  corners.push(shared.get(key));
  deck.pos.push(p);
  deck.uv.push([u / ART.w, v / ART.h]);
  return deck.pos.length - 1;
}
function face(a, b, c, out) {
  const n = cross(minus(deck.pos[b], deck.pos[a]), minus(deck.pos[c], deck.pos[a]));
  if (Math.hypot(...n) < 1e-10) return;
  // `out`: a way that is outward here.
  const flip = dot(n, out) < 0;
  deck.tris.push(flip ? [a, c, b] : [a, b, c]);
  for (const i of [a, b, c]) for (let k = 0; k < 3; k++) corners[i][k] += flip ? -n[k] : n[k];
}
function sheet(rows, out) {
  for (let i = 1; i < rows.length; i++) {
    for (let k = 1; k < rows[i].length; k++) {
      const [a, b, c, d] = [rows[i - 1][k - 1], rows[i - 1][k], rows[i][k - 1], rows[i][k]];
      face(a, b, c, out(k));
      face(b, d, c, out(k));
    }
  }
}
// Close together at both ends, where the outline turns.
const FROM = 210;
const TO = 1847;
const stations = Array.from({ length: 73 }, (_, i) => FROM + (TO - FROM) * (1 - Math.cos(i / 72 * Math.PI)) / 2);
const cutsAt = stations.map(section);
const LOOK = { deck: [0.2, 1], rail: [1, 0], outer: [0.7, -0.7], next: [0.2, -1], keel: [0.1, -1] };
for (const side of [1, -1]) {
  for (const strip of Object.keys(LOOK)) {
    const smoothly = strip === 'deck' || strip === 'rail' ? 'top' : strip;
    const rows = stations.map((y, i) => cutsAt[i][strip].map(([x, h], k, all) => {
      const v = y - ART.top;
      const p = spot(side * x, y, h);
      if (strip === 'rail') return point(smoothly, p, ART.railX + ART.railW * k / (all.length - 1), v);
      if (strip === 'deck') return point(smoothly, p, ART.deckX + side * x, v);
      // Where the outline turns fast the panel is one plain tone.
      if (strip === 'outer' && (y > 1680 || y < 260)) return point(smoothly, p, ART.hullX - side * (ART.half - 12), v);
      // A hair inside its own panel, so the next one's tone never bleeds in.
      const [near, far] = [all[0][0], all[all.length - 1][0]].sort((a, b) => a - b);
      const inset = Math.min(2.5, (far - near) / 4);
      return point(smoothly, p, ART.hullX - side * Math.max(near && near + inset, Math.min(far - inset, x)), v);
    }));
    sheet(rows, () => [side * LOOK[strip][0], LOOK[strip][1], 0]);
  }
}
// Nose and tail are cut square: a flat end from side to side.
for (const [y, way] of [[FROM, 1], [TO, -1]]) {
  const cut = Object.values(section(y)).flat();
  // Blue all over, darker from the rail down like the hull beside it.
  const rail = section(y).rail[2][1];
  const rows = [-1, 1].map(side => cut.map(([x, h]) =>
    point('end' + y, spot(side * x, y, h), ...(h < rail ? [ART.deckX, 40] : [ART.hullX + ART.half - 12, 850]))));
  sheet(rows, () => [0, 0, way]);
}

// The pad, 4 mm thick, with the kick for the back foot.
const THICK = 4;
const kick = (x, y, half) => 25 * smooth(1676, 1708, y) * (1 - smooth(1722, 1733, y)) * (1 - smooth(half - 20, half - 2, Math.abs(x)));
const padRows = [];
for (let y = PAD_FROM; y < PAD_TO; y += y > 910 && y < 985 || y > 1060 && y < 1115 || y > 1670 || y < 425 ? 5 : 20) padRows.push(y);
padRows.push(PAD_TO);
const ACROSS = [-1, -0.94, -0.88, -0.75, -0.4, 0, 0.4, 0.75, 0.88, 0.94, 1];
sheet(padRows.map(y => {
  const half = padHalf(y);
  return ACROSS.map(f => point('pad', spot(f * half, y, deckAt(y) - THICK - kick(f * half, y, half)), ART.deckX + f * half * 0.985, y - ART.top));
}), () => [0, 1, 0]);
for (const side of [-1, 1]) {
  sheet(padRows.map(y => [THICK, -3].map(up =>
    point('padside', spot(side * padHalf(y), y, deckAt(y) - up), ART.blackX, ART.blackY))), () => [side, 0, 0]);
}
for (const [y, way] of [[PAD_TO, -1]]) {
  sheet([THICK, -3].map(up => ACROSS.map(f => point('padend', spot(f * padHalf(y), y, deckAt(y) - up), ART.blackX, ART.blackY))), () => [0, 0, way]);
}

// The mast widens into its plate.
const RING = 40;
sheet(Array.from({ length: 10 }, (_, i) => {
  const t = i / 9;
  return Array.from({ length: RING + 1 }, (_, k) => {
    const a = k / RING * 2 * Math.PI;
    const wide = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.9;
    return point('mast', [0.0015 * (1 - t) + wide * (0.0224 + 0.040 * t ** 2.5), CUT - 0.004 + (UNDER + 0.004 - CUT) * t,
      -0.002 + Math.cos(a) * (0.1550 + 0.034 * t ** 2.5)], ART.blackX, ART.blackY);
  });
}), k => { const a = (k - 0.5) / RING * 2 * Math.PI; return [Math.sin(a), 0, Math.cos(a) * 0.3]; });
deck.nor = corners.map(n => { const l = Math.hypot(...n) || 1; return n.map(v => v / l); });

// --- Write it again ---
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
const picture = put(process.argv[4] ? fs.readFileSync(process.argv[4]) : present('foil'));
const skin = put(process.argv[3] ? fs.readFileSync(process.argv[3]) : present('laird'));
function present(name) {
  const now = fs.readFileSync(FILE);
  const len = now.readUInt32LE(12);
  const its = JSON.parse(now.subarray(20, 20 + len));
  const found = its.images.find(i => i.name === name);
  if (!found) throw new Error(`no ${name} picture in efoil.glb yet, give one`);
  const view = its.bufferViews[found.bufferView];
  return now.subarray(28 + len + view.byteOffset, 28 + len + view.byteOffset + view.byteLength);
}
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
const bound = (points, pick) => [0, 1, 2].map(k => points.map(p => Math.fround(p[k])).reduce(pick));
const points = (p, n, t) => ({
  POSITION: give(put(floats(p), 34962), 5126, 'VEC3', p.length,
    { min: bound(p, (a, b) => Math.min(a, b)), max: bound(p, (a, b) => Math.max(a, b)) }),
  NORMAL: give(put(floats(n), 34962), 5126, 'VEC3', p.length),
  TEXCOORD_0: give(put(floats(t), 34962), 5126, 'VEC2', p.length)
});
const corner = list => give(put(Buffer.from(new Uint16Array(list).buffer), 34963), 5123, 'SCALAR', list.length);
const attributes = points(keep.map(i => pos[i]), keep.map(i => nor[i]), keep.map(i => uv[i]));
const names = ['body', 'hub', 'bladeA', 'bladeB'];
const primitives = packed.map((list, k) => ({ attributes, mode: 4, material: 0, extras: { part: names[k] }, indices: corner(list) }));
primitives.push({ attributes: points(deck.pos, deck.nor, deck.uv), mode: 4, material: 1, extras: { part: 'deck' }, indices: corner(deck.tris.flat()) });
json.meshes = [{ primitives }];
json.materials = [{ ...json.materials[0], name: 'foil' }, {
  name: 'laird', doubleSided: true, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.42, baseColorTexture: { index: 1 } }
}];
json.textures = [json.textures[0], { source: 1, sampler: 0 }];
json.images = [{ ...json.images[0], name: 'foil', mimeType: 'image/jpeg' }, { name: 'laird', mimeType: 'image/jpeg', bufferView: skin }];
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
console.log(`Body ${body.length}, hub ${hub.length}, blades ${bladeA.length} + ${bladeB.length} triangles, board ${deck.tris.length}; ${keep.length} + ${deck.pos.length} points.`);
