////////////////////////////////////////////////////////////
// helsinkiMesh.js — City of Helsinki 2017 reality mesh.
//
// The mesh is the photogrammetry model of the city (CC BY 4.0), bundled
// across the shore and the districts around Tuorinniemi. This copy is the
// offline fallback: the ride normally streams the same model from the
// city server (helsinkiTiles.js), which has proper levels of detail and
// costs far less memory. Patches load around the rider while the server
// is out. Triangles over the water are left out. The city's OBJ host does
// not send CORS headers, which is why these tiles live in data/helsinki/.
////////////////////////////////////////////////////////////

import * as THREE from './lib/three/three.module.min.js';
import { haversineMeters, latLngToMeters } from './trackSchema.js';
import { budgetLeft, loadPhoto, photoTexture, releaseAfterUpload, retireMesh } from './helsinkiGpu.js';
import { airUniforms, CITY_AIR_FRAG, CITY_AIR_VERT } from './chaseAir.js';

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

// The bundled tiles are the sharp mesh on this shore. Only the kilometre
// around the board is kept: each patch carries its own photo, and a wider
// disc (it was 1.7 km, never emptied) ran the GPU out of memory, which
// is when the whole mesh blinked out and came back.
const FETCH_M = 900;
const DRAW_M = 1000;
const DROP_M = 1100;
const FETCH_WORKERS = 6;
// Close patches get the full 512 px photo. Farther ones get 256 px, which
// is still finer than a screen pixel at that range and a quarter of the memory.
const SHARP_M = 320;
const SOFT_M = 650;
const SHARP_PX = 512;
const SOFT_PX = 256;
// The coast field only removes low triangles over the water (the noise
// the photogrammetry leaves on the sea). Anything taller is never cut, so
// a wrong coast field can no longer take trees and buildings with it.
const WATER_CUT_M = 2.5;
// The heavy pass runs when the board has moved this far, or this often.
const NOTE_MOVE_M = 15;
const NOTE_MS = 1000;

let manifest = null;
let manifestP = null;
const loaded = new Map();
const inflight = new Set();
const failed = new Set();
let active = false;
let epoch = 0;
let focusLL = null;
let lastNoteAt = 0;
let lastNoteLL = null;
let texJobs = 0;
// One download queue for the whole bundle, served nearest-first by a
// fixed set of workers. Each pass used to start its own four workers.
const queue = new Map();
let workers = 0;

const CITY_VERT = `
varying vec2 vUv;
${CITY_AIR_VERT}
void main() {
  vUv = uv;
  airVertex(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CITY_FRAG = `
precision highp float;
uniform sampler2D u_map;
varying vec2 vUv;
${CITY_AIR_FRAG}
void main() {
  vec3 tex = texture2D(u_map, vUv).rgb;
  // Unused atlas texels are pure black. Drop them so a chart edge does
  // not draw a black crack over the shore.
  if (max(tex.r, max(tex.g, tex.b)) < 0.04) discard;
  // The same wash and haze as the ground around it (chaseAir.js).
  gl_FragColor = vec4(cityAir(tex), 1.0);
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
  // This runs every frame. Walking 3000 patches every frame was a steady
  // cost, so the walk waits until the board has actually moved.
  const now = performance.now();
  if (lastNoteLL && now - lastNoteAt < NOTE_MS && haversineMeters(lastNoteLL, focusLL) < NOTE_MOVE_M) return;
  lastNoteAt = now;
  lastNoteLL = focusLL;
  upkeep();
  queueNear(lat, lng);
  // On the bundled shore the mesh replaces the boxes, including while the
  // next patches are still arriving. Past the last patch, the bank returns.
  active = loaded.size > 0;
}

/** Changes when another patch has arrived or left, so the scene rebuilds. */
export function helsinkiEpoch() {
  return active ? epoch + 1 : 0;
}

/**
 * The streamed city tiles are in use: let go of every bundled patch. The
 * bundle is the offline copy and only loads while the city server is out.
 */
export function retireHelsinkiBundle() {
  if (!loaded.size && !active) return;
  for (const file of [...loaded.keys()]) dropPart(file);
  queue.clear();
  lastNoteLL = null;
  active = false;
  focusLL = null;
}

function ensureManifest() {
  if (manifest || manifestP) return;
  manifestP = fetch(BASE + 'manifest.json').then(res => {
    if (!res.ok) throw new Error('mesh manifest ' + res.status);
    return res.json();
  }).then(data => {
    manifest = data;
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
    epoch += 1;
  }, 600);
}

function photoPx(dist) {
  return dist < SHARP_M ? SHARP_PX : SOFT_PX;
}

// Drop what the board has left behind, and move photos between the sharp
// and soft sizes as patches come closer or fall back.
function upkeep() {
  if (!focusLL) return;
  for (const [file, part] of loaded) {
    const d = haversineMeters(part, focusLL);
    if (d > DROP_M) {
      dropPart(file);
      continue;
    }
    if (part.texLoading) continue;
    if (part.texPx < SHARP_PX && d < SHARP_M) swapPhoto(part, SHARP_PX);
    else if (part.texPx > SOFT_PX && d > SOFT_M) swapPhoto(part, SOFT_PX);
  }
}

function dropPart(file) {
  const part = loaded.get(file);
  if (!part) return;
  loaded.delete(file);
  part.gone = true;
  const tex = part.tex;
  if (part.built) retireMesh(part.built, () => tex.dispose());
  else tex.dispose();
  part.built = null;
  // Straight away, not on the debounce: the scene must let go of the
  // mesh before its buffers are freed.
  epoch += 1;
}

async function swapPhoto(part, px) {
  if (texJobs >= 2) return;
  texJobs += 1;
  part.texLoading = true;
  try {
    const img = await loadPhoto(BASE + part.texFile, px);
    if (part.gone) return;
    const old = part.tex;
    part.tex = photoTexture(img, true);
    part.texPx = px;
    if (part.built) part.built.material.uniforms.u_map.value = part.tex;
    old.dispose();
  } catch (err) {
    console.warn('Helsinki reality mesh photo', err);
  } finally {
    part.texLoading = false;
    texJobs -= 1;
  }
}

function queueNear(lat, lng) {
  for (const part of manifest.parts || []) {
    if (loaded.has(part.file) || inflight.has(part.file) || failed.has(part.file)) continue;
    if (partDist(part, lat, lng) > FETCH_M) {
      queue.delete(part.file);
      continue;
    }
    queue.set(part.file, part);
  }
  while (workers < FETCH_WORKERS && queue.size) {
    workers += 1;
    fetchWorker().finally(() => { workers -= 1; });
  }
}

function nextPart() {
  if (!focusLL) return null;
  let best = null;
  let bestD = Infinity;
  for (const [file, part] of queue) {
    const d = partDist(part, focusLL.lat, focusLL.lng);
    if (d > FETCH_M + 200) {
      queue.delete(file);
      continue;
    }
    if (d < bestD) {
      bestD = d;
      best = part;
    }
  }
  if (best) queue.delete(best.file);
  return best;
}

async function fetchWorker() {
  for (let part = nextPart(); part; part = nextPart()) {
    inflight.add(part.file);
    try {
      // One file at a time per worker. A bin and its photo requested together
      // fill the browser's per-host limit and the rest of the city never starts.
      const res = await fetch(BASE + part.file);
      if (!res.ok) throw new Error('mesh bin ' + part.file);
      const buf = await res.arrayBuffer();
      const geom = decodePart(buf);
      if (!geom) continue;
      const place = partPlace(part);
      const d = focusLL ? haversineMeters(place, focusLL) : 0;
      const px = photoPx(d);
      const img = await loadPhoto(BASE + part.tex, px);
      if (!focusLL || haversineMeters(place, focusLL) > DROP_M) continue;
      loaded.set(part.file, {
        ...geom,
        lat: place.lat,
        lng: place.lng,
        texFile: part.tex,
        tex: photoTexture(img, true),
        texPx: px
      });
      active = true;
      markDirty();
    } catch (err) {
      failed.add(part.file);
      console.warn('Helsinki reality mesh', err);
    } finally {
      inflight.delete(part.file);
    }
  }
}

/** After a lost WebGL context: forget every patch, they load again. */
export function resetHelsinkiBundle() {
  for (const part of loaded.values()) part.gone = true;
  loaded.clear();
  queue.clear();
  lastNoteLL = null;
  active = false;
  epoch += 1;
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

function decodePart(buf) {
  const view = new DataView(buf);
  if (buf.byteLength < 12) return null;
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  const geom = magic === 'HKI1' ? decodeHki1(view, buf) : magic === 'HKI2' ? decodeHki2(view, buf) : null;
  if (!geom) return null;
  const { xyz, uv, idx } = geom;
  return { xyz, uv, idx };
}

export function addHelsinkiMeshes(parent, geo, project, ppm, field, budget) {
  if (!active || !focusLL || !loaded.size) return;
  const key = `${projectKey(project, ppm)}|${clipKey(field)}`;
  // Nearest first, so a short budget spends itself on the patches in view.
  const near = [];
  for (const part of loaded.values()) {
    const d = haversineMeters(part, focusLL);
    if (d <= DRAW_M) near.push([d, part]);
  }
  near.sort((a, b) => a[0] - b[0]);
  for (const [, part] of near) {
    const mesh = meshFromPart(part, geo, project, ppm, field, key, budget);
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

function meshFromPart(part, geo, project, ppm, field, key, budget) {
  if (part.builtKey === key) return part.built;
  // Out of time this frame: keep showing the old mesh, if there is one,
  // and finish on the next frame.
  if (!budgetLeft(budget)) return part.built;
  if (part.built) {
    // Still in the scene until this pass swaps it out, before any draw.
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
    if (onLand && Math.max(part.xyz[a * 3 + 2], part.xyz[b * 3 + 2], part.xyz[c * 3 + 2]) < WATER_CUT_M) {
      const land = onLand((mx[a] + mx[b] + mx[c]) / 3, (my[a] + my[b] + my[c]) / 3);
      // null means this shore field does not cover the point. Keep it.
      if (land === false) continue;
    }
    keep.push(a, b, c);
  }
  part.builtKey = key;
  // All water: remember that, so the patch is not rebuilt every pass.
  if (keep.length < 3) return null;
  const geometry = new THREE.BufferGeometry();
  // Positions and indices are made fresh for this mesh, so the page's copy
  // can go once the GPU has it. The UVs are the part's own and stay.
  geometry.setAttribute('position', releaseAfterUpload(new THREE.BufferAttribute(pos, 3)));
  geometry.setAttribute('uv', new THREE.BufferAttribute(part.uv, 2));
  geometry.setIndex(releaseAfterUpload(new THREE.BufferAttribute(new Uint32Array(keep), 1)));
  const material = new THREE.ShaderMaterial({
    uniforms: { u_map: { value: part.tex }, ...airUniforms },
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
  return mesh;
}
