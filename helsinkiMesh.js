////////////////////////////////////////////////////////////
// helsinkiMesh.js — City of Helsinki 2017 reality mesh.
//
// The mesh is the photogrammetry model of the city (CC BY 4.0), bundled
// across the shore and the districts around Tuorinniemi. Patches load
// around the rider, so the model continues as you ride instead of
// stopping at the first kilometre. Triangles over the water are left out.
// The city host does not send CORS headers, which is why the tiles
// live in data/helsinki/.
////////////////////////////////////////////////////////////

import * as THREE from './lib/three/three.module.min.js';
import { haversineMeters, latLngToMeters } from './trackSchema.js';

const BASE = 'data/helsinki/';
// Coarse gate so a ride in Miami never fetches the Helsinki files.
const COARSE = { minLat: 60.10, maxLat: 60.25, minLng: 24.90, maxLng: 25.20 };
const ORIGIN_E = 25490000;
const ORIGIN_N = 6668000;

const A = 6378137.0;
const F = 1 / 298.257222101;
const E2 = F * (2 - F);
const EP2 = E2 / (1 - E2);
const E4 = E2 * E2;
const E6 = E4 * E2;
const LON0 = 25 * Math.PI / 180;
const FALSE_E = 25500000;

// The bundled tiles are the sharp mesh on this shore. Keep the disc
// local: a 4 km fetch was pulling the city centre in while the blocks
// next to the beach were still missing. Past this disc the live city
// tiles take over, and further out the short bank returns.
const FETCH_M = 1700;
const DRAW_M = 1900;
const COVER_M = 900;

let manifest = null;
let manifestP = null;
let bundleCells = null;
const loaded = new Map();
const inflight = new Set();
const failed = new Set();
let active = false;
let epoch = 0;
let focusLL = null;

const CITY_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CITY_FRAG = `
precision mediump float;
uniform sampler2D u_map;
varying vec2 vUv;
void main() {
  vec3 tex = texture2D(u_map, vUv).rgb;
  // Unused atlas texels are pure black. Drop them so a chart edge does
  // not draw a black crack over the shore.
  if (max(tex.r, max(tex.g, tex.b)) < 0.04) discard;
  // Same wash the game canvas lays over the satellite, so the mesh sits
  // in the same light as the water around it.
  vec3 wash = vec3(0.024, 0.055, 0.078);
  gl_FragColor = vec4(mix(tex, wash, 0.32), 1.0);
}
`;

function inBox(lat, lng, box, pad) {
  return lat >= box.minLat - pad && lat <= box.maxLat + pad
    && lng >= box.minLng - pad && lng <= box.maxLng + pad;
}

/** Inverse transverse Mercator for ETRS-GK25, matching the bake. */
export function gk25ToLatLng(east, north) {
  const x = east - FALSE_E;
  const y = north;
  const mu = y / (A * (1 - E2 / 4 - 3 * E4 / 64 - 5 * E6 / 256));
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const phi1 = mu
    + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu)
    + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu)
    + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const c1 = EP2 * Math.cos(phi1) ** 2;
  const t1 = Math.tan(phi1) ** 2;
  const n1 = A / Math.sqrt(1 - E2 * Math.sin(phi1) ** 2);
  const r1 = A * (1 - E2) / (1 - E2 * Math.sin(phi1) ** 2) ** 1.5;
  const d = x / n1;
  const phi = phi1 - (n1 * Math.tan(phi1) / r1) * (
    d * d / 2
    - (5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * EP2) * d ** 4 / 24
    + (61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * EP2 - 3 * c1 * c1) * d ** 6 / 720
  );
  const lam = LON0 + (
    d
    - (1 + 2 * t1 + c1) * d ** 3 / 6
    + (5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * EP2 + 24 * t1 * t1) * d ** 5 / 120
  ) / Math.cos(phi1);
  return { lat: phi * 180 / Math.PI, lng: lam * 180 / Math.PI };
}

function coarseHit(lat, lng) {
  return inBox(lat, lng, COARSE, 0);
}

// The beach origin the tile grid is measured from. Same point the bake uses.
const GRID_LAT = 60.185185;
const GRID_LNG = 25.040395;
const GRID_X = 12241.43;
const GRID_Y = 6705.68;

/** True when this spot already has a bundled mesh tile, so a streamed tile should leave it alone. */
export function bundledMeshAt(lat, lng) {
  if (!bundleCells || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  const cos = Math.cos(GRID_LAT * Math.PI / 180);
  const x = GRID_X + (lng - GRID_LNG) * 111320 * cos;
  const y = GRID_Y + (lat - GRID_LAT) * 111320;
  const col = 55 + Math.floor((x - 12000) / 250);
  const row = Math.floor(y / 250) + 1;
  return bundleCells.has(`${col},${row}`);
}

/** The ride is inside the city the reality mesh was published for. */
export function helsinkiCovers(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && coarseHit(lat, lng);
}

function partPlace(part) {
  if (Number.isFinite(part.lat) && Number.isFinite(part.lng)) return part;
  const file = part.file || '';
  const col = parseInt(file.slice(1, 4), 10);
  const row = parseInt(file.slice(6, 9), 10);
  const x = 12000 + (col - 55) * 250 + 125;
  const y = (row - 1) * 250 + 125;
  return gk25ToLatLng(ORIGIN_E + x, ORIGIN_N + y);
}

function partDist(part, lat, lng) {
  const ll = partPlace(part);
  return haversineMeters(ll, { lat, lng });
}

export function noteHelsinkiFocus(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !coarseHit(lat, lng)) {
    active = false;
    focusLL = null;
    return;
  }
  focusLL = { lat, lng };
  ensureManifest();
  if (!manifest) {
    active = false;
    return;
  }
  queueNear(lat, lng);
  let nearest = Infinity;
  for (const part of manifest.parts || []) {
    const d = partDist(part, lat, lng);
    if (d < nearest) nearest = d;
  }
  // On the bundled shore the mesh replaces the boxes, including while the
  // next tiles are still arriving. Past the last tile, the bank returns.
  active = nearest < COVER_M && loaded.size > 0;
}

/** Changes when another patch has arrived, so the scene rebuilds. */
export function helsinkiEpoch() {
  return active ? epoch : 0;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('mesh image ' + url));
    img.src = url;
  });
}

async function mapPool(items, limit, fn) {
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const item = items[cursor++];
      await fn(item);
    }
  }
  const n = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: n }, worker));
}

function ensureManifest() {
  if (manifest || manifestP) return;
  manifestP = fetch(BASE + 'manifest.json').then(res => {
    if (!res.ok) throw new Error('mesh manifest ' + res.status);
    return res.json();
  }).then(data => {
    manifest = data;
    bundleCells = new Set();
    for (const part of data.parts || []) {
      const file = part.file || '';
      const col = parseInt(file.slice(1, 4), 10);
      const row = parseInt(file.slice(6, 9), 10);
      if (Number.isFinite(col) && Number.isFinite(row)) bundleCells.add(`${col},${row}`);
    }
    console.info(`Helsinki reality mesh: ${(data.parts || []).length} parts on disk`);
  }).catch(err => {
    manifestP = null;
    console.warn('Helsinki reality mesh unavailable', err);
  });
}

let bumpTimer = 0;
function markDirty() {
  if (bumpTimer) return;
  bumpTimer = setTimeout(() => {
    bumpTimer = 0;
    epoch = loaded.size;
  }, 800);
}

function queueNear(lat, lng) {
  const want = [];
  for (const part of manifest.parts || []) {
    if (loaded.has(part.file) || inflight.has(part.file) || failed.has(part.file)) continue;
    if (partDist(part, lat, lng) > FETCH_M) continue;
    inflight.add(part.file);
    want.push(part);
  }
  if (!want.length) return;
  want.sort((a, b) => partDist(a, lat, lng) - partDist(b, lat, lng));
  // One file at a time per worker. A bin and its photo requested together
  // fill the browser's per-host limit and the rest of the city never starts.
  mapPool(want, 4, async part => {
    try {
      const res = await fetch(BASE + part.file);
      if (!res.ok) throw new Error('mesh bin ' + part.file);
      const buf = await res.arrayBuffer();
      const img = await loadImage(BASE + part.tex);
      const mesh = decodePart(buf, img);
      if (mesh) {
        const place = partPlace(part);
        mesh.lat = place.lat;
        mesh.lng = place.lng;
        loaded.set(part.file, mesh);
        markDirty();
      }
    } catch (err) {
      failed.add(part.file);
      console.warn('Helsinki reality mesh', err);
    } finally {
      inflight.delete(part.file);
    }
  });
}

function decodeHki1(view, buf) {
  const vc = view.getUint32(4, true);
  const ic = view.getUint32(8, true);
  const need = 12 + vc * 3 * 4 + vc * 2 * 4 + ic * 4;
  if (buf.byteLength < need || vc < 3 || ic < 3) return null;
  let offset = 12;
  const xyz = new Float32Array(buf, offset, vc * 3);
  offset += vc * 3 * 4;
  const uv = new Float32Array(buf, offset, vc * 2);
  offset += vc * 2 * 4;
  const idx = new Uint32Array(buf, offset, ic);
  return { xyz, uv, idx };
}

// Centimetres and 16-bit UVs. Expanded to floats once, so the rest of the
// loader does not care which revision a part was baked with.
function decodeHki2(view, buf) {
  const vc = view.getUint32(4, true);
  const ic = view.getUint32(8, true);
  const flags = view.getUint32(12, true);
  if (vc < 3 || ic < 3) return null;
  const ox = view.getFloat32(16, true);
  const oy = view.getFloat32(20, true);
  const oz = view.getFloat32(24, true);
  let offset = 28;
  const xyzBytes = vc * 3 * 2;
  const uvBytes = vc * 2 * 2;
  const idxBytes = ic * ((flags & 1) ? 4 : 2);
  if (buf.byteLength < offset + xyzBytes + uvBytes + idxBytes) return null;
  const xyz = new Float32Array(vc * 3);
  for (let i = 0; i < vc * 3; i += 3) {
    xyz[i] = ox + view.getInt16(offset, true) / 100;
    xyz[i + 1] = oy + view.getInt16(offset + 2, true) / 100;
    xyz[i + 2] = oz + view.getInt16(offset + 4, true) / 100;
    offset += 6;
  }
  const uv = new Float32Array(vc * 2);
  for (let i = 0; i < vc * 2; i++) {
    uv[i] = view.getUint16(offset, true) / 65535;
    offset += 2;
  }
  let idx;
  if (flags & 1) {
    if (offset % 4) offset += 2;
    idx = new Uint32Array(buf, offset, ic);
  } else {
    idx = new Uint32Array(new Uint16Array(buf, offset, ic));
  }
  return { xyz, uv, idx };
}

function decodePart(buf, img) {
  const view = new DataView(buf);
  if (buf.byteLength < 12) return null;
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  const geom = magic === 'HKI1' ? decodeHki1(view, buf) : magic === 'HKI2' ? decodeHki2(view, buf) : null;
  if (!geom) return null;
  const { xyz, uv, idx } = geom;
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  canvas.getContext('2d').drawImage(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  // The atlas has empty black regions. Mipmaps would average those into
  // the trees and roofs, so the photo is sampled directly.
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return { xyz, uv, idx, tex };
}

export function addHelsinkiMeshes(parent, geo, project, ppm, field) {
  if (!active || !focusLL || !loaded.size) return;
  for (const part of loaded.values()) {
    if (haversineMeters(part, focusLL) > DRAW_M) continue;
    const mesh = meshFromPart(part, geo, project, ppm, field);
    if (mesh) parent.push(mesh);
  }
}

function clipKey(field) {
  if (!field || !field.isLand || !field.bounds) return 'none';
  const b = field.bounds;
  return [b.minX, b.minY, b.maxX, b.maxY].map(v => Math.round(v)).join(',');
}

export function projectKey(project, ppm) {
  const a = project(0, 0);
  const b = project(100, 0);
  return `${ppm.toFixed(3)}|${a.x.toFixed(1)},${a.y.toFixed(1)}|${b.x.toFixed(1)},${b.y.toFixed(1)}`;
}

function meshFromPart(part, geo, project, ppm, field) {
  const key = `${projectKey(project, ppm)}|${clipKey(field)}`;
  if (part.built && part.builtKey === key) return part.built;
  if (part.built) {
    part.built.geometry.dispose();
    part.built.material.dispose();
    part.built = null;
  }
  const n = part.xyz.length / 3;
  const pos = new Float32Array(n * 3);
  const mx = new Float32Array(n);
  const my = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = part.xyz[i * 3];
    const y = part.xyz[i * 3 + 1];
    const z = part.xyz[i * 3 + 2];
    const ll = gk25ToLatLng(ORIGIN_E + x, ORIGIN_N + y);
    const m = latLngToMeters(geo, ll.lat, ll.lng);
    const p = project(m.x, m.y);
    mx[i] = m.x;
    my[i] = m.y;
    pos[i * 3] = p.x;
    pos[i * 3 + 1] = -p.y;
    pos[i * 3 + 2] = z * ppm;
  }
  const src = part.idx;
  const keep = [];
  const onLand = field && field.isLand;
  for (let t = 0; t < src.length; t += 3) {
    const a = src[t];
    const b = src[t + 1];
    const c = src[t + 2];
    if (onLand) {
      const land = onLand((mx[a] + mx[b] + mx[c]) / 3, (my[a] + my[b] + my[c]) / 3);
      // null means this shore field does not cover the point. Keep it.
      if (land === false) continue;
    }
    keep.push(a, b, c);
  }
  if (keep.length < 3) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(part.uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { u_map: { value: part.tex } },
    vertexShader: CITY_VERT,
    fragmentShader: CITY_FRAG,
    side: THREE.DoubleSide,
    fog: false,
    depthWrite: true
  });
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.keepMap = true;
  mesh.frustumCulled = true;
  mesh.renderOrder = 0;
  part.built = mesh;
  part.builtKey = key;
  return mesh;
}
