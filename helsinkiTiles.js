////////////////////////////////////////////////////////////
// helsinkiTiles.js — the Helsinki reality mesh, streamed.
//
// The city publishes its 2017 model as 3D tiles the browser can fetch.
// This is the main source: close to the board the finest tiles are drawn
// (a few centimetres), and farther out, within a kilometre, a coarser
// level of the same model stands in until every finer tile that replaces
// it has arrived. The bundled OBJ copy in data/helsinki/ is only used
// when the city server cannot be reached (see helsinkiTilesStatus).
////////////////////////////////////////////////////////////

import * as THREE from './lib/three/three.module.min.js';
import { haversineMeters, latLngToMeters } from './trackSchema.js';
import { helsinkiCovers, projectKey } from './helsinkiMesh.js';
import { budgetLeft, loadPhoto, photoTexture, releaseAfterUpload, retireMesh, textureBytes } from './helsinkiGpu.js';
import { airUniforms, CITY_AIR_FRAG, CITY_AIR_VERT, FADE_GLSL } from './chaseAir.js';

const TILESET = 'https://kartta.hel.fi/3d/mesh/Helsinki_2017/tileset.json';
// Ellipsoid height minus this is N2000 (sea level) at Helsinki. Measured
// on the Tuorinniemi tiles: the sea surface in them sits at 17.3–17.6 m.
// It was 19, which put the whole city 1.5 m low and the photographed sea
// under the water line, where it still showed as dark blobs.
const GEOID_M = 17.4;
// Anything below this height is the photographed sea and is not drawn.
// Same height the beach bundle was cut at when it was baked.
const WATER_Z = 0.5;
// Distance from the rider to the nearest point of a tile. Inside FINE_M
// the finest tiles are used (a few centimetres). Out to MID_M, about the
// detail the beach bundle had. Then one step coarser, and past FAR_M one
// more: a metre of error there is under two pixels, and it quarters the
// number of tiles in the outer ring, which was most of the photo memory.
const VIEW_M = 1000;
const FINE_M = 150;
const MID_M = 350;
const FAR_M = 650;
// GPU memory for streamed photos. Tiles on screen always stay; tiles
// that were on screen recently are kept within this, so riding back and
// forth across a level boundary does not fetch the same tiles again.
const BUDGET_BYTES = 192 * 1024 * 1024;
const KEEP_MS = 60000;
// Fine tiles keep 512 px photos. Coarser ones only appear 200 m and more
// away, where 256 px is already finer than the screen.
const FINE_PX = 512;
const COARSE_PX = 256;
// The tree walk runs when the board has moved this far, when a tile or
// index has arrived, and at least this often.
const VISIT_MOVE_M = 15;
// Low triangles the coast field puts on the water are the photogrammetry
// sea: dark sheets and spikes. Taller ones are never cut.
const WATER_CUT_M = 2.5;
const VISIT_MIN_MS = 200;
const VISIT_MAX_MS = 1000;
// A tile this coarse or finer may stand in for its finer tiles while
// they load. Coarser ones are one photo for two kilometres: not worth it.
const STAND_MAX_GE = 4;
// ...and only where it is at most this many times coarser than the
// distance calls for.
const STAND_SLACK = 4;
// Stand-ins this coarse are fetched ahead of the fine tiles, so the
// whole kilometre has something on it within a few seconds. Finer ones
// only stand in when they are already loaded (they were on screen).
const STAND_FETCH_GE = 0.5;
// A tile or index that fails is skipped for a while, then tried again.
const RETRY_MS = 20000;
const MAX_TRIES = 3;

function ceilingFor(gap) {
  if (gap < FINE_M) return 0.07;
  if (gap < MID_M) return 0.3;
  if (gap < FAR_M) return 0.55;
  return 1.1;
}

const VERT = `
varying vec2 vUv;
varying float vHeight;
${CITY_AIR_VERT}
void main() {
  vUv = uv;
  vHeight = position.z;
  airVertex(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// The sea is cut at the water line per pixel, so a triangle that dips
// into the water is trimmed exactly instead of kept or dropped whole.
// Then the game's wash and the distance haze (chaseAir.js), and a tile
// that has just arrived fades in.
const FRAG = `
precision highp float;
uniform sampler2D u_map;
uniform float u_cut;
varying vec2 vUv;
varying float vHeight;
${CITY_AIR_FRAG}
${FADE_GLSL}
void main() {
  if (vHeight < u_cut) discard;
  if (fadeOut()) discard;
  vec3 tex = texture2D(u_map, vUv).rgb;
  if (max(tex.r, max(tex.g, tex.b)) < 0.012) discard;
  gl_FragColor = vec4(cityAir(tex), 1.0);
}
`;

// A tile that arrives in open air fades in over this long. One that takes
// over from a coarser or finer copy of the same patch swaps at once, or
// the patch would flash see-through.
const FADE_MS = 900;

const A = 6378137.0;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);

let root = null;
let rootP = null;
const jsonCache = new Map();
const jsonReady = new Map();
const loaded = new Map();
const inflight = new Set();
const failed = new Map();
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

// The sphere centre never changes, and converting it is five rounds of
// trigonometry, so it is worked out once per node.
const spheres = new WeakMap();
function sphereOf(node) {
  if (spheres.has(node)) return spheres.get(node);
  const s = node?.boundingVolume?.sphere;
  let out = null;
  if (s) {
    const ll = ecefToLlh(s[0], s[1], s[2]);
    out = { lat: ll.lat, lng: ll.lng, r: s[3] };
  }
  spheres.set(node, out);
  return out;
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
    failed.delete(url);
    visitDirty = true;
    return data;
  }).catch(err => {
    jsonCache.delete(url);
    noteFailure(url);
    throw err;
  });
  jsonCache.set(url, p);
  return p;
}

let rootFailures = 0;
let rootRetryAt = 0;

function ensureRoot() {
  if (root || rootP || performance.now() < rootRetryAt) return;
  rootP = loadJson(TILESET).then(data => {
    root = data.root;
    console.info('Helsinki 3D tiles: streaming from the city server');
  }).catch(err => {
    rootP = null;
    rootFailures += 1;
    rootRetryAt = performance.now() + 30000;
    console.warn('Helsinki 3D tiles unavailable', err);
  });
}

/**
 * 'ok' once the city's tileset answered, 'failed' after it has refused
 * twice (offline, or the server is down), otherwise 'loading'. The beach
 * bundle is only used while this is 'failed'.
 */
export function helsinkiTilesStatus() {
  if (root) return 'ok';
  return rootFailures >= 2 ? 'failed' : 'loading';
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

function urgency(item) {
  const gap = Math.max(30, item.dist - item.r);
  return item.ge / (gap * gap);
}

function noteFailure(url) {
  const tries = (failed.get(url)?.tries || 0) + 1;
  failed.set(url, { tries, retryAt: performance.now() + RETRY_MS * tries });
}

// Failed, and not due for another try. It leaves a hole but holds
// nothing else back.
function broken(url) {
  const f = failed.get(url);
  return !!f && (f.tries >= MAX_TRIES || performance.now() < f.retryAt);
}

function queueTile(uri, dist, sphere, ge, stand) {
  wanted.add(uri);
  if (loaded.has(uri) || inflight.has(uri) || pendingUrls.has(uri)) return;
  pendingUrls.add(uri);
  pending.push({ url: uri, dist, r: sphere.r, ge, stand, lat: sphere.lat, lng: sphere.lng });
}

const DONE = { urls: [], ready: true };

// One pass picks the tiles for this position. A finer tile replaces a
// coarser one only once all its siblings have arrived; until then the
// coarser one stays, so a building is never drawn twice. A patch with no
// stand-in shows whatever has arrived and passes the question to the
// tile above. Nothing that is loaded is ever held back because some
// other tile is late: that is what blanked the city before.
// `showSet` still holds the previous pass's choice while this runs.
function visit(node, base) {
  const sphere = sphereOf(node);
  if (!sphere || !focusLL) return DONE;
  const dist = haversineMeters(sphere, focusLL);
  if (dist > sphere.r + VIEW_M) return DONE;
  const uri = node.content?.uri ? resolveUri(node.content.uri, base) : null;
  const kids = node.children || [];
  if (uri && uri.endsWith('.json')) {
    const ready = jsonReady.get(uri);
    if (ready?.root) return visit(ready.root, uri);
    if (broken(uri)) return DONE;
    if (!jsonCache.has(uri)) loadJson(uri).catch(() => {});
    return { urls: [], ready: false };
  }
  const ge = node.geometricError ?? 0;
  const gap = Math.max(0, dist - sphere.r);
  const own = uri && uri.endsWith('.b3dm') && !broken(uri) ? uri : null;
  if (kids.length && ge > ceilingFor(gap)) {
    let ready = true;
    const urls = [];
    for (const kid of kids) {
      const sub = visit(kid, base);
      if (!sub.ready) ready = false;
      urls.push(...sub.urls);
    }
    if (ready) return { urls, ready: true };
    // This tile stands in while it is what was on screen here (the board
    // came closer and its finer tiles are on the way), or while nothing
    // finer has arrived at all. When finer tiles are already up and a
    // new one has only just come into range at the far edge, they stay
    // and the new one is a gap until it lands, as it was a moment ago.
    // Swapping in the coarse tile there blurred everything around the board.
    // A tile far coarser than this distance calls for is shards up close
    // (the coarse levels smooth a whole block into a few triangles), so
    // near the board the fine tiles come in one by one instead.
    const drawn = urls.some(url => loaded.has(url));
    const fits = ge <= STAND_MAX_GE && ge <= STAND_SLACK * ceilingFor(gap);
    if (own && fits && (showSet.has(own) || !drawn)) {
      if (loaded.has(own)) {
        queueTile(own, dist, sphere, ge, true);
        return { urls: [own], ready: true };
      }
      if (ge >= STAND_FETCH_GE) queueTile(own, dist, sphere, ge, true);
    }
    return { urls, ready: false };
  }
  if (own && gap <= VIEW_M && sphere.r <= 2000) {
    queueTile(own, dist, sphere, ge, false);
    return { urls: [own], ready: loaded.has(own) };
  }
  return DONE;
}

// Quadtree path in a tile's name: a child's digits extend its parent's.
function quadDigits(url) {
  const m = /L\d+_(\d+)\.b3dm$/.exec(url);
  return m ? m[1] : null;
}

// Newly shown tiles that take over from a relative that was up a moment
// ago (finer replacing a stand-in, or a coarser one taking the patch back).
let noFade = new Set();
function noteSwaps(prev, next) {
  const exact = new Set();
  const prefixes = new Set();
  for (const url of prev) {
    const d = quadDigits(url);
    if (!d) continue;
    exact.add(d);
    for (let i = 1; i < d.length; i++) prefixes.add(d.slice(0, i));
  }
  if (noFade.size > 4000) noFade = new Set();
  for (const url of next) {
    if (prev.has(url)) continue;
    const d = quadDigits(url);
    if (!d) continue;
    if (prefixes.has(d)) {
      noFade.add(url);
      continue;
    }
    for (let i = 1; i < d.length; i++) {
      if (exact.has(d.slice(0, i))) {
        noFade.add(url);
        break;
      }
    }
  }
}

function fadeOf(tile) {
  return Math.min(1, Math.max(0, (performance.now() - tile.fadeFrom) / FADE_MS));
}

let pending = [];
let pendingUrls = new Set();
let wanted = new Set();
let showSet = new Set();
let shownSig = '';
let visitDirty = true;
let lastVisitAt = 0;
let lastVisitLL = null;

let bumpTimer = 0;
function markDirty() {
  if (bumpTimer) return;
  bumpTimer = setTimeout(() => {
    bumpTimer = 0;
    epoch += 1;
  }, 600);
}

function dropTile(url) {
  const tile = loaded.get(url);
  if (!tile) return;
  loaded.delete(url);
  showSet.delete(url);
  const tex = tile.tex;
  if (tile.built) retireMesh(tile.built, () => tex && tex.dispose());
  else if (tex) tex.dispose();
  tile.built = null;
  // Straight away, not on the debounce: the scene must let go of the
  // mesh before its buffers are freed.
  epoch += 1;
}

// Tiles on screen stay. The rest are kept for a while in case the board
// comes back, as long as the photos fit the budget; the oldest go first.
function evict() {
  if (!focusLL) return;
  const now = performance.now();
  let bytes = 0;
  const spare = [];
  for (const [url, tile] of loaded) {
    if (wanted.has(url)) {
      tile.seenAt = now;
      bytes += tile.bytes;
      continue;
    }
    if (now - tile.seenAt > KEEP_MS || haversineMeters(tile, focusLL) > VIEW_M + 400) {
      dropTile(url);
      continue;
    }
    bytes += tile.bytes;
    spare.push([tile.seenAt, url, tile.bytes]);
  }
  if (bytes <= BUDGET_BYTES) return;
  spare.sort((a, b) => a[0] - b[0]);
  for (const [, url, size] of spare) {
    if (bytes <= BUDGET_BYTES) break;
    dropTile(url);
    bytes -= size;
  }
}

async function loadB3dm(url, ge) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('b3dm ' + res.status);
  const buf = await res.arrayBuffer();
  const decoded = decodeB3dm(buf);
  if (!decoded) return null;
  const { lats, lngs, ups, uv, idx, lat, lng, jpeg } = decoded;
  const keep = keptTriangles(ups, idx);
  // Open sea: nothing to show, so no photo is decoded and the tile costs
  // almost nothing while it stands in.
  if (keep.length < 3) return { lat, lng, empty: true, bytes: 0 };
  const blobUrl = URL.createObjectURL(new Blob([jpeg], { type: 'image/jpeg' }));
  let img;
  try {
    img = await loadPhoto(blobUrl, ge <= 0.07 ? FINE_PX : COARSE_PX);
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
  // glTF photos are stored top-left. The default flip turns the atlas
  // upside down, so each wall samples a random patch and the black
  // padding becomes a hole.
  const tex = photoTexture(img, false);
  return { lats, lngs, ups, uv, keep, lat, lng, tex, bytes: textureBytes(tex) };
}

// Which triangles of a tile to draw. Worked out once when the tile
// arrives, not each time the scene is rebuilt.
function keptTriangles(ups, src) {
  const keep = [];
  for (let t = 0; t < src.length; t += 3) {
    const a = src[t];
    const b = src[t + 1];
    const c = src[t + 2];
    // Wholly under the water line: the shader would discard every pixel.
    if (Math.max(ups[a], ups[b], ups[c]) < WATER_Z) continue;
    keep.push(a, b, c);
  }
  const n = ups.length;
  return n < 65536 ? new Uint16Array(keep) : new Uint32Array(keep);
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
  // This runs every frame. The walk, the signature and the eviction are
  // only worth redoing when something changed.
  const now = performance.now();
  const moved = lastVisitLL ? haversineMeters(lastVisitLL, focusLL) : Infinity;
  const since = now - lastVisitAt;
  if (since < VISIT_MIN_MS) return;
  if (!visitDirty && moved < VISIT_MOVE_M && since < VISIT_MAX_MS) return;
  visitDirty = false;
  lastVisitAt = now;
  lastVisitLL = focusLL;

  pending = [];
  pendingUrls = new Set();
  wanted = new Set();
  const chosen = visit(root, TILESET);
  const prevShow = showSet;
  showSet = new Set(chosen.urls);
  for (const url of showSet) wanted.add(url);
  const sig = chosen.urls.slice().sort().join('|');
  if (sig !== shownSig) {
    shownSig = sig;
    noteSwaps(prevShow, showSet);
    markDirty();
  }
  evict();
  const want = pending;
  pending = [];
  pendingUrls = new Set();
  // Biggest visible error first, weighted hard towards the board: a
  // tile's error over the squared distance to its nearest edge. The big
  // stand-ins that cover the kilometre come first, then the patch under
  // the board and its fine tiles, and the far ring fills in after.
  want.sort((a, b) => urgency(b) - urgency(a));
  const start = [];
  for (const item of want) {
    if (inflight.size >= 8) break;
    if (inflight.has(item.url)) continue;
    inflight.add(item.url);
    start.push(item);
  }
  mapPool(start, 6, async item => {
    try {
      // A tile that will not decode counts as empty, so it is not
      // fetched again on every pass.
      const tile = await loadB3dm(item.url, item.ge)
        || { lat: item.lat, lng: item.lng, empty: true, bytes: 0 };
      tile.ge = item.ge;
      tile.r = item.r;
      tile.seenAt = performance.now();
      loaded.set(item.url, tile);
      failed.delete(item.url);
      active = true;
      markDirty();
    } catch (err) {
      noteFailure(item.url);
      console.warn('Helsinki 3D tile', item.url, err);
    } finally {
      inflight.delete(item.url);
      visitDirty = true;
    }
  });
  active = loaded.size > 0;
}

export function helsinkiTileEpoch() {
  return active ? epoch + 1 : 0;
}

// Coarse stand-ins smooth the shore over metres, so their sea sits as
// high as their error and shows as dark sheets on the water. They only
// stand in for a few seconds, so their low ground is cut with it.
function cutFor(ge) {
  return Math.max(WATER_Z, (ge || 0) * 0.5);
}

function clipKey(field) {
  if (!field || !field.isLand || !field.bounds) return 'none';
  const b = field.bounds;
  return [b.minX, b.minY, b.maxX, b.maxY].map(v => Math.round(v)).join(',');
}

function meshFor(tile, geo, project, ppm, field, key, budget) {
  if (tile.builtKey === key) return tile.built;
  // Out of time this frame: keep the old mesh up and finish next frame.
  if (!budgetLeft(budget)) return tile.built;
  if (tile.built) {
    // Still in the scene until this pass swaps it out, before any draw.
    tile.built.geometry.dispose();
    tile.built.material.dispose();
    tile.built = null;
  }
  tile.builtKey = key;
  const n = tile.lats.length;
  const pos = new Float32Array(n * 3);
  const mx = new Float32Array(n);
  const my = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const m = latLngToMeters(geo, tile.lats[i], tile.lngs[i]);
    const p = project(m.x, m.y);
    mx[i] = m.x;
    my[i] = m.y;
    pos[i * 3] = p.x;
    pos[i * 3 + 1] = -p.y;
    pos[i * 3 + 2] = tile.ups[i] * ppm;
  }
  const onLand = field && field.isLand;
  const src = tile.keep;
  let idx = src;
  if (onLand) {
    const keep = [];
    const ups = tile.ups;
    for (let t = 0; t < src.length; t += 3) {
      const a = src[t];
      const b = src[t + 1];
      const c = src[t + 2];
      if (Math.max(ups[a], ups[b], ups[c]) < WATER_CUT_M
        && onLand((mx[a] + mx[b] + mx[c]) / 3, (my[a] + my[b] + my[c]) / 3) === false) continue;
      keep.push(a, b, c);
    }
    if (keep.length < 3) return null;
    idx = n < 65536 ? new Uint16Array(keep) : new Uint32Array(keep);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', releaseAfterUpload(new THREE.BufferAttribute(pos, 3)));
  geometry.setAttribute('uv', new THREE.BufferAttribute(tile.uv, 2));
  const index = new THREE.BufferAttribute(idx, 1);
  // The tile's own list is reused for the next build; a filtered copy is not.
  geometry.setIndex(idx === src ? index : releaseAfterUpload(index));
  geometry.computeBoundingSphere();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      u_map: { value: tile.tex },
      u_cut: { value: cutFor(tile.ge) * ppm },
      u_fade: { value: fadeOf(tile) },
      ...airUniforms
    },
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
  const fade = material.uniforms.u_fade;
  mesh.onBeforeRender = () => {
    if (fade.value < 1) fade.value = fadeOf(tile);
  };
  tile.built = mesh;
  return mesh;
}

export function addHelsinkiTileMeshes(parent, geo, project, ppm, field, budget) {
  if (!active || !focusLL || !loaded.size) return;
  const key = `${projectKey(project, ppm)}|${clipKey(field)}`;
  const near = [];
  const now = performance.now();
  for (const [url, tile] of loaded) {
    if (tile.empty || !showSet.has(url)) continue;
    if (tile.fadeFrom === undefined) {
      tile.fadeFrom = noFade.has(url) ? -Infinity : now;
      noFade.delete(url);
    }
    near.push([haversineMeters(tile, focusLL), tile]);
  }
  near.sort((a, b) => a[0] - b[0]);
  for (const [, tile] of near) {
    const mesh = meshFor(tile, geo, project, ppm, field, key, budget);
    if (mesh) parent.push(mesh);
  }
}

/** After a lost WebGL context: forget every tile, they load again. */
export function resetHelsinkiTiles() {
  loaded.clear();
  showSet = new Set();
  shownSig = '';
  visitDirty = true;
  active = false;
  epoch += 1;
}

/** Counts for the console: `(await import('./helsinkiTiles.js')).helsinkiTilesDebug()`. */
export function helsinkiTilesDebug() {
  const byGe = {};
  for (const url of showSet) {
    const tile = loaded.get(url);
    const ge = tile ? tile.ge : 'waiting';
    byGe[ge] = (byGe[ge] || 0) + 1;
  }
  return {
    loaded: loaded.size,
    inflight: inflight.size,
    failed: failed.size,
    shown: showSet.size,
    shownByError: byGe,
    photoMB: Math.round([...loaded.values()].reduce((s, t) => s + (t.bytes || 0), 0) / 1e6)
  };
}
