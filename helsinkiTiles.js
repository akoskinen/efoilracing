////////////////////////////////////////////////////////////
// helsinkiTiles.js — the rest of the Helsinki reality mesh.
//
// The bundled OBJ tiles stop at the published zip. The sheet immediately
// west of Herttoniemenranta is an empty file, so that shore never arrived
// while tiles several kilometres toward the city centre did. The city
// also publishes the same 2017 mesh as Cesium 3D tiles, with CORS open.
// Those stream around the rider and fill the gap. Where a bundled tile
// already covers the ground, the sharper bundle wins.
////////////////////////////////////////////////////////////

import * as THREE from './lib/three/three.module.min.js';
import { haversineMeters, latLngToMeters } from './trackSchema.js';
import { bundledMeshAt, helsinkiCovers } from './helsinkiMesh.js';

const TILESET = 'https://kartta.hel.fi/3d/mesh/Helsinki_2017/tileset.json';
// Ellipsoid height minus this is about N2000 at Helsinki. The lowest
// percentiles of a shore tile sit on the water once this is taken off.
const GEOID_M = 19;
// Nothing from the far side of the city. Close to the camera the
// tileset still has finer levels (down to a few centimetres), and the
// coarse one is what was tearing the buildings open.
const FAR_M = 1600;
const DROP_M = 2300;

const VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = `
precision mediump float;
uniform sampler2D u_map;
varying vec2 vUv;
void main() {
  vec3 tex = texture2D(u_map, vUv).rgb;
  if (max(tex.r, max(tex.g, tex.b)) < 0.012) discard;
  vec3 wash = vec3(0.024, 0.055, 0.078);
  gl_FragColor = vec4(mix(tex, wash, 0.32), 1.0);
}
`;

const A = 6378137.0;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);

let root = null;
let rootP = null;
const jsonCache = new Map();
const jsonReady = new Map();
const loaded = new Map();
const inflight = new Set();
const failed = new Set();
let epoch = 0;
let focusLL = null;
let active = false;

function ecefToLlh(x, y, z) {
  const lon = Math.atan2(y, x);
  const p = Math.hypot(x, y);
  let lat = Math.atan2(z, p * (1 - E2));
  for (let i = 0; i < 5; i++) {
    const s = Math.sin(lat);
    const n = A / Math.sqrt(1 - E2 * s * s);
    lat = Math.atan2(z + E2 * n * s, p);
  }
  const s = Math.sin(lat);
  const n = A / Math.sqrt(1 - E2 * s * s);
  const h = p / Math.cos(lat) - n;
  return { lat: lat * 180 / Math.PI, lng: lon * 180 / Math.PI, h };
}

function sphereOf(node) {
  const s = node?.boundingVolume?.sphere;
  if (!s) return null;
  const ll = ecefToLlh(s[0], s[1], s[2]);
  return { lat: ll.lat, lng: ll.lng, r: s[3] };
}

function resolveUri(uri, base) {
  try { return new URL(uri, base).href; } catch { return null; }
}

async function loadJson(url) {
  if (jsonReady.has(url)) return jsonReady.get(url);
  if (jsonCache.has(url)) return jsonCache.get(url);
  const p = fetch(url).then(res => {
    if (!res.ok) throw new Error('tileset ' + res.status);
    return res.json();
  }).then(data => {
    jsonReady.set(url, data);
    return data;
  }).catch(err => {
    jsonCache.delete(url);
    throw err;
  });
  jsonCache.set(url, p);
  return p;
}

function ensureRoot() {
  if (root || rootP) return;
  rootP = loadJson(TILESET).then(data => {
    root = data.root;
  }).catch(err => {
    rootP = null;
    console.warn('Helsinki 3D tiles unavailable', err);
  });
}

function mapPool(items, limit, fn) {
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const item = items[cursor++];
      await fn(item);
    }
  }
  const n = Math.min(limit, items.length);
  if (!n) return;
  Promise.all(Array.from({ length: n }, worker));
}

function queueTile(uri, dist, sphere) {
  if (!uri || !uri.endsWith('.b3dm')) return;
  if (dist > FAR_M + sphere.r * 0.5) return;
  // The top of the tree is one shell for the whole city. It is not a
  // useful stand-in while the nearby tiles load.
  if (sphere.r > 2000) return;
  if (loaded.has(uri) || inflight.has(uri) || failed.has(uri)) return;
  if (pending.some(item => item.url === uri)) return;
  pending.push({ url: uri, dist, r: sphere.r, lat: sphere.lat, lng: sphere.lng });
}

function consider(node, base) {
  const sphere = sphereOf(node);
  if (!sphere || !focusLL) return;
  const dist = haversineMeters(sphere, focusLL);
  if (dist > sphere.r + FAR_M) return;
  const uri = node.content?.uri ? resolveUri(node.content.uri, base) : null;
  const kids = node.children || [];
  if (uri && uri.endsWith('.json')) {
    const ready = jsonReady.get(uri);
    if (ready?.root) consider(ready.root, uri);
    else if (!jsonCache.has(uri)) {
      loadJson(uri).then(data => {
        if (focusLL && data?.root) consider(data.root, uri);
      }).catch(() => {});
    }
    return;
  }
  // Only the chosen level is fetched. Drawing the coarser shells at
  // the same time is what tore the buildings into overlapping scraps.
  const ge = node.geometricError ?? 0;
  const gap = Math.max(0, dist - sphere.r);
  const allow = Math.max(0.05, gap / 1400);
  if (kids.length && ge > allow) {
    for (const child of kids) consider(child, base);
    return;
  }
  queueTile(uri, dist, sphere);
}

let pending = [];

let bumpTimer = 0;
function markDirty() {
  if (bumpTimer) return;
  bumpTimer = setTimeout(() => {
    bumpTimer = 0;
    epoch = loaded.size;
  }, 600);
}

function evictFar() {
  if (!focusLL) return;
  for (const [url, tile] of loaded) {
    if (haversineMeters(tile, focusLL) < DROP_M) continue;
    if (tile.built) {
      tile.built.geometry.dispose();
      tile.built.material.dispose();
    }
    if (tile.tex) tile.tex.dispose();
    loaded.delete(url);
    markDirty();
  }
}

async function loadB3dm(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('b3dm ' + res.status);
  const buf = await res.arrayBuffer();
  const decoded = decodeB3dm(buf);
  if (!decoded) return null;
  const img = await loadImage(decoded.jpeg);
  const tex = new THREE.CanvasTexture(img);
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return { ...decoded, tex };
}

function loadImage(jpeg) {
  return new Promise((resolve, reject) => {
    const blob = new Blob([jpeg], { type: 'image/jpeg' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('tile image')); };
    img.src = url;
  });
}

function decodeB3dm(buf) {
  const view = new DataView(buf);
  if (buf.byteLength < 28) return null;
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== 'b3dm') return null;
  const ftJson = view.getUint32(12, true);
  const ftBin = view.getUint32(16, true);
  const btJson = view.getUint32(20, true);
  const btBin = view.getUint32(24, true);
  const ft = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 28, ftJson)));
  const rtc = ft.RTC_CENTER;
  if (!rtc) return null;
  let off = 28 + ftJson + ftBin + btJson + btBin;
  if (view.getUint32(off, true) !== 0x46546c67) return null;
  const jsonLen = view.getUint32(off + 12, true);
  const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 20, jsonLen)));
  const binLen = view.getUint32(off + 20 + jsonLen, true);
  const bin = new Uint8Array(buf, off + 28 + jsonLen, binLen);
  const prim = gltf.meshes?.[0]?.primitives?.[0];
  if (!prim) return null;
  const pos = readAccessor(gltf, bin, prim.attributes.POSITION);
  const uv = readAccessor(gltf, bin, prim.attributes.TEXCOORD_0);
  const idx = readAccessor(gltf, bin, prim.indices);
  if (!pos || !uv || !idx) return null;
  const n = pos.length / 3;
  const lats = new Float64Array(n);
  const lngs = new Float64Array(n);
  const ups = new Float32Array(n);
  let lat = 0;
  let lng = 0;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    // ContextCapture stores a Y-up glTF: X is ECEF X, Y is ECEF Z, Z is -ECEF Y.
    const ll = ecefToLlh(rtc[0] + x, rtc[1] - z, rtc[2] + y);
    lats[i] = ll.lat;
    lngs[i] = ll.lng;
    ups[i] = ll.h - GEOID_M;
    lat += ll.lat;
    lng += ll.lng;
  }
  const imageView = gltf.bufferViews[gltf.images[0].bufferView];
  const jpeg = bin.slice(imageView.byteOffset || 0, (imageView.byteOffset || 0) + imageView.byteLength);
  return {
    lats, lngs, ups, uv: new Float32Array(uv), idx,
    lat: lat / n, lng: lng / n,
    jpeg
  };
}

function readAccessor(gltf, bin, index) {
  if (index == null) return null;
  const acc = gltf.accessors[index];
  const bv = gltf.bufferViews[acc.bufferView];
  const start = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const count = acc.count;
  const comps = acc.type === 'VEC3' ? 3 : acc.type === 'VEC2' ? 2 : 1;
  const bytes = acc.componentType === 5123 ? 2 : 4;
  const slice = bin.slice(start, start + count * comps * bytes);
  if (acc.componentType === 5126 && acc.type === 'VEC3') return new Float32Array(slice.buffer, slice.byteOffset, count * 3);
  if (acc.componentType === 5126 && acc.type === 'VEC2') return new Float32Array(slice.buffer, slice.byteOffset, count * 2);
  if (acc.componentType === 5123 && acc.type === 'SCALAR') return new Uint32Array(new Uint16Array(slice.buffer, slice.byteOffset, count));
  if (acc.componentType === 5125 && acc.type === 'SCALAR') return new Uint32Array(slice.buffer, slice.byteOffset, count);
  return null;
}

export function noteHelsinkiTiles(lat, lng) {
  if (!helsinkiCovers(lat, lng)) {
    active = false;
    focusLL = null;
    return;
  }
  focusLL = { lat, lng };
  ensureRoot();
  if (!root) {
    active = false;
    return;
  }
  evictFar();
  pending = [];
  consider(root, TILESET);
  const want = pending;
  pending = [];
  want.sort((a, b) => a.dist - b.dist || a.r - b.r);
  // Only the tiles we actually start are in flight. Marking the rest
  // used to leave them stuck, so the building arrived as a few scraps
  // and the courtyard around it never filled in.
  const start = [];
  for (const item of want) {
    if (inflight.size >= 8) break;
    if (inflight.has(item.url)) continue;
    inflight.add(item.url);
    start.push(item);
  }
  mapPool(start, 4, async item => {
    try {
      const tile = await loadB3dm(item.url);
      if (tile) {
        loaded.set(item.url, tile);
        markDirty();
      }
    } catch (err) {
      failed.add(item.url);
      console.warn('Helsinki 3D tile', err);
    } finally {
      inflight.delete(item.url);
    }
  });
  active = loaded.size > 0;
}

export function helsinkiTileEpoch() {
  return active ? epoch : 0;
}

function clipKey(field) {
  if (!field || !field.isLand || !field.bounds) return 'none';
  const b = field.bounds;
  return [b.minX, b.minY, b.maxX, b.maxY].map(v => Math.round(v)).join(',');
}

function meshFor(tile, geo, project, ppm, field) {
  const key = `${ppm.toFixed(3)}|${clipKey(field)}`;
  if (tile.built && tile.builtKey === key) return tile.built;
  if (tile.built) {
    tile.built.geometry.dispose();
    tile.built.material.dispose();
    tile.built = null;
  }
  const n = tile.lats.length;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const m = latLngToMeters(geo, tile.lats[i], tile.lngs[i]);
    const p = project(m.x, m.y);
    pos[i * 3] = p.x;
    pos[i * 3 + 1] = -p.y;
    pos[i * 3 + 2] = tile.ups[i] * ppm;
  }
  const src = tile.idx;
  const keep = [];
  for (let t = 0; t < src.length; t += 3) {
    const a = src[t];
    const b = src[t + 1];
    const c = src[t + 2];
    const lat = (tile.lats[a] + tile.lats[b] + tile.lats[c]) / 3;
    const lng = (tile.lngs[a] + tile.lngs[b] + tile.lngs[c]) / 3;
    if (bundledMeshAt(lat, lng)) continue;
    const z0 = tile.ups[a];
    const z1 = tile.ups[b];
    const z2 = tile.ups[c];
    const up = (z0 + z1 + z2) / 3;
    const span = Math.max(z0, z1, z2) - Math.min(z0, z1, z2);
    // The published mesh includes a flat black sheet on the sea.
    // Courtyards and walls stay, which is what keeps a building recognizable.
    if (span < 0.4 && up < 0.6) continue;
    keep.push(a, b, c);
  }
  if (keep.length < 3) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(tile.uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1));
  geometry.computeBoundingSphere();
  const material = new THREE.ShaderMaterial({
    uniforms: { u_map: { value: tile.tex } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
    fog: false,
    depthWrite: true
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.keepMap = true;
  mesh.frustumCulled = true;
  mesh.renderOrder = 0;
  tile.built = mesh;
  tile.builtKey = key;
  return mesh;
}

export function addHelsinkiTileMeshes(parent, geo, project, ppm, field) {
  if (!active || !focusLL || !loaded.size) return;
  for (const tile of loaded.values()) {
    if (haversineMeters(tile, focusLL) > FAR_M + 400) continue;
    const mesh = meshFor(tile, geo, project, ppm, field);
    if (mesh) parent.push(mesh);
  }
}
