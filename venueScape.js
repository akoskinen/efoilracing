////////////////////////////////////////////////////////////
// venueScape.js — the water mask and far hills round the course.
//
// Shipped venues load a few small files from data/venues/. Any other course
// builds the same thing in the browser from public map tiles, once, a slice
// at a time. Until it is there the ride draws the satellite photo as before.
////////////////////////////////////////////////////////////

import { maskAt, maskWindow, mercator, readWater, waterMask, windowTiles } from './waterMask.js';
import { HILL_FAR_M, HILL_ZOOM, hillRing, terrarium } from './hillRing.js';
import { latLngToMeters, metersToLatLng } from './trackSchema.js';
import { buildSwell } from './swell.js';

// Round the course: 2 m cells out to 1 km, for piers and beaches.
export const NEAR = { n: 1024, cellM: 2, stepM: 0.25 };
// The whole bay: 24 m cells out to 6 km.
export const FAR = { n: 512, cellM: 24, stepM: 3 };
export const WATER_TILES = { near: 14, far: 11 };
// Courses this close share one venue. The near window still covers them.
export const VENUE_REACH_M = 600;

const WATER_SOURCE = 'https://tiles.openfreemap.org/planet';
const TERRAIN = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
const RETRY_MS = 30000;

/** Terrain tiles that cover a circle, with their addresses. */
export function terrainTiles(lat, lng, radiusM, z) {
  const win = maskWindow(lat, lng, 1, radiusM * 2);
  return windowTiles(win, z).map(t => ({ ...t, url: `${TERRAIN}/${t.z}/${t.x}/${t.y}.png` }));
}

/** heightAt(lat, lng) over loaded tiles { x, y, w, ch, px }. NaN outside them. */
export function terrainSampler(tiles, z, decode) {
  const byKey = new Map(tiles.map(t => [`${t.x},${t.y}`, t]));
  const k = 2 ** z;
  return (lat, lng) => {
    const m = mercator(lat, lng);
    const tx = Math.floor(m.x * k);
    const ty = Math.floor(m.y * k);
    const t = byKey.get(`${tx},${ty}`);
    if (!t) return NaN;
    const px = Math.min(t.w - 1, Math.floor((m.x * k - tx) * t.w));
    const py = Math.min(t.w - 1, Math.floor((m.y * k - ty) * t.w));
    const i = (py * t.w + px) * t.ch;
    return decode(t.px[i], t.px[i + 1], t.px[i + 2]);
  };
}

const metres = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180));

let index = null;
let wanted = null;
let scape = null;
let retryAt = 0;

async function loadImage(url) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();
  return img;
}

async function ok(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}

async function shipped(v) {
  const at = name => `data/venues/${v.id}-${name}`;
  const [near, far, hills] = await Promise.all([
    loadImage(at('near.png')),
    loadImage(at('far.png')),
    v.hills ? ok(at('hills.bin')).then(r => r.arrayBuffer()).then(b => new Int16Array(b)).catch(() => null) : null
  ]);
  return {
    lat: v.lat, lng: v.lng, tint: v.tint || null, seeM: v.seeM || 0, shoalM: v.shoalM || 0, hills, town: v.town ? v.id : null, trees: !!v.trees, front: v.front || 0, turbines: v.turbines || null, filmed: v.filmed ? v.filmed.parts : 0,
    near: { img: near, win: maskWindow(v.lat, v.lng, NEAR.n, NEAR.cellM), stepM: NEAR.stepM },
    far: { img: far, win: maskWindow(v.lat, v.lng, FAR.n, FAR.cellM), stepM: FAR.stepM }
  };
}

const breathe = () => new Promise(r => setTimeout(r, 30));

async function live(lat, lng) {
  const source = (await (await ok(WATER_SOURCE)).json()).tiles[0];
  const out = { lat, lng, tint: null, hills: null };
  for (const [name, spec] of [['near', NEAR], ['far', FAR]]) {
    // Half the detail near the course: the distance map is built on the main
    // thread here, and a phone should not notice.
    const s = name === 'near' ? { ...spec, n: spec.n / 2, cellM: spec.cellM * 2 } : spec;
    const win = maskWindow(lat, lng, s.n, s.cellM);
    const tiles = await Promise.all(windowTiles(win, WATER_TILES[name]).map(async t => {
      const url = source.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y);
      return readWater(new Uint8Array(await (await ok(url)).arrayBuffer()), t);
    }));
    await breathe();
    const bytes = waterMask(tiles, win, s.stepM);
    // A course the map calls dry land (a lake it does not know) keeps its photo.
    if (!bytes || maskAt(bytes, win, s.stepM, lat, lng) < -60) return { ...out, near: null, far: null };
    out[name] = { bytes, win, stepM: s.stepM };
    await breathe();
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const tiles = [];
    for (const t of terrainTiles(lat, lng, HILL_FAR_M, HILL_ZOOM)) {
      ctx.drawImage(await loadImage(t.url), 0, 0);
      tiles.push({ ...t, w: 256, ch: 4, px: ctx.getImageData(0, 0, 256, 256).data });
    }
    await breathe();
    out.hills = hillRing(lat, lng, terrainSampler(tiles, HILL_ZOOM, terrarium));
  } catch (err) {
    console.warn('Far hills unavailable', err);
  }
  return out;
}

function bytesOf(m) {
  if (!m.bytes) {
    const { n } = m.win;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = n;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(m.img, 0, 0);
    const px = ctx.getImageData(0, 0, n, n).data;
    const out = new Uint8Array(n * n);
    for (let i = 0; i < out.length; i++) out[i] = px[i * 4];
    m.bytes = out;
  }
  return m.bytes;
}

/** Metres out from the shore at a lat/lng, below 0 on land. Null without maps or past them. */
export function shoreDistance(s, lat, lng) {
  if (!s || !s.near || !s.far) return null;
  const near = maskAt(bytesOf(s.near), s.near.win, s.near.stepM, lat, lng);
  const far = maskAt(bytesOf(s.far), s.far.win, s.far.stepM, lat, lng);
  // The near map only counts so far out.
  return near !== null && Math.abs(near) < 120 * s.near.stepM ? near : far;
}

/**
 * The water maps as a coast field for the Helsinki mesh: isLand(x, y) in
 * track metres (null past the maps) and bounds. Null without water maps.
 */
export function coastField(s, geo) {
  if (!s || !s.near || !s.far) return null;
  const at = (m, ll) => maskAt(bytesOf(m), m.win, m.stepM, ll.lat, ll.lng);
  const c = latLngToMeters(geo, s.lat, s.lng);
  const r = FAR.n * FAR.cellM / 2;
  return {
    isLand(x, y) {
      const ll = metersToLatLng(geo, x, y);
      const m = at(s.near, ll) ?? at(s.far, ll);
      // A few metres' grace, so quays and rocks at the edge stay.
      return m === null ? null : m < 3;
    },
    bounds: { minX: c.x - r, minY: c.y - r, maxX: c.x + r, maxY: c.y + r }
  };
}

/**
 * The swell at a scape (swell.js), built once: undefined until it is known,
 * null where the sea does not reach. `wish` may set heightM and fromDeg. With
 * another wish the old swell stays until the new one is built.
 */
export function scapeSwell(s, wish = {}) {
  if (!s || !s.near || !s.far) return null;
  const asked = JSON.stringify(wish);
  if (s.swellAsked !== asked && !s.swellBusy) {
    s.swellAsked = asked;
    s.swellBusy = true;
    const map = m => ({ bytes: bytesOf(m), win: m.win, stepM: m.stepM });
    breathe()
      .then(() => buildSwell(map(s.near), map(s.far), wish, breathe))
      .then(b => { s.swell = b; })
      .catch(err => { s.swell = null; console.warn('Swell unavailable', err); })
      .finally(() => { s.swellBusy = false; });
  }
  return s.swell;
}

/** True while a baked town may still be on its way, so nothing else is fetched for the shore. */
export function townExpected(at) {
  if (!at || !wanted) return false;
  if (!index) return true;
  const v = index.find(e => metres(e, at) < VENUE_REACH_M);
  return !!(v && v.town);
}

/**
 * The scape for a course at { lat, lng }, or null while it loads. Safe to
 * call every frame. A new object means new data.
 */
export function venueScape(at) {
  if (!at || !Number.isFinite(at.lat)) return null;
  if (scape && metres(scape, at) < VENUE_REACH_M) return scape;
  if (wanted && metres(wanted, at) < 1) return null;
  if (performance.now() < retryAt && wanted === null) return null;
  const job = wanted = { lat: at.lat, lng: at.lng };
  (async () => {
    if (!index) index = (await (await ok('data/venues/index.json')).json()).venues;
    const v = index.find(e => metres(e, job) < VENUE_REACH_M);
    return v ? shipped(v) : live(job.lat, job.lng);
  })().then(s => {
    if (wanted !== job) return;
    scape = s;
    wanted = null;
  }).catch(err => {
    if (wanted !== job) return;
    wanted = null;
    retryAt = performance.now() + RETRY_MS;
    console.warn('Venue water unavailable', err);
  });
  return null;
}
