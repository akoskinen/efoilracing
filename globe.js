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

/** Camera distance from the earth's centre, in earth radii. */
export function cameraDistance(zoom, lat, viewH) {
  const mpp = Math.cos(lat * Math.PI / 180) * (2 * Math.PI * EARTH_M) / (TILE * 2 ** zoom);
  const ground = Math.max(1, viewH) * mpp;
  const half = (GLOBE_FOV * Math.PI / 180) / 2;
  const dist = 1 + (ground / 2) / Math.tan(half) / EARTH_M;
  return Math.min(4.2, Math.max(1.02, dist));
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
  if (!(vz > 0.02)) return { x: 0, y: 0, front: false };
  const f = (height / 2) / Math.tan((GLOBE_FOV * Math.PI / 180) / 2);
  return { x: width / 2 + f * vx / vz, y: height / 2 - f * vy / vz, front };
}

/** Drag the earth with the pointer. dx/dy are screen pixels, y grows downward. */
export function dragView(view, dx, dy, viewH) {
  const dist = cameraDistance(view.zoom, view.lat, viewH);
  const half = (GLOBE_FOV * Math.PI / 180) / 2;
  const mpp = (2 * (dist - 1) * EARTH_M * Math.tan(half)) / Math.max(1, viewH);
  const lat = Math.max(-85, Math.min(85, view.lat + (-dy * mpp) / M_PER_DEG));
  const cos = Math.max(0.08, Math.cos(view.lat * Math.PI / 180));
  let lng = view.lng + (-dx * mpp) / (M_PER_DEG * cos);
  lng = ((lng + 180) % 360 + 360) % 360 - 180;
  return { lat, lng, zoom: view.zoom };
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

/** Imagery tiles the globe needs for this view: a coarse shell, plus the window in front. */
export function tilesForView(view, width, height) {
  const out = [];
  const seen = new Set();
  const shell = 2;
  const nShell = 1 << shell;
  for (let y = 0; y < nShell; y++) {
    for (let x = 0; x < nShell; x++) pushTile(out, seen, shell, x, y);
  }
  // Finest zoom whose window still fits the tile budget. A wide view
  // steps down so a continent is sharper than the z=2 shell alone.
  let z = Math.max(shell, Math.min(17, Math.round(view.zoom)));
  const dist = cameraDistance(view.zoom, view.lat, height);
  const pad = dist > 1.35 ? 2.4 : 1.2;
  while (z > shell) {
    const center = latLngToWorldPx(view.lat, view.lng, z);
    const scale = 2 ** (z - view.zoom);
    const halfW = (width / 2) * scale * pad;
    const halfH = (height / 2) * scale * pad;
    const tx0 = Math.floor((center.x - halfW) / TILE) - 1;
    const tx1 = Math.floor((center.x + halfW) / TILE) + 1;
    const n = 1 << z;
    const ty0 = Math.max(0, Math.floor((center.y - halfH) / TILE) - 1);
    const ty1 = Math.min(n - 1, Math.floor((center.y + halfH) / TILE) + 1);
    if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) <= 96) {
      for (let y = ty0; y <= ty1; y++) {
        for (let x = tx0; x <= tx1; x++) pushTile(out, seen, z, x, y);
      }
      break;
    }
    z -= 1;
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

function tileGeometry(z, x, y) {
  // A coarse tile's flat facets dip inside the unit sphere. Twelve segments
  // on a z=2 tile keep that dip above the 0.97 ocean sphere.
  const segs = 12;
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
      indices.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
  const geo = new THREE.BufferGeometry();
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
    camera = new THREE.PerspectiveCamera(GLOBE_FOV, 1, 0.01, 40);
    base = new THREE.Mesh(
      new THREE.SphereGeometry(0.97, 48, 32),
      new THREE.MeshBasicMaterial({ color: 0x0c3344 })
    );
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
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    entry = { mesh: new THREE.Mesh(tileGeometry(z, x, y), mat), texture: null, image: null };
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

/**
 * Draw the globe into the 2D canvas. `getImage(z, x, y)` returns a loaded
 * tile image or null. Returns false when WebGL cannot start, so the caller
 * can keep the flat map.
 */
export function renderGlobe(ctx, view, getImage) {
  const gl = setupGlobe();
  if (!gl) return false;
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  if (width < 2 || height < 2) return false;
  const tiles = tilesForView(view, width, height);
  const wanted = new Set();
  for (const t of tiles) {
    const key = `${t.z}/${t.x}/${t.y}`;
    wanted.add(key);
    tileMesh(t.z, t.x, t.y, getImage(t.z, t.x, t.y));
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
  camera.near = Math.max(0.01, dist - 1.5);
  camera.far = dist + 1.5;
  camera.updateProjectionMatrix();
  gl.setSize(width, height, false);
  gl.render(scene, camera);
  ctx.drawImage(gl.domElement, 0, 0, width, height);
  return true;
}
