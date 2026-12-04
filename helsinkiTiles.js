////////////////////////////////////////////////////////////
// helsinkiTiles.js — the rest of the Helsinki reality mesh.
//
// The bundled OBJ tiles stop where the city's zip is an empty file. The
// same 2017 model is published as 3D tiles the browser can fetch. Close
// to the board the fine tiles are drawn. Farther out, within a kilometre,
// a coarser level of the same model stands in, and it stays until every
// finer tile that replaces it has arrived. Where a bundled tile already
// covers the ground, the sharper bundle wins.
////////////////////////////////////////////////////////////

import * as THREE from './lib/three/three.module.min.js';
import { haversineMeters, latLngToMeters } from './trackSchema.js';
import { bundledMeshAt, helsinkiCovers, projectKey } from './helsinkiMesh.js';

const TILESET = 'https://kartta.hel.fi/3d/mesh/Helsinki_2017/tileset.json';
// Ellipsoid height minus this is about N2000 at Helsinki. The lowest
// percentiles of a shore tile sit on the water once this is taken off.
const GEOID_M = 19;
// Distance from the rider to the nearest point of a tile. Inside FINE_M
// the finest tiles are used. Out to MID_M, the level that matches the
// beach bundle. The rest of the kilometre stays one step coarser.
const VIEW_M = 1000;
const FINE_M = 200;
const MID_M = 500;
const MAX_LOADED = 720;
const TEX_MAX = 512;

function ceilingFor(gap) {
  if (gap < FINE_M) return 0.07;
  if (gap < MID_M) return 0.3;
  return 0.55;
}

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

function queueTile(uri, dist, sphere, ge) {
  if (!uri || !uri.endsWith('.b3dm') || failed.has(uri)) return;
  wanted.add(uri);
  if (loaded.has(uri) || inflight.has(uri)) return;
  if (pending.some(item => item.url === uri)) return;
  pending.push({ url: uri, dist, r: sphere.r, ge, lat: sphere.lat, lng: sphere.lng });
}

// One pass picks the tiles for this position. A coarser tile stays on
// screen until every finer tile that replaces it has loaded, and those
// finer tiles are not drawn while it is still up. That is what keeps a
// building from being two copies at once.
function visit(node, base) {
  const sphere = sphereOf(node);
  if (!sphere || !focusLL) return { urls: [], ready: true };
  const dist = haversineMeters(sphere, focusLL);
  if (dist > sphere.r + VIEW_M) return { urls: [], ready: true };
  const uri = node.content?.uri ? resolveUri(node.content.uri, base) : null;
  const kids = node.children || [];
  if (uri && uri.endsWith('.json')) {
    const ready = jsonReady.get(uri);
    if (ready?.root) return visit(ready.root, uri);
    if (!jsonCache.has(uri)) loadJson(uri).catch(() => {});
    return { urls: [], ready: false };
  }
  const ge = node.geometricError ?? 0;
  const gap = Math.max(0, dist - sphere.r);
  const b3dm = uri && uri.endsWith('.b3dm') ? uri : null;
  if (kids.length && ge > ceilingFor(gap)) {
    let ready = true;
    const urls = [];
    for (const kid of kids) {
      const sub = visit(kid, base);
      if (!sub.ready) ready = false;
      else urls.push(...sub.urls);
    }
    if (ready) return { urls, ready: true };
    if (b3dm && sphere.r <= 400 && ge <= 1) {
      queueTile(b3dm, dist, sphere, ge);
      if (loaded.has(b3dm)) return { urls: [b3dm], ready: true };
      return { urls, ready: false };
    }
    return { urls, ready: false };
  }
  if (b3dm && gap <= VIEW_M && sphere.r <= 2000) {
    queueTile(b3dm, dist, sphere, ge);
    return { urls: [b3dm], ready: loaded.has(b3dm) };
  }
  return { urls: [], ready: true };
}

let pending = [];
let wanted = new Set();
let showSet = new Set();
let shownSig = '';

let bumpTimer = 0;
function markDirty() {
  if (bumpTimer) return;
  bumpTimer = setTimeout(() => {
    bumpTimer = 0;
    epoch += 1;
  }, 600);
}

function disposeTile(tile) {
  if (tile.built) {
    tile.built.geometry.dispose();
    tile.built.material.dispose();
  }
  if (tile.tex) tile.tex.dispose();
}

function dropTile(url) {
  const tile = loaded.get(url);
  if (!tile) return;
  disposeTile(tile);
  loaded.delete(url);
  showSet.delete(url);
  markDirty();
}

function evictFar() {
  if (!focusLL) return;
  for (const url of [...loaded.keys()]) {
    if (!wanted.has(url)) dropTile(url);
  }
  if (loaded.size <= MAX_LOADED) return;
  const extra = [];
  for (const [url, tile] of loaded) {
    if (showSet.has(url)) continue;
    extra.push([tile.loadedAt || 0, haversineMeters(tile, focusLL), url]);
  }
  extra.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  for (const [, , url] of extra) {
    if (loaded.size <= MAX_LOADED) break;
    dropTile(url);
  }
}

async function loadB3dm(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('b3dm ' + res.status);
  const buf = await res.arrayBuffer();
  const decoded = decodeB3dm(buf);
  if (!decoded) return null;
  const img = fitImage(await loadImage(decoded.jpeg), TEX_MAX);
  const tex = new THREE.CanvasTexture(img);
  // glTF photos are stored top-left. The default flip turns the atlas
  // upside down, so each wall samples a random patch and the black
  // padding becomes a hole.
  tex.flipY = false;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return { ...decoded, tex };
}

function fitImage(img, max) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= max && h <= max) return img;
  const scale = max / Math.max(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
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
  pending = [];
  wanted = new Set();
  const chosen = visit(root, TILESET);
  showSet = new Set(chosen.urls);
  for (const url of showSet) wanted.add(url);
  const sig = chosen.urls.slice().sort().join('|');
  if (sig !== shownSig) {
    shownSig = sig;
    markDirty();
  }
  evictFar();
  const want = pending;
  pending = [];
  want.sort((a, b) => a.dist - b.dist || a.r - b.r);
  const start = [];
  for (const item of want) {
    if (loaded.size + inflight.size >= MAX_LOADED) break;
    if (inflight.size >= 8) break;
    if (!wanted.has(item.url) || inflight.has(item.url)) continue;
    inflight.add(item.url);
    start.push(item);
  }
  mapPool(start, 6, async item => {
    try {
      const tile = await loadB3dm(item.url);
      if (tile) {
        tile.ge = item.ge;
        tile.r = item.r;
        tile.loadedAt = Date.now();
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
  const key = `${projectKey(project, ppm)}|${clipKey(field)}`;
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
  for (const [url, tile] of loaded) {
    if (!showSet.has(url)) continue;
    const mesh = meshFor(tile, geo, project, ppm, field);
    if (mesh) parent.push(mesh);
  }
}
