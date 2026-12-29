////////////////////////////////////////////////////////////
// townTrees.js — the trees of a baked town, data/venues/<id>-trees.bin.
//
// Found in the laser scan by tools/bakeTrees.mjs, drawn by chaseTown.js. The
// file is Int16, six numbers a tree: kind, x, y, foot, height and the crown's
// radius, in decimetres east and north of the venue and over the water.
//
// All trees are one mesh that never changes: a crown is a lumpy ball whose
// edge the shader breaks up into leaves, a palm has real fronds. Trees far
// from the course get fewer triangles.
////////////////////////////////////////////////////////////

import { CITY_AIR_FRAG, SUN_DIR } from './chaseAir.js';

export const BROAD = 0;
export const PALM = 1;
export const CYPRESS = 2;

export function packTrees(trees) {
  const out = new Int16Array(trees.length * 6);
  trees.forEach((t, i) => out.set([t.kind, t.x * 10, t.y * 10, t.base * 10, t.tall * 10, t.radius * 10].map(Math.round), i * 6));
  return out;
}

export function readTrees(a) {
  const out = new Array(Math.floor(a.length / 6));
  for (let i = 0; i < out.length; i++) {
    const [kind, x, y, base, tall, radius] = a.subarray(i * 6, i * 6 + 6);
    out[i] = { kind, x: x / 10, y: y / 10, base: base / 10, tall: tall / 10, radius: radius / 10 };
  }
  return out;
}

const GREENS = [[0.30, 0.38, 0.17], [0.36, 0.42, 0.20], [0.27, 0.35, 0.20], [0.42, 0.46, 0.31], [0.33, 0.41, 0.16]];
const DARK = [0.17, 0.25, 0.14];
const FROND = [0.36, 0.45, 0.19];
const DRY = [0.52, 0.42, 0.25];
const TRUNK = [0.42, 0.34, 0.26];
/** What a corner belongs to, for the shader. */
const SOLID = 0;
const LEAVES = 0.5;
const PALM_LEAF = 1;

/** A ball of triangles round the origin: 20, or 80 when `fine`. */
function ball(fine) {
  const t = (1 + Math.sqrt(5)) / 2;
  const at = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  let tri = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  if (fine) {
    const seen = new Map();
    const mid = (a, b) => {
      const k = Math.min(a, b) * 99 + Math.max(a, b);
      if (!seen.has(k)) { seen.set(k, at.length); at.push(at[a].map((v, i) => (v + at[b][i]) / 2)); }
      return seen.get(k);
    };
    tri = tri.flatMap(([a, b, c]) => {
      const [d, e, f] = [mid(a, b), mid(b, c), mid(c, a)];
      return [[a, d, f], [b, e, d], [c, f, e], [d, e, f]];
    });
  }
  return { at: at.map(p => { const l = Math.hypot(...p); return p.map(v => v / l); }), tri };
}

/** Corners for the GPU: { pos, way, paint, leaf, index }. `near` gives a tree's distance from the course. */
export function treeMesh(trees, near) {
  const pos = [];
  const way = [];
  const paint = [];
  const leaf = [];
  const index = [];
  const balls = [ball(false), ball(true)];
  const put = (x, y, z, n, c, kind, along, across) => {
    pos.push(x, y, z);
    way.push(...n.map(v => Math.round(127 * v)), 0);
    paint.push(...c.map(v => Math.min(255, Math.round(255 * v))), Math.round(255 * kind));
    leaf.push(Math.round(255 * along), Math.round(255 * across));
    return pos.length / 3 - 1;
  };
  const crown = (x, y, z, r, up, c, fine, seed) => {
    const b = balls[fine ? 1 : 0];
    const ids = b.at.map(p => {
      const lump = 1 + 0.17 * Math.sin(p[0] * 4.1 + seed) * Math.cos(p[1] * 3.7 + seed * 1.7) + 0.09 * Math.sin(p[2] * 6 + seed);
      const n = Math.hypot(p[0] / r, p[1] / r, p[2] / up);
      return put(x + p[0] * r * lump, y + p[1] * r * lump, z + p[2] * up * lump, [p[0] / r / n, p[1] / r / n, p[2] / up / n], c, LEAVES, 0.5 + 0.5 * p[2], 0);
    });
    for (const t of b.tri) index.push(...t.map(i => ids[i]));
  };
  const stem = (x, y, z0, z1, r, lean, c, sides) => {
    const ring = [z0, z1].map((z, k) => Array.from({ length: sides }, (_, i) => {
      const a = i / sides * 2 * Math.PI;
      const w = r * (k ? 0.75 : 1);
      return put(x + lean[0] * k + Math.cos(a) * w, y + lean[1] * k + Math.sin(a) * w, z, [Math.cos(a), Math.sin(a), 0], c, SOLID, k, 0);
    }));
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      index.push(ring[0][i], ring[0][j], ring[1][j], ring[0][i], ring[1][j], ring[1][i]);
    }
  };
  trees.forEach((t, k) => {
    const far = near(t);
    const seed = (t.x * 7.3 + t.y * 13.7) % 97;
    const roll = n => { const v = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); };
    const { x, y, base, tall, radius } = t;
    if (t.kind === PALM) {
      const reach = Math.max(1.5, Math.min(3.2, radius * 1.15));
      const lean = [(roll(1) - 0.5) * 0.08 * tall, (roll(2) - 0.5) * 0.08 * tall];
      const head = base + Math.max(1.6, tall - 0.28 * reach);
      stem(x, y, base - 0.4, head, 0.24, lean, TRUNK, far < 450 ? 6 : 4);
      const many = far < 450 ? 26 : 11;
      const steps = far < 450 ? 3 : 2;
      for (let i = 0; i < many; i++) {
        const a = (i + roll(i + 5) * 0.7) / many * 2 * Math.PI * (far < 450 ? 2 : 1);
        // The young ones stand up, the old ones hang and turn brown.
        const age = i / many;
        const rise = 0.95 - 1.5 * age;
        const c = age > 0.86 ? DRY : FROND.map(v => v * (0.85 + 0.3 * roll(i + 40)));
        const [dx, dy] = [Math.cos(a), Math.sin(a)];
        const wide = 0.125 * reach * (far < 450 ? 1 : 1.9);
        let last = null;
        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const out = reach * u * (1 - 0.18 * u);
          const z = head + reach * (rise * u - 0.95 * u * u);
          const w = wide * (s ? 1 : 0.35);
          const px = x + lean[0] + dx * out;
          const py = y + lean[1] + dy * out;
          const n = [-dx * 0.4, -dy * 0.4, 0.9];
          const ids = [put(px - dy * w, py + dx * w, z - 0.35 * w, n, c, PALM_LEAF, u, 0), put(px + dy * w, py - dx * w, z - 0.35 * w, n, c, PALM_LEAF, u, 1)];
          if (last) index.push(last[0], last[1], ids[1], last[0], ids[1], ids[0]);
          last = ids;
        }
      }
      return;
    }
    if (t.kind === CYPRESS) {
      const r = Math.max(0.9, Math.min(radius, 1.9));
      crown(x, y, base + tall * 0.52, r, tall * 0.5, DARK.map(v => v * (0.9 + 0.3 * roll(1))), far < 500, seed);
      return;
    }
    const c = GREENS[Math.floor(roll(3) * GREENS.length)].map(v => v * (0.85 + 0.3 * roll(4)));
    const r = Math.max(1.1, radius * 1.05);
    const up = Math.min(tall * 0.46, r * 1.15);
    if (far < 450 && tall > 4) stem(x, y, base - 0.4, base + tall - up, 0.16 + 0.02 * tall, [0, 0], TRUNK.map(v => v * 0.8), 4);
    if (far >= 450 || radius < 1.6) return crown(x, y, base + tall - up, r, up, c, false, seed);
    // Close by a crown is a heap of smaller ones, no single ball.
    const parts = radius > 3 ? 6 : 4;
    crown(x, y, base + tall - up * 0.95, r * 0.72, up * 0.92, c, false, seed);
    for (let i = 0; i < parts; i++) {
      const a = (i + roll(i + 10) * 0.8) / parts * 2 * Math.PI;
      const s = 0.42 + 0.2 * roll(i + 20);
      const o = r * (0.98 - s);
      crown(x + Math.cos(a) * o, y + Math.sin(a) * o, base + tall - up * (0.95 + 0.55 * roll(i + 30)), r * s, up * s * 1.05, c.map(v => v * (0.88 + 0.24 * roll(i + 50))), false, seed + i);
    }
  });
  return { pos: new Float32Array(pos), way: new Int8Array(way), paint: new Uint8Array(paint), leaf: new Uint8Array(leaf), index: new Uint32Array(index) };
}

export const TREE_VERT = `
attribute vec4 a_way;
attribute vec4 a_paint;
attribute vec2 a_leaf;
uniform vec3 u_eyeAt;
uniform float u_ppm;
varying vec3 vAt;
varying vec3 vWay;
varying vec4 vPaint;
varying vec2 vLeaf;
varying vec2 vAirRel;
void main() {
  vAt = position;
  vWay = a_way.xyz;
  vPaint = a_paint;
  vLeaf = a_leaf;
  vAirRel = (position.xy - u_eyeAt.xy) * u_ppm;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const TREE_FRAG = `
precision highp float;
uniform vec3 u_eyeAt;
varying vec3 vAt;
varying vec3 vWay;
varying vec4 vPaint;
varying vec2 vLeaf;
${CITY_AIR_FRAG}
const vec3 SUN_IN = vec3(${SUN_DIR[0].toFixed(4)}, ${(-SUN_DIR[1]).toFixed(4)}, ${SUN_DIR[2].toFixed(4)});
float hash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1130, 0.0997));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float lumps(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
  vec3 n = normalize(vWay);
  vec3 c = vPaint.rgb;
  float sun = max(0.0, dot(n, SUN_IN));
  float grain = 1.0 - smoothstep(180.0, 420.0, length(vAt - u_eyeAt));
  if (vPaint.a > 0.75) {
    // A frond: leaflets off a rib, longest in the middle.
    float side = abs(vLeaf.y - 0.5) * 2.0;
    float shape = 1.0 - pow(abs(2.0 * vLeaf.x - 0.9), 3.0) * 0.75;
    float slit = abs(fract(vLeaf.x * 13.0 - side * 1.5) - 0.5) * 2.0;
    if (side > shape * mix(0.62, 0.22 + 0.78 * slit, grain)) discard;
    c *= 0.62 + 0.60 * abs(dot(n, SUN_IN)) + 0.12 * slit * grain;
  } else if (vPaint.a > 0.25) {
    float big = lumps(vAt * 1.1);
    float fine = mix(0.5, lumps(vAt * 3.9), grain);
    // Seen edge on, the crown breaks up into leaves.
    float rim = abs(dot(n, normalize(vAt - u_eyeAt)));
    if (rim < 0.80 * (0.30 * big + 0.70 * fine)) discard;
    float in_ = 0.5 * big + 0.5 * fine;
    c *= (0.50 + 0.34 * vLeaf.x + 0.66 * sun) * (0.42 + 1.05 * in_);
    c += vec3(0.05, 0.05, 0.0) * sun * fine;
  } else {
    c *= 0.55 + 0.6 * sun;
  }
  if (vAt.z < 0.0) discard;
  gl_FragColor = vec4(cityAir(c), 1.0);
}
`;
