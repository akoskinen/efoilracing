////////////////////////////////////////////////////////////
// chaseTown.js — a baked town in the chase view (townFile.js).
//
// The ground is the measured hillside with the aerial photo on it, and the
// roofs carry the same photo, so each house has its own roof colour. No
// open data shows the fronts, so the walls are painted: a colour from the
// town's palette per house, then rows of shuttered windows in the shader.
//
// Everything is built once, in metres round the venue, into two meshes. A
// new zoom or course only changes their matrix, never the geometry.
////////////////////////////////////////////////////////////

import * as THREE from './lib/three/three.module.min.js';
import { airUniforms, CITY_AIR_FRAG, SUN_DIR } from './chaseAir.js';
import { FAR_GRID, NEAR_GRID, FLAT, TOWER, readTown, spanOf } from './townFile.js';
import { latLngToMeters } from './trackSchema.js';

const RETRY_MS = 60000;
const SUN = [SUN_DIR[0], -SUN_DIR[1], SUN_DIR[2]]; // y north here

// Fronts along this coast: ochre, apricot, cream, rose and pale yellow.
const WALLS = [
  [0.89, 0.70, 0.45], [0.92, 0.78, 0.56], [0.94, 0.87, 0.72], [0.87, 0.62, 0.47],
  [0.93, 0.82, 0.60], [0.86, 0.66, 0.56], [0.95, 0.90, 0.79], [0.90, 0.74, 0.52]
];
// Newer blocks with flat roofs are paler.
const BLOCKS = [[0.92, 0.89, 0.82], [0.90, 0.84, 0.74], [0.94, 0.92, 0.88], [0.88, 0.80, 0.70]];
const FLOOR_M = 3.1;
const BAY_M = 3.4;

const light = (x, y, z) => 0.60 + 0.52 * Math.max(0, x * SUN[0] + y * SUN[1] + z * SUN[2]);

/** Ground triangles: [x, y, z, light] per corner, shared, and an index. The sea is left out. */
export function groundMesh(town) {
  const pos = [];
  const index = [];
  const add = (g, z, skip) => {
    const side = g.n + 1;
    const at = new Int32Array(side * side).fill(-1);
    const h = (i, j) => z[Math.max(0, Math.min(g.n, j)) * side + Math.max(0, Math.min(g.n, i))] / 10;
    const corner = (i, j) => {
      const k = j * side + i;
      if (at[k] < 0) {
        const gx = (h(i + 1, j) - h(i - 1, j)) / (2 * g.cell);
        const gy = (h(i, j + 1) - h(i, j - 1)) / (2 * g.cell);
        const len = Math.hypot(gx, gy, 1);
        at[k] = pos.length / 4;
        // The photo already has the sun in it, so only a little is added.
        pos.push(g.x + i * g.cell, g.y + j * g.cell, h(i, j), 0.55 + 0.5 * light(-gx / len, -gy / len, 1 / len));
      }
      return at[k];
    };
    for (let j = 0; j < g.n; j++) {
      for (let i = 0; i < g.n; i++) {
        if (skip && skip(i, j)) continue;
        const a = h(i, j);
        const b = h(i + 1, j);
        const c = h(i + 1, j + 1);
        const d = h(i, j + 1);
        if (Math.max(a, b, c, d) <= 0) continue;
        const [p, q, r, s] = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)];
        // Fold along the flatter diagonal, so ridges stay ridges.
        if (Math.abs(a - c) < Math.abs(b - d)) index.push(p, q, r, p, r, s);
        else index.push(p, q, s, q, r, s);
      }
    }
  };
  const k = NEAR_GRID.cell * NEAR_GRID.n / FAR_GRID.cell;
  const i0 = (NEAR_GRID.x - FAR_GRID.x) / FAR_GRID.cell;
  const j0 = (NEAR_GRID.y - FAR_GRID.y) / FAR_GRID.cell;
  add(FAR_GRID, town.far, (i, j) => i >= i0 && i < i0 + k && j >= j0 && j < j0 + k);
  add(NEAR_GRID, town.near, null);
  return { pos, index };
}

/** The long axis of an outline: centre, direction and half sizes. */
export function longAxis(ring) {
  let best = null;
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[(i + 1) % ring.length];
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1) continue;
    const ux = (bx - ax) / len;
    const uy = (by - ay) / len;
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, y] of ring) {
      const u = x * ux + y * uy;
      const v = -x * uy + y * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u);
      v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const size = (u1 - u0) * (v1 - v0);
    if (best && size >= best.size) continue;
    const u = (u0 + u1) / 2;
    const v = (v0 + v1) / 2;
    const wide = u1 - u0 >= v1 - v0;
    best = {
      size, x: u * ux - v * uy, y: u * uy + v * ux,
      dx: wide ? ux : -uy, dy: wide ? uy : ux,
      half: Math.max(u1 - u0, v1 - v0) / 2, across: Math.min(u1 - u0, v1 - v0) / 2
    };
  }
  return best;
}

const ringArea = r => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

/** Adds walls to `walls` and roofs to `roofs` (the ground's own format). */
export function addBuilding(b, walls, roofs, triangulate) {
  if (b.kind === TOWER) return addTower(b, walls);
  const { ring, base, ridge, seed } = b;
  const n = ring.length;
  const axis = ridge > b.eave + 0.3 ? longAxis(ring) : null;
  // Tiles here lie at 25° or so. The scan reads the lowest roof edge too low
  // (it mixes in the street), and a small house would get a witch's hat.
  const eave = axis ? Math.max(b.eave, ridge - 0.45 * axis.across) : b.eave;
  const palette = b.kind === FLAT ? BLOCKS : WALLS;
  const paint = palette[seed % palette.length];
  const tone = 0.94 + (seed % 13) / 100;
  const floors = Math.max(1, Math.round((eave - base) / FLOOR_M));
  for (let i = 0; i < n; i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[(i + 1) % n];
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 0.2) continue;
    const lit = tone * light((by - ay) / len, -(bx - ax) / len, 0);
    const bays = len < 1.8 ? 0 : Math.max(1, Math.round(len / BAY_M));
    const at = walls.pos.length / 3;
    walls.pos.push(ax, ay, base, bx, by, base, bx, by, eave, ax, ay, eave);
    // Bays along the wall, floors counted down from the eave.
    walls.at.push(0, floors, bays, floors, bays, 0, 0, 0);
    for (let k = 0; k < 4; k++) walls.col.push(...paint.map(c => Math.min(255, Math.round(255 * c * lit * 0.8))), seed);
    walls.index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  const put = (x, y, z, l) => { roofs.pos.push(x, y, z, l); return roofs.pos.length / 4 - 1; };
  // A hipped roof needs an outline close to its box. The rest stay flat.
  if (axis && ringArea(ring) > 0.72 * axis.size) {
    const run = Math.max(0, axis.half - axis.across);
    const top = ring.map(([x, y]) => {
      const t = Math.max(-run, Math.min(run, (x - axis.x) * axis.dx + (y - axis.y) * axis.dy));
      return [axis.x + t * axis.dx, axis.y + t * axis.dy];
    });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [ax, ay] = ring[i];
      const [bx, by] = ring[j];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const rise = (ridge - eave) / Math.max(1, axis.across);
      const k = Math.hypot(1, rise);
      const l = 0.5 + 0.55 * light((by - ay) / len * rise / k, -(bx - ax) / len * rise / k, 1 / k);
      const a = put(ax, ay, eave, l);
      const c = put(bx, by, eave, l);
      const d = put(top[j][0], top[j][1], ridge, l);
      roofs.index.push(a, c, d);
      if (Math.hypot(top[i][0] - top[j][0], top[i][1] - top[j][1]) > 0.05) roofs.index.push(a, d, put(top[i][0], top[i][1], ridge, l));
    }
    return;
  }
  const flat = 0.5 + 0.55 * light(0, 0, 1);
  const z = axis ? (eave + ridge) / 2 : eave;
  const first = roofs.pos.length / 4;
  for (const [x, y] of ring) put(x, y, z, flat);
  for (const [a, c, d] of triangulate(ring)) roofs.index.push(first + a, first + c, first + d);
  if (z > eave) addBand(ring, eave, z, walls, paint, tone, seed);
}

/** A bell tower: a plain shaft, two belfry storeys with openings, a cap. */
function addTower({ ring, base, eave, ridge, seed }, walls) {
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const tall = ridge - base;
  const top = Math.min(eave, base + 0.86 * tall);
  const tiers = [
    [base, base + 0.58 * tall, 1, 1, 0], [base + 0.58 * tall, base + 0.75 * tall, 0.92, 0.92, 1],
    [base + 0.75 * tall, Math.max(top, base + 0.82 * tall), 0.74, 0.74, 1], [Math.max(top, base + 0.82 * tall), ridge, 0.7, 0.04, 0]
  ];
  for (const [lo, hi, w0, w1, bays] of tiers) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const at = (p, w, z) => [cx + (p[0] - cx) * w, cy + (p[1] - cy) * w, z];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const lit = light((b[1] - a[1]) / len, -(b[0] - a[0]) / len, 0);
      const k = walls.pos.length / 3;
      walls.pos.push(...at(a, w0, lo), ...at(b, w0, lo), ...at(b, w1, hi), ...at(a, w1, hi));
      walls.at.push(0, 1, bays, 1, bays, 0, 0, 0);
      const paint = w1 < 0.1 ? [0.62, 0.52, 0.42] : WALLS[4];
      for (let c = 0; c < 4; c++) walls.col.push(...paint.map(v => Math.min(255, Math.round(255 * v * lit * 0.8))), seed);
      walls.index.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  }
}

/** The strip of plain wall between the eave and a flat roof above it. */
function addBand(ring, lo, hi, walls, paint, tone, seed) {
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[(i + 1) % ring.length];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const lit = tone * light((by - ay) / len, -(bx - ax) / len, 0);
    const at = walls.pos.length / 3;
    walls.pos.push(ax, ay, lo, bx, by, lo, bx, by, hi, ax, ay, hi);
    walls.at.push(0, 1, 0, 1, 0, 0.3, 0, 0.3);
    for (let k = 0; k < 4; k++) walls.col.push(...paint.map(c => Math.min(255, Math.round(255 * c * lit * 0.8))), seed);
    walls.index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
}

// The position in metres goes straight through, so the haze and the photo
// need no world pixels, which are too large for a phone's interpolators.
const AIR_VERT = `
uniform vec2 u_eyeM;
uniform float u_ppm;
varying vec2 vAirRel;
`;

const GROUND_VERT = `
attribute vec4 a_ground;
varying vec3 vAt;
varying float vLight;
${AIR_VERT}
void main() {
  vAt = a_ground.xyz;
  vLight = a_ground.w;
  vAirRel = (a_ground.xy - u_eyeM) * u_ppm;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(a_ground.xyz, 1.0);
}
`;

const rect = g => `vec4(${g.x.toFixed(1)}, ${g.y.toFixed(1)}, ${spanOf(g).toFixed(1)}, ${spanOf(g).toFixed(1)})`;

const GROUND_FRAG = `
precision highp float;
uniform sampler2D u_near;
uniform sampler2D u_far;
varying vec3 vAt;
varying float vLight;
${CITY_AIR_FRAG}
void main() {
  // The ground runs on below the water. Stopping it here, not at a corner of
  // the grid, gives a clean waterline.
  if (vAt.z < 0.0) discard;
  const vec4 N = ${rect(NEAR_GRID)};
  const vec4 F = ${rect(FAR_GRID)};
  vec2 n = (vAt.xy - N.xy) / N.zw;
  vec2 f = (vAt.xy - F.xy) / F.zw;
  vec3 far = texture2D(u_far, vec2(f.x, 1.0 - f.y)).rgb;
  vec3 near = texture2D(u_near, vec2(n.x, 1.0 - n.y)).rgb;
  vec2 e = smoothstep(vec2(0.0), vec2(0.04), n) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - n);
  vec3 c = mix(far, near, e.x * e.y);
  // The aerial photo is dark in the woods. Open the shadows a little.
  c = pow(c, vec3(0.86));
  c = mix(c, c * c * 0.95, smoothstep(0.55, 0.95, c.g) * 0.55) * vLight;
  gl_FragColor = vec4(cityAir(c), 1.0);
}
`;

const WALL_VERT = `
attribute vec2 a_at;
attribute vec4 a_paint;
varying vec2 vAt;
varying vec4 vPaint;
varying float vUp;
${AIR_VERT}
void main() {
  vAt = a_at;
  vPaint = a_paint;
  vUp = position.z;
  vAirRel = (position.xy - u_eyeM) * u_ppm;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const WALL_FRAG = `
precision highp float;
varying vec2 vAt;
varying vec4 vPaint;
varying float vUp;
${CITY_AIR_FRAG}
// How much of a pixel lies between a and b, for a pixel w wide.
float band(float x, float a, float b, float w) {
  return clamp((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w, 0.0, 1.0);
}
void main() {
  vec3 wall = vPaint.rgb * 1.25;
  vec2 w = max(fwidth(vAt), vec2(1e-4));
  // Past a couple of windows a pixel the pattern becomes its average.
  float far = smoothstep(0.55, 1.1, max(w.x, w.y));
  vec2 cell = fract(vAt);
  // Houses differ: tall or small windows, close or far apart.
  float house = fract(vPaint.a * 255.0 * 0.7548777);
  float row = band(cell.y, 0.30 + 0.10 * house, 0.80, w.y);
  float half_ = 0.11 + 0.05 * house;
  float wing = half_ * 1.9;
  float open = vPaint.a * 255.0 + floor(vAt.x) * 7.0 + floor(vAt.y) * 13.0;
  float shut = step(0.62, fract(sin(open * 12.9898) * 43758.5453));
  float hasBays = step(0.01, vAt.x + w.x) * step(0.02, w.x + abs(vAt.x));
  float glass = row * band(cell.x, 0.5 - half_, 0.5 + half_, w.x);
  float leaf = row * (band(cell.x, 0.5 - wing, 0.5 - half_, w.x) + band(cell.x, 0.5 + half_, 0.5 + wing, w.x));
  glass = mix(glass, half_ * 0.9, far) * hasBays;
  leaf = mix(leaf, half_ * 0.8, far) * hasBays;
  // Shutters: mostly the green of the coast, some grey-blue, some white.
  float pick = fract(vPaint.a * 255.0 * 0.381966);
  vec3 shutter = pick < 0.5 ? vec3(0.32, 0.45, 0.36) : pick < 0.8 ? vec3(0.44, 0.53, 0.58) : vec3(0.80, 0.78, 0.72);
  float lit = dot(vPaint.rgb, vec3(0.45));
  vec3 c = wall;
  c = mix(c, shutter * (0.55 + lit), leaf * 0.85);
  c = mix(c, mix(wall * 0.30 + vec3(0.07, 0.09, 0.12), shutter * (0.5 + lit), shut * (1.0 - far)), glass);
  // Under the eave a strip of shade, then a pale cornice.
  c *= 1.0 - 0.28 * band(vAt.y, 0.0, 0.09, w.y);
  if (vUp < 0.0) discard;
  gl_FragColor = vec4(cityAir(c), 1.0);
}
`;

let wanted = null;
let town = null;
let retryAt = 0;
let state = 'none';
const eye = { value: new THREE.Vector2() };
let centre = null;

async function file(name, as) {
  const res = await fetch(`data/venues/${name}`, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`${res.status} ${name}`);
  return as === 'photo' ? res.blob() : res.arrayBuffer();
}

async function photo(name) {
  const blob = await file(name, 'photo');
  // Decoded off the main thread. North stays at the top row: the shader turns
  // it, since not every Safari can flip a bitmap.
  const img = await createImageBitmap(blob);
  const tex = new THREE.Texture(img);
  tex.flipY = false;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

const breathe = () => new Promise(r => setTimeout(r, 0));

async function load(id) {
  const [bin, near, far] = await Promise.all([
    file(`${id}-town.bin`), photo(`${id}-town-near.jpg`), photo(`${id}-town-far.jpg`)
  ]);
  const data = readTown(new Int16Array(bin));
  const ground = groundMesh(data);
  await breathe();
  const walls = { pos: [], at: [], col: [], index: [] };
  const triangulate = ring => THREE.ShapeUtils.triangulateShape(ring.map(p => new THREE.Vector2(p[0], p[1])), []);
  for (let i = 0; i < data.buildings.length; i++) {
    addBuilding(data.buildings[i], walls, ground, triangulate);
    // A slice at a time, so a phone keeps riding while the town goes up.
    if (i % 600 === 599) await breathe();
  }
  const uniforms = { ...airUniforms, u_eyeM: eye };
  const g = new THREE.BufferGeometry();
  g.setAttribute('a_ground', new THREE.BufferAttribute(new Float32Array(ground.pos), 4));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(ground.index), 1));
  const w = new THREE.BufferGeometry();
  w.setAttribute('position', new THREE.BufferAttribute(new Float32Array(walls.pos), 3));
  w.setAttribute('a_at', new THREE.BufferAttribute(new Float32Array(walls.at), 2));
  w.setAttribute('a_paint', new THREE.BufferAttribute(new Uint8Array(walls.col), 4, true));
  w.setIndex(new THREE.BufferAttribute(new Uint32Array(walls.index), 1));
  const meshes = [
    new THREE.Mesh(w, new THREE.ShaderMaterial({ uniforms, vertexShader: WALL_VERT, fragmentShader: WALL_FRAG })),
    new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...uniforms, u_near: { value: near }, u_far: { value: far } },
      vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, side: THREE.DoubleSide
    }))
  ];
  for (const m of meshes) {
    m.matrixAutoUpdate = false;
    m.frustumCulled = false;
    m.userData.keepTown = true;
  }
  console.info(`Chase town: ${data.buildings.length} buildings, ${Math.round((ground.index.length + walls.index.length) / 3000)}k triangles`);
  return { id, meshes, textures: [near, far] };
}

/** The scape of a course with a baked town, or null. Safe to call every frame. */
export function noteTown(scape) {
  const id = scape ? scape.town : null;
  if (scape) centre = scape;
  if (id === wanted && (state !== 'failed' || performance.now() < retryAt)) return;
  wanted = id;
  if (town && town.id === id) {
    state = 'ready';
    return;
  }
  state = id ? 'loading' : 'none';
  if (!id) return;
  load(id).then(t => {
    if (wanted !== id) return drop(t);
    if (town) drop(town);
    town = t;
    state = 'ready';
  }).catch(err => {
    if (wanted !== id) return;
    state = 'failed';
    retryAt = performance.now() + RETRY_MS;
    console.warn('Town unavailable', err);
  });
}

function drop(t) {
  for (const m of t.meshes) {
    m.geometry.dispose();
    m.material.dispose();
  }
  for (const tex of t.textures) tex.dispose();
}

/** 'none', 'loading', 'ready' or 'failed'. */
export function townState() {
  return state;
}

/** After a lost WebGL context: load it again into the new one. */
export function forgetTown() {
  town = null;
  wanted = null;
  state = 'none';
}

let toMetres = null;

/** Puts the town into a scene of world pixels (y up), turned with the course. */
export function addTown(parent, geo, project, ppm) {
  if (!town || !centre) return;
  const at = (e, n) => {
    const north = centre.lat + n / 111320;
    const east = centre.lng + e / (111320 * Math.cos(centre.lat * Math.PI / 180));
    const m = latLngToMeters(geo, north, east);
    return project(m.x, m.y);
  };
  const o = at(0, 0);
  const e = at(1000, 0);
  const n = at(0, 1000);
  const ex = (e.x - o.x) / 1000;
  const ey = -(e.y - o.y) / 1000;
  const nx = (n.x - o.x) / 1000;
  const ny = -(n.y - o.y) / 1000;
  const det = ex * ny - ey * nx;
  toMetres = { x: o.x, y: -o.y, ex, ey, nx, ny, det };
  for (const mesh of town.meshes) {
    mesh.matrix.set(ex, nx, 0, o.x, ey, ny, 0, -o.y, 0, 0, ppm, 0, 0, 0, 0, 1);
    mesh.matrixWorldNeedsUpdate = true;
    parent.push(mesh);
  }
}

/** Where the camera is, in the town's metres, for the haze. */
export function setTownEye(cam) {
  if (!toMetres) return;
  const t = toMetres;
  const x = cam.eyeX - t.x;
  const y = -cam.eyeY - t.y;
  eye.value.set((x * t.ny - y * t.nx) / t.det, (y * t.ex - x * t.ey) / t.det);
}
