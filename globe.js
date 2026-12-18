////////////////////////////////////////////////////////////
// globe.js — the world map as a satellite globe.
//
// The earth is a sphere covered in the same Esri imagery tiles as the
// flat map. Dragging spins it, the wheel and a pinch zoom in and out.
// Track markers cluster when they would sit on top of each other, and
// split onto their real positions as the camera comes closer. The course
// mesh is not this globe: nothing here loads it.
////////////////////////////////////////////////////////////

import * as THREE from './lib/three/three.module.min.js';
import { haversineMeters, latLngToWorldPx } from './trackSchema.js';

export const GLOBE_ZOOM_MIN = 2.35;
export const GLOBE_ZOOM_MAX = 19;
export const GLOBE_FOV = 30;
const EARTH_M = 6378137;
const M_PER_DEG = 111319.49;
const TILE = 256;

export function clampZoom(zoom) {
  return Math.max(GLOBE_ZOOM_MIN, Math.min(GLOBE_ZOOM_MAX, zoom));
}

export function latLngToDir(lat, lng) {
  const phi = lat * Math.PI / 180;
  const lam = lng * Math.PI / 180;
  const c = Math.cos(phi);
  return { x: c * Math.sin(lam), y: Math.sin(phi), z: c * Math.cos(lam) };
}

export function dirToLatLng(d) {
  const n = Math.hypot(d.x, d.y, d.z) || 1;
  const y = Math.max(-1, Math.min(1, d.y / n));
  return {
    lat: Math.asin(y) * 180 / Math.PI,
    lng: Math.atan2(d.x / n, d.z / n) * 180 / Math.PI
  };
}

export function centroidLatLng(places) {
  const sum = { x: 0, y: 0, z: 0 };
  for (const p of places) {
    const d = latLngToDir(p.lat, p.lng);
    sum.x += d.x;
    sum.y += d.y;
    sum.z += d.z;
  }
  return dirToLatLng(sum);
}

// The camera never goes farther out than this, in earth radii.
const FARTHEST = 4.2;
// Nor closer than this: about 13 m up. The globe used to stop at 1.02 radii
// (127 km), so every zoom past ~10 drew the same picture and a dive into a
// course froze there before cutting to the ride. It now comes down to the
// 5 km view where the ride camera takes over, and further if you zoom.
const NEAREST = 1 + 2e-6;

/** Camera distance from the earth's centre, in earth radii. */
export function cameraDistance(zoom, lat, viewH) {
  const mpp = Math.cos(lat * Math.PI / 180) * (2 * Math.PI * EARTH_M) / (TILE * 2 ** zoom);
  const ground = Math.max(1, viewH) * mpp;
  const half = (GLOBE_FOV * Math.PI / 180) / 2;
  const dist = 1 + (ground / 2) / Math.tan(half) / EARTH_M;
  return Math.min(FARTHEST, Math.max(NEAREST, dist));
}

/**
 * The zoom at which the camera reaches FARTHEST. Any zoom below it draws
 * the same picture, so the wheel has to stop here: zoom spent below it
 * was a dead range the wheel had to climb out of before anything moved.
 */
export function farthestZoom(lat, viewH) {
  const half = (GLOBE_FOV * Math.PI / 180) / 2;
  const mpp = (FARTHEST - 1) * EARTH_M * 2 * Math.tan(half) / Math.max(1, viewH);
  const c = Math.max(0.05, Math.cos(lat * Math.PI / 180));
  return Math.log2(c * 2 * Math.PI * EARTH_M / (TILE * mpp));
}

/**
 * Never below the farthest the camera goes for this view, nor past the
 * closest. The floor is a height, not a fixed zoom: GLOBE_ZOOM_MIN used to
 * hold the view at zoom 2.35, and toward a pole that is closer to the
 * ground than the equator's floor, so turning the earth north zoomed in.
 */
export function clampViewZoom(zoom, lat, viewH) {
  return Math.max(farthestZoom(lat, viewH), Math.min(GLOBE_ZOOM_MAX, zoom));
}

/**
 * The view's zoom is a map zoom, and a map zoom at a higher latitude is a
 * lower camera (Mercator stretches toward the poles). This is the zoom at
 * `toLat` that keeps the camera at the height `zoom` gives at `fromLat`,
 * so turning the earth never changes how high you are.
 */
export function zoomAtLat(zoom, fromLat, toLat) {
  const c0 = Math.max(0.05, Math.cos(fromLat * Math.PI / 180));
  const c1 = Math.max(0.05, Math.cos(toLat * Math.PI / 180));
  return zoom + Math.log2(c1 / c0);
}

function cameraBasis(view, height) {
  const dist = cameraDistance(view.zoom, view.lat, height);
  const dir = latLngToDir(view.lat, view.lng);
  const cam = { x: dir.x * dist, y: dir.y * dist, z: dir.z * dist };
  const forward = { x: -dir.x, y: -dir.y, z: -dir.z };
  // right = forward × world up. At the pole that cross vanishes, so fall back to east.
  let right = { x: -forward.z, y: 0, z: forward.x };
  const rl = Math.hypot(right.x, right.z);
  if (rl < 1e-4) right = { x: 1, y: 0, z: 0 };
  else right = { x: right.x / rl, y: 0, z: right.z / rl };
  const up = {
    x: right.y * forward.z - right.z * forward.y,
    y: right.z * forward.x - right.x * forward.z,
    z: right.x * forward.y - right.y * forward.x
  };
  return { cam, forward, right, up, dist };
}

/** Screen position of a lat/lng. `front` is false on the far side of the earth. */
export function projectLatLng(lat, lng, view, width, height) {
  const { cam, forward, right, up } = cameraBasis(view, height);
  const p = latLngToDir(lat, lng);
  const look = latLngToDir(view.lat, view.lng);
  const front = p.x * look.x + p.y * look.y + p.z * look.z > 0.08;
  const rel = { x: p.x - cam.x, y: p.y - cam.y, z: p.z - cam.z };
  const vz = rel.x * forward.x + rel.y * forward.y + rel.z * forward.z;
  const vx = rel.x * right.x + rel.y * right.y + rel.z * right.z;
  const vy = rel.x * up.x + rel.y * up.y + rel.z * up.z;
  // In front of the eye at all. The camera now comes down to a few metres,
  // so this cannot be a fixed fraction of the earth's radius.
  if (!(vz > 1e-12)) return { x: 0, y: 0, front: false };
  const f = (height / 2) / Math.tan((GLOBE_FOV * Math.PI / 180) / 2);
  return { x: width / 2 + f * vx / vz, y: height / 2 - f * vy / vz, front };
}

// Select individual courses even when several share a marker. A distant
// point behind the horizon can project inside the viewport too.
export function nearestVisiblePlace(places, view, width, height) {
  const { cam } = cameraBasis(view, height);
  let best = null;
  let distance = Infinity;
  for (const place of places) {
    const p = latLngToDir(place.lat, place.lng);
    if (cam.x * p.x + cam.y * p.y + cam.z * p.z <= 1) continue;
    const { x, y } = projectLatLng(place.lat, place.lng, view, width, height);
    if (x < 0 || y < 0 || x > width || y > height) continue;
    const d = Math.hypot(x - width / 2, y - height / 2);
    if (d < distance) {
      best = place;
      distance = d;
    }
  }
  return best;
}

/**
 * Keep turning after a flick. `vel` is bitmap pixels per second, the same
 * sense as a drag. The motion eases off over about half a second.
 */
const COAST_TAU = 0.55;

export function throwVelocity(samples) {
  if (!samples || samples.length < 2) return null;
  const b = samples[samples.length - 1];
  let a = samples[0];
  for (let i = samples.length - 1; i >= 0; i--) {
    if (b.t - samples[i].t >= 70) {
      a = samples[i];
      break;
    }
  }
  const dt = (b.t - a.t) / 1000;
  if (!(dt > 0.016)) return null;
  let vx = (b.x - a.x) / dt;
  let vy = (b.y - a.y) / dt;
  const speed = Math.hypot(vx, vy);
  if (speed < 40) return null;
  const cap = 2800;
  if (speed > cap) {
    vx *= cap / speed;
    vy *= cap / speed;
  }
  return { vx, vy };
}

export function coastView(view, vel, dt, viewH) {
  const t = Math.max(0, dt);
  const moved = dragView(view, vel.vx * t, vel.vy * t, viewH);
  const decay = Math.exp(-t / COAST_TAU);
  return {
    view: moved,
    vel: { vx: vel.vx * decay, vy: vel.vy * decay }
  };
}

/** Where a screen point meets the earth, or null when it misses. */
export function unprojectLatLng(sx, sy, view, width, height) {
  const { cam, forward, right, up } = cameraBasis(view, height);
  const f = (height / 2) / Math.tan((GLOBE_FOV * Math.PI / 180) / 2);
  const vx = (sx - width / 2) / f;
  const vy = -(sy - height / 2) / f;
  const dir = {
    x: forward.x + right.x * vx + up.x * vy,
    y: forward.y + right.y * vx + up.y * vy,
    z: forward.z + right.z * vx + up.z * vy
  };
  const a = dir.x * dir.x + dir.y * dir.y + dir.z * dir.z;
  const b = 2 * (cam.x * dir.x + cam.y * dir.y + cam.z * dir.z);
  const c = cam.x * cam.x + cam.y * cam.y + cam.z * cam.z - 1;
  const disc = b * b - 4 * a * c;
  if (disc < 0 || !(a > 0)) return null;
  const s = Math.sqrt(disc);
  // The near root is c / q. Written as (-b - s) / 2a it cancels to noise
  // when the camera is a few km up, and the far side of the earth won.
  const q = -0.5 * (b + (b < 0 ? -s : s));
  if (q === 0) return null;
  const r1 = q / a;
  const r2 = c / q;
  const near = Math.min(r1, r2);
  const far = Math.max(r1, r2);
  const t = near > 1e-12 ? near : far;
  if (!(t > 1e-12)) return null;
  return dirToLatLng({
    x: cam.x + dir.x * t,
    y: cam.y + dir.y * t,
    z: cam.z + dir.z * t
  });
}

function wrapLng(lng) {
  return ((lng + 180) % 360 + 360) % 360 - 180;
}

const MAX_LAT = 85;

/**
 * Turn the earth so the ground point `anchor` sits at screen (sx, sy), at
 * the height `zoom` gives at `view.lat`. This is how a finger holds the
 * ground: the point it went down on stays under it. Returns the view and
 * how many pixels it still misses by (Infinity when the point cannot get
 * there, e.g. it would have to come round from behind the earth).
 */
export function placeAt(view, anchor, sx, sy, zoom, width, height) {
  const refLat = view.lat;
  const height0 = clampViewZoom(zoom, refLat, height);
  const at = (lat, lng) => ({ lat, lng, zoom: zoomAtLat(height0, refLat, lat) });
  let v = at(view.lat, view.lng);
  let err = Infinity;
  const eps = 0.02;
  for (let i = 0; i < 14; i++) {
    const p = projectLatLng(anchor.lat, anchor.lng, v, width, height);
    if (!p.front) break;
    const ex = sx - p.x;
    const ey = sy - p.y;
    err = Math.hypot(ex, ey);
    if (err < 0.35) break;
    const pLat = projectLatLng(anchor.lat, anchor.lng, at(v.lat + eps, v.lng), width, height);
    const pLng = projectLatLng(anchor.lat, anchor.lng, at(v.lat, wrapLng(v.lng + eps)), width, height);
    if (!pLat.front || !pLng.front) break;
    const dpxDlat = (pLat.x - p.x) / eps;
    const dpyDlat = (pLat.y - p.y) / eps;
    const dpxDlng = (pLng.x - p.x) / eps;
    const dpyDlng = (pLng.y - p.y) / eps;
    const det = dpxDlat * dpyDlng - dpxDlng * dpyDlat;
    if (!(Math.abs(det) > 1e-9)) break;
    let dlat = (ex * dpyDlng - ey * dpxDlng) / det;
    let dlng = (ey * dpxDlat - ex * dpyDlat) / det;
    const step = Math.hypot(dlat, dlng);
    if (step > 6) {
      dlat *= 6 / step;
      dlng *= 6 / step;
    }
    v = at(Math.max(-MAX_LAT, Math.min(MAX_LAT, v.lat + dlat)), wrapLng(v.lng + dlng));
  }
  const last = projectLatLng(anchor.lat, anchor.lng, v, width, height);
  err = last.front ? Math.hypot(sx - last.x, sy - last.y) : Infinity;
  return { view: v, err };
}

/** Change zoom while keeping the earth point under (sx, sy) where it is. */
export function zoomAbout(view, sx, sy, zoom, width, height) {
  const hit = unprojectLatLng(sx, sy, view, width, height);
  if (!hit) return { ...view, zoom: clampViewZoom(zoom, view.lat, height) };
  return placeAt(view, hit, sx, sy, zoom, width, height).view;
}

/** Drag the earth with the pointer. The surface follows the finger. */
export function dragView(view, dx, dy, viewH) {
  const dist = cameraDistance(view.zoom, view.lat, viewH);
  const half = (GLOBE_FOV * Math.PI / 180) / 2;
  const mpp = (2 * (dist - 1) * EARTH_M * Math.tan(half)) / Math.max(1, viewH);
  // Screen y grows downward. Pulling down looks further north, so the ground moves down with the hand.
  const lat = Math.max(-MAX_LAT, Math.min(MAX_LAT, view.lat + (dy * mpp) / M_PER_DEG));
  const cos = Math.max(0.08, Math.cos(view.lat * Math.PI / 180));
  const lng = wrapLng(view.lng + (-dx * mpp) / (M_PER_DEG * cos));
  // Same height above the ground wherever the earth is turned to.
  return { lat, lng, zoom: zoomAtLat(view.zoom, view.lat, lat) };
}

export function lerpLng(a, b, t) {
  const d = ((b - a + 540) % 360) - 180;
  return a + d * t;
}

/**
 * Group places whose markers would overlap, or that sit on the same spot.
 * `project(lat, lng)` returns `{x, y, front}`. Places on the far side are left out.
 */
export function clusterPlaces(places, project, radiusPx, sameSpotM) {
  const pending = places.map((p, i) => ({ ...p, i }));
  const used = new Set();
  const clusters = [];
  for (const p of pending) {
    if (used.has(p.i)) continue;
    const screen = project(p.lat, p.lng);
    if (!screen?.front) {
      used.add(p.i);
      continue;
    }
    const members = [p];
    used.add(p.i);
    for (const q of pending) {
      if (used.has(q.i)) continue;
      const qs = project(q.lat, q.lng);
      const nearScreen = !!(qs?.front) && Math.hypot(qs.x - screen.x, qs.y - screen.y) <= radiusPx;
      const nearGround = haversineMeters(p, q) <= sameSpotM;
      if (nearScreen || nearGround) {
        members.push(q);
        used.add(q.i);
      }
    }
    const c = centroidLatLng(members);
    clusters.push({ places: members, lat: c.lat, lng: c.lng });
  }
  return clusters;
}

export function placeSpanM(places) {
  let span = 0;
  for (let i = 0; i < places.length; i++) {
    for (let j = i + 1; j < places.length; j++) {
      span = Math.max(span, haversineMeters(places[i], places[j]));
    }
  }
  return span;
}

/** Zoom that fits every place in view, centred on them. Higher means closer. */
export function fitClusterZoom(places, width, height) {
  const c = centroidLatLng(places);
  const limit = Math.min(width, height) * 0.34;
  let lo = GLOBE_ZOOM_MIN;
  let hi = GLOBE_ZOOM_MAX;
  let best = GLOBE_ZOOM_MAX;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    const view = { lat: c.lat, lng: c.lng, zoom: mid };
    let maxR = 0;
    let ok = true;
    for (const p of places) {
      const s = projectLatLng(p.lat, p.lng, view, width, height);
      if (!s.front) {
        ok = false;
        break;
      }
      maxR = Math.max(maxR, Math.hypot(s.x - width / 2, s.y - height / 2));
    }
    if (ok && maxR <= limit) {
      best = mid;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best;
}

function wrapTileX(x, z) {
  const n = 1 << z;
  return ((x % n) + n) % n;
}

function pushTile(out, seen, z, x, y) {
  const n = 1 << z;
  if (y < 0 || y >= n) return;
  const wx = wrapTileX(x, z);
  const key = `${z}/${wx}/${y}`;
  if (seen.has(key)) return;
  seen.add(key);
  out.push({ z, x: wx, y });
}

function tileWindow(view, width, height, z, pad) {
  const center = latLngToWorldPx(view.lat, view.lng, z);
  const scale = 2 ** (z - view.zoom);
  const halfW = (width / 2) * scale * pad;
  const halfH = (height / 2) * scale * pad;
  const tx0 = Math.floor((center.x - halfW) / TILE) - 1;
  const tx1 = Math.floor((center.x + halfW) / TILE) + 1;
  const n = 1 << z;
  const ty0 = Math.max(0, Math.floor((center.y - halfH) / TILE) - 1);
  const ty1 = Math.min(n - 1, Math.floor((center.y + halfH) / TILE) + 1);
  return { tx0, tx1, ty0, ty1, count: (tx1 - tx0 + 1) * (ty1 - ty0 + 1) };
}

function addDetail(out, seen, view, width, height, z) {
  if (z <= 2 || z > 17) return false;
  let pad = 1.7;
  let win = tileWindow(view, width, height, z, pad);
  while (win.count > 72 && pad > 0.9) {
    pad -= 0.2;
    win = tileWindow(view, width, height, z, pad);
  }
  if (win.count > 96) return false;
  for (let y = win.ty0; y <= win.ty1; y++) {
    for (let x = win.tx0; x <= win.tx1; x++) pushTile(out, seen, z, x, y);
  }
  return true;
}

/**
 * Imagery for this view. A z=2 shell covers the whole earth, including the
 * limbs. The centre steps up a level as the zoom crosses each integer, and
 * the level under that stays loaded so the sharper tiles have something
 * under them while they arrive.
 */
export function tilesForView(view, width, height) {
  const out = [];
  const seen = new Set();
  const shell = 2;
  const nShell = 1 << shell;
  for (let y = 0; y < nShell; y++) {
    for (let x = 0; x < nShell; x++) pushTile(out, seen, shell, x, y);
  }
  // A third of the way toward the next integer, start that sharper level.
  const target = Math.max(shell + 1, Math.min(16, Math.round(view.zoom + 0.35)));
  if (target > 3) addDetail(out, seen, view, width, height, target - 1);
  if (!addDetail(out, seen, view, width, height, target)) {
    for (let z = target - 1; z > shell; z--) {
      if (addDetail(out, seen, view, width, height, z)) break;
    }
  }
  return out;
}

let renderer = null;
let scene = null;
let camera = null;
let base = null;
const meshes = new Map();
let failed = false;

function mercatorLat(mercY) {
  const n = Math.PI - 2 * Math.PI * mercY;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

// Tiles all sit on the unit sphere and are drawn coarse to fine without a
// depth test (renderOrder is the zoom), so a finer tile always covers the
// coarser one under it. They used to float up to 25 km proud of each other
// to win the depth test, which is fine from orbit and wrong from 5 km.
// Back faces are culled, so the far side of the earth never paints over.
// Each tile's vertices are stored relative to its own centre, which keeps
// float precision to millimetres when the camera is a few km up.
function tileGeometry(z, x, y) {
  const segs = z <= 3 ? 16 : 8;
  const n = 1 << z;
  const positions = [];
  const uvs = [];
  const indices = [];
  const radius = 1;
  for (let j = 0; j <= segs; j++) {
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const v = j / segs;
      const lng = ((x + u) / n) * 360 - 180;
      const lat = mercatorLat((y + v) / n);
      const d = latLngToDir(lat, lng);
      positions.push(d.x * radius, d.y * radius, d.z * radius);
      uvs.push(u, 1 - v);
    }
  }
  const row = segs + 1;
  for (let j = 0; j < segs; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * row + i;
      // Counter-clockwise seen from outside the earth.
      indices.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  }
  // Mercator stops near 85°. A fan closes the pole. Each wedge carries the
  // colour along the tile's edge on up to the pole, so neighbouring tiles
  // (whose edges match) meet without a seam. A single texel per tile used
  // to give flat wedges of different shades, a pinwheel at the pole.
  const capPole = (poleLat, edgeLat, uvY) => {
    const base = positions.length / 3;
    for (let i = 0; i <= segs; i++) {
      const lng = ((x + i / segs) / n) * 360 - 180;
      const d = latLngToDir(edgeLat, lng);
      positions.push(d.x * radius, d.y * radius, d.z * radius);
      uvs.push(i / segs, uvY);
    }
    const p = latLngToDir(poleLat, 0);
    const north = poleLat > 0;
    for (let i = 0; i < segs; i++) {
      const tip = positions.length / 3;
      positions.push(p.x * radius, p.y * radius, p.z * radius);
      uvs.push((i + 0.5) / segs, uvY);
      if (north) indices.push(base + i, base + i + 1, tip);
      else indices.push(base + i + 1, base + i, tip);
    }
  };
  if (y === 0) capPole(90, mercatorLat(y / n), 0.985);
  if (y === n - 1) capPole(-90, mercatorLat((y + 1) / n), 0.015);
  const mid = latLngToDir(
    mercatorLat((y + 0.5) / n),
    ((x + 0.5) / n) * 360 - 180
  );
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] -= mid.x;
    positions[i + 1] -= mid.y;
    positions[i + 2] -= mid.z;
  }
  const geo = new THREE.BufferGeometry();
  geo.userData.centre = mid;
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  return geo;
}

function setupGlobe() {
  if (renderer || failed) return renderer;
  try {
    const canvas = document.createElement('canvas');
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true
    });
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x0c1a22, 1);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(GLOBE_FOV, 1, 0.001, 40);
    base = new THREE.Mesh(
      new THREE.SphereGeometry(0.94, 64, 48),
      new THREE.MeshBasicMaterial({ color: 0x0c3344, depthTest: false, depthWrite: false })
    );
    base.renderOrder = 0;
    scene.add(base);
    return renderer;
  } catch (err) {
    console.warn('Globe: WebGL unavailable', err);
    failed = true;
    renderer = null;
    return null;
  }
}

function tileMesh(z, x, y, image) {
  const key = `${z}/${x}/${y}`;
  let entry = meshes.get(key);
  if (!entry) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.FrontSide,
      depthTest: false,
      depthWrite: false
    });
    const geo = tileGeometry(z, x, y);
    entry = { mesh: new THREE.Mesh(geo, mat), texture: null, image: null };
    const c = geo.userData.centre;
    entry.mesh.position.set(c.x, c.y, c.z);
    entry.mesh.renderOrder = z;
    scene.add(entry.mesh);
    meshes.set(key, entry);
  }
  entry.last = performance.now();
  if (image && entry.image !== image) {
    if (entry.texture) entry.texture.dispose();
    const tex = new THREE.Texture(image);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    entry.mesh.material.map = tex;
    entry.mesh.material.needsUpdate = true;
    entry.texture = tex;
    entry.image = image;
  }
  entry.mesh.visible = !!(entry.image);
  return entry;
}

const UPLOADS_PER_FRAME = 4;

// Mercator imagery stops at about 85°. Each tile closes its own pole with
// streaks of its edge colour, and one cap per pole fades in over them, in
// the average colour along that edge, so the pole is one even surface.
const POLE_FADE_FROM = 85.05;
const POLE_FADE_TO = 86.6;
const poles = { north: null, south: null };

function polarCap(north) {
  const segs = 128;
  const rings = 10;
  const positions = [];
  const alpha = [];
  const indices = [];
  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    const lat = (north ? 1 : -1) * (POLE_FADE_FROM + (90 - POLE_FADE_FROM) * t);
    const fade = Math.min(1, ((90 - POLE_FADE_FROM) * t) / (POLE_FADE_TO - POLE_FADE_FROM));
    const a = fade * fade * (3 - 2 * fade);
    for (let i = 0; i <= segs; i++) {
      const d = latLngToDir(lat, (i / segs) * 360 - 180);
      positions.push(d.x, d.y, d.z);
      alpha.push(1, 1, 1, a);
    }
  }
  const row = segs + 1;
  for (let r = 0; r < rings; r++) {
    for (let i = 0; i < segs; i++) {
      const lo = r * row + i;
      const hi = lo + row;
      // Counter-clockwise from outside, the same way the tiles' own caps wind.
      if (north) indices.push(lo, lo + 1, hi + 1, lo, hi + 1, hi);
      else indices.push(lo + 1, lo, hi, lo + 1, hi, hi + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(alpha), 4));
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
    transparent: true,
    side: THREE.FrontSide,
    depthTest: false,
    depthWrite: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 100;
  mesh.visible = false;
  scene.add(mesh);
  return { mesh, coloured: false };
}

// Average the outermost row of the z=2 tiles along a pole.
function edgeColour(images, north) {
  try {
    const c = document.createElement('canvas');
    c.width = 16 * images.length;
    c.height = 1;
    const g = c.getContext('2d', { willReadFrequently: true });
    images.forEach((img, i) => {
      const h = img.naturalHeight || img.height || 256;
      const w = img.naturalWidth || img.width || 256;
      g.drawImage(img, 0, north ? 1 : h - 2, w, 1, i * 16, 0, 16, 1);
    });
    const px = g.getImageData(0, 0, c.width, 1).data;
    let r = 0, gr = 0, b = 0;
    for (let i = 0; i < px.length; i += 4) {
      r += px[i];
      gr += px[i + 1];
      b += px[i + 2];
    }
    const n = px.length / 4;
    return new THREE.Color(r / n / 255, gr / n / 255, b / n / 255).convertSRGBToLinear();
  } catch (err) {
    return null;
  }
}

function updatePoles(getImage) {
  for (const north of [true, false]) {
    const key = north ? 'north' : 'south';
    if (!poles[key]) poles[key] = polarCap(north);
    const cap = poles[key];
    if (cap.coloured) continue;
    const y = north ? 0 : 3;
    const images = [0, 1, 2, 3].map(x => getImage(2, x, y));
    if (images.some(img => !img)) continue;
    const colour = edgeColour(images, north);
    if (!colour) continue;
    cap.mesh.material.color.copy(colour);
    cap.mesh.visible = true;
    cap.coloured = true;
  }
}

/**
 * Draw the globe or return false for the flat map fallback. Even after all
 * images have loaded, several frames can be needed to draw the last tiles.
 */
export function renderGlobe(ctx, view, getImage) {
  const gl = setupGlobe();
  if (!gl) return false;
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  if (width < 2 || height < 2) return false;
  const tiles = tilesForView(view, width, height);
  updatePoles(getImage);
  const wanted = new Set();
  // Crossing a zoom level asks for dozens of tiles, and they land together.
  // Sending them all to the GPU in one frame froze a pinch on an iPad, so
  // only a few go up per frame. The coarser level under them shows until
  // they do, and the list is coarse first, so the earth fills in evenly.
  let uploads = 0;
  let pendingUploads = false;
  for (const t of tiles) {
    const key = `${t.z}/${t.x}/${t.y}`;
    wanted.add(key);
    const entry = meshes.get(key);
    const image = getImage(t.z, t.x, t.y);
    // No mesh for a tile with nothing to show yet.
    if (!entry && !image) continue;
    const fresh = image && (!entry || entry.image !== image);
    if (fresh && uploads >= UPLOADS_PER_FRAME) {
      pendingUploads = true;
      if (entry) tileMesh(t.z, t.x, t.y, entry.image);
      continue;
    }
    if (fresh) uploads++;
    tileMesh(t.z, t.x, t.y, image || entry?.image || null);
  }
  for (const [key, entry] of meshes) {
    if (wanted.has(key)) continue;
    if (performance.now() - entry.last < 4000) {
      entry.mesh.visible = !!entry.image;
      continue;
    }
    scene.remove(entry.mesh);
    entry.mesh.geometry.dispose();
    if (entry.texture) entry.texture.dispose();
    entry.mesh.material.dispose();
    meshes.delete(key);
  }
  const { cam, up, dist } = cameraBasis(view, height);
  camera.aspect = width / Math.max(1, height);
  camera.position.set(cam.x, cam.y, cam.z);
  camera.up.set(up.x, up.y, up.z);
  camera.lookAt(0, 0, 0);
  // Nothing is depth tested, so the planes only clip. Near has to stay in
  // front of the ground straight below, however low the camera comes.
  camera.near = Math.max(1e-7, (dist - 1) * 0.5);
  camera.far = dist + 1.5;
  camera.updateProjectionMatrix();
  gl.setSize(width, height, false);
  gl.render(scene, camera);
  ctx.drawImage(gl.domElement, 0, 0, width, height);
  return { pendingUploads };
}
