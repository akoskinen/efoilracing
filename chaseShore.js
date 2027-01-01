////////////////////////////////////////////////////////////
// chaseShore.js — coastline, skyline and woods in the chase view.
//
// One Overpass fetch covers the water around the board. Everywhere except
// the bundled Helsinki shore, the land is a short bank up from flat water
// and the buildings are the gray boxes. On the Tuorinniemi shore the
// Helsinki reality mesh replaces that bank and those boxes. The water
// stays the flat photo underneath. Nothing is saved with the track.
////////////////////////////////////////////////////////////

import { boxRound } from './chaseCam.js';
import * as THREE from './lib/three/three.module.min.js';
import { latLngToMeters, metersToLatLng, haversineMeters } from './trackSchema.js';
import { buildShoreModel, osmMapToElements, SHORE_RADIUS_M } from './shoreGeom.js';
import { addHelsinkiMeshes, helsinkiCovers, helsinkiEpoch, noteHelsinkiFocus, resetHelsinkiBundle, retireHelsinkiBundle } from './helsinkiMesh.js';
import { addHelsinkiTileMeshes, helsinkiTileEpoch, helsinkiTilesStatus, noteHelsinkiTiles, resetHelsinkiTiles } from './helsinkiTiles.js';
import { addTown, forgetTown, noteTown, setTownEye, townState } from './chaseTown.js';
import { frameBudget } from './helsinkiGpu.js';
import { surfSpotNear } from './surf.js';
import { coastField, townExpected, venueScape } from './venueScape.js';
import { airUniforms, CITY_AIR_FRAG, CITY_AIR_VERT, fogDensity, HAZE_RGB, SUN_DIR } from './chaseAir.js';

// Milliseconds per frame for turning arrived Helsinki patches into meshes.
const CITY_BUILD_MS = 4;

const SERVERS = [
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://overpass-api.de/api/interpreter'
];
// The map call is the fallback when Overpass is busy. A smaller box keeps
// the download to a few megabytes; the window slides as the board moves.
const OSM_MAP = 'https://api.openstreetmap.org/api/0.6/map';
const OSM_RADIUS_M = 480;
const RELOAD_M = 650;
const RETRY_MS = 20000;

let view = null;
let failed = false;
let job = null;
let ready = null;
let gpu = null;
let gpuSig = '';
let terrainState = null;
let retryAt = 0;
let genCounter = 0;

// The town's roofs and windows are straight edges, which show every step
// without antialiasing. The Helsinki photo mesh is heavier and does not need
// it, so the canvas is made anew when the ride goes from one to the other.
function setup() {
  const smooth = townActive();
  if (view && view.smooth !== smooth) {
    dropGpu();
    const old = view.renderer;
    view = null;
    old.dispose();
    old.forceContextLoss();
  }
  if (view || failed) return view;
  try {
    const canvas = document.createElement('canvas');
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: smooth,
      alpha: true,
      premultipliedAlpha: false
    });
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    // The plain shore materials take the haze through three's own fog;
    // the density follows the camera height each frame (chaseAir.js).
    scene.fog = new THREE.FogExp2(new THREE.Color(...HAZE_RGB), 0);
    // Kept under 1 so the beige blocks stay beige. The old sum clipped
    // every wall to white and turned the skyline into a bright mess.
    scene.add(new THREE.HemisphereLight(0xd5e4ee, 0x8d8478, 1.0));
    const sun = new THREE.DirectionalLight(0xfff4e4, 0.95);
    // Scene y points north, the shared sun's y points south.
    sun.position.set(SUN_DIR[0], -SUN_DIR[1], SUN_DIR[2]);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera();
    camera.matrixAutoUpdate = false;
    camera.matrixWorldAutoUpdate = false;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (!view || view.renderer.domElement !== canvas) return;
      // Usually the GPU running out of memory. Everything is uploaded
      // again into a fresh renderer, so the scene blinks out meanwhile.
      console.warn('Chase shore: WebGL context lost, rebuilding the view');
      // The loaders let go of their own copies once the GPU had them, so
      // the city is fetched again (from the browser cache) into the new view.
      resetHelsinkiBundle();
      resetHelsinkiTiles();
      forgetTown();
      view = null;
      gpu = null;
      gpuSig = '';
    });
    view = { renderer, scene, camera, smooth };
    return view;
  } catch (err) {
    console.warn('Chase shore: WebGL unavailable', err);
    failed = true;
    return null;
  }
}

function setCamera(cam, near, far) {
  const { camera } = view;
  const bw = cam.viewW;
  const bh = cam.viewH;
  const ex = cam.eyeX;
  const ey = -cam.eyeY;
  const ez = cam.eyeZ;
  const r = [cam.r3[0], -cam.r3[1], cam.r3[2]];
  const u = [cam.u3[0], -cam.u3[1], cam.u3[2]];
  const back = [-cam.fx * cam.sp, cam.fy * cam.sp, cam.cp];
  const t = (v) => -(v[0] * ex + v[1] * ey + v[2] * ez);
  camera.matrixWorldInverse.set(
    r[0], r[1], r[2], t(r),
    u[0], u[1], u[2], t(u),
    back[0], back[1], back[2], t(back),
    0, 0, 0, 1
  );
  camera.matrixWorld.copy(camera.matrixWorldInverse).invert();
  camera.matrix.copy(camera.matrixWorld);
  const a = 2 * cam.f / bw;
  const cy = 2 * cam.f / bh;
  camera.projectionMatrix.set(
    a, 0, 0, 0,
    0, cy, 0, 0,
    0, 0, -(far + near) / (far - near), -2 * far * near / (far - near),
    0, 0, -1, 0
  );
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

function geometryFrom(mesh, project, ppm) {
  const n = mesh.pos.length / 3;
  const pos = new Float32Array(n * 3);
  const nrm = new Float32Array(n * 3);
  const col = new Float32Array(mesh.col);
  // Track metres to the scene (east, north), so a turned course is lit from
  // the same side as the rest. The north part used to be mirrored.
  const o = project(0, 0);
  const e = project(1, 0);
  const f = project(0, 1);
  for (let i = 0; i < n; i++) {
    const p = project(mesh.pos[i * 3], mesh.pos[i * 3 + 1]);
    pos[i * 3] = p.x;
    pos[i * 3 + 1] = -p.y;
    pos[i * 3 + 2] = mesh.pos[i * 3 + 2] * ppm;
    const mx = mesh.nrm[i * 3] / ppm;
    const my = mesh.nrm[i * 3 + 1] / ppm;
    const nx = mx * (e.x - o.x) + my * (f.x - o.x);
    const ny = -(mx * (e.y - o.y) + my * (f.y - o.y));
    const nz = mesh.nrm[i * 3 + 2];
    const len = Math.hypot(nx, ny, nz) || 1;
    nrm[i * 3] = nx / len;
    nrm[i * 3 + 1] = ny / len;
    nrm[i * 3 + 2] = nz / len;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

function addMesh(parent, mesh, project, ppm, transparent) {
  if (mesh.pos.length < 9) return null;
  const geo = geometryFrom(mesh, project, ppm);
  const mat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    transparent: !!transparent,
    opacity: transparent ? 0.2 : 1,
    depthWrite: !transparent,
    fog: true
  });
  const obj = new THREE.Mesh(geo, mat);
  obj.frustumCulled = false;
  obj.renderOrder = transparent ? 2 : 1;
  parent.push(obj);
  return obj;
}

function pineGeometry() {
  const pos = [];
  const nrm = [];
  const col = [];
  const trunk = [0.34, 0.24, 0.14];
  const leaf = [0.20, 0.46, 0.26];
  const sides = 7;

  function face(a, b, c, color) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let x = uy * vz - uz * vy;
    let y = uz * vx - ux * vz;
    let z = ux * vy - uy * vx;
    const len = Math.hypot(x, y, z) || 1;
    x /= len;
    y /= len;
    z /= len;
    for (const p of [a, b, c]) {
      pos.push(p[0], p[1], p[2]);
      nrm.push(x, y, z);
      col.push(color[0], color[1], color[2]);
    }
  }

  const trunkR = 0.24;
  const trunkH = 3.3;
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const x0 = Math.cos(a0) * trunkR;
    const y0 = Math.sin(a0) * trunkR;
    const x1 = Math.cos(a1) * trunkR;
    const y1 = Math.sin(a1) * trunkR;
    face([x0, y0, 0], [x1, y1, 0], [x1, y1, trunkH], trunk);
    face([x0, y0, 0], [x1, y1, trunkH], [x0, y0, trunkH], trunk);
  }

  const crownR = 3.3;
  const baseZ = 5.5;
  const tipZ = 22;
  const tip = [0, 0, tipZ];
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const p0 = [Math.cos(a0) * crownR, Math.sin(a0) * crownR, baseZ];
    const p1 = [Math.cos(a1) * crownR, Math.sin(a1) * crownR, baseZ];
    face(p0, p1, tip, leaf);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

function addTrees(parent, trees, project, ppm) {
  if (!trees.length) return;
  const geo = pineGeometry();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, fog: true });
  const mesh = new THREE.InstancedMesh(geo, mat, trees.length);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const t = new THREE.Vector3();
  const color = new THREE.Color();
  for (let i = 0; i < trees.length; i++) {
    const tree = trees[i];
    const p = project(tree.x, tree.y);
    const k = ppm * tree.scale;
    t.set(p.x, -p.y, (tree.z || 0) * ppm);
    s.set(k, k, k);
    m.compose(t, q, s);
    mesh.setMatrixAt(i, m);
    color.setRGB(tree.shade, tree.shade, tree.shade);
    mesh.setColorAt(i, color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  parent.push(mesh);
}

function dropGpu() {
  if (terrainState) {
    terrainState.texture.dispose();
    terrainState = null;
  }
  if (!view || !gpu) {
    gpu = null;
    gpuSig = '';
    return;
  }
  for (const obj of gpu) {
    view.scene.remove(obj);
    releaseObj(obj);
  }
  gpu = null;
  gpuSig = '';
}

function releaseObj(obj) {
  // City patches keep their geometry. The next pass puts the same object
  // back, and a zoom or a new coast field builds a fresh one. A patch its
  // loader has dropped is freed here, now that nothing draws it.
  if (obj.userData.keepTown) return;
  if (obj.userData.keepMap) {
    if (obj.userData.dead && obj.userData.release) obj.userData.release();
    return;
  }
  obj.geometry.dispose();
  if (obj.material.map) obj.material.map.dispose();
  obj.material.dispose();
}

// City passes change a handful of patches at a time. Taking every mesh
// out of the scene and putting it back was thousands of array splices.
function swapCityGpu(made) {
  if (terrainState) {
    terrainState.texture.dispose();
    terrainState = null;
  }
  const next = new Set(made);
  const prev = new Set();
  if (gpu) {
    for (const obj of gpu) {
      if (next.has(obj)) {
        prev.add(obj);
        continue;
      }
      view.scene.remove(obj);
      releaseObj(obj);
    }
  }
  for (const obj of made) {
    if (!prev.has(obj)) view.scene.add(obj);
  }
  gpu = made;
}

function projectSig(project) {
  const a = project(0, 0);
  const b = project(100, 0);
  const c = project(0, 100);
  return [a.x, a.y, b.x, b.y, c.x, c.y].map(v => v.toFixed(2)).join(',');
}

const TERRAIN_VERT = `
attribute float steep;
uniform vec2 u_origin;
uniform vec2 u_span;
varying vec2 vUv;
varying float vSteep;
${CITY_AIR_VERT}
void main() {
  // World pixels are far past mediump range. Normalize here, in highp,
  // so the fragment shader only interpolates a 0..1 coordinate.
  vUv = (uv - u_origin) / u_span;
  vSteep = steep;
  airVertex(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const TERRAIN_FRAG = `
precision highp float;
uniform sampler2D u_map;
varying vec2 vUv;
varying float vSteep;
${CITY_AIR_FRAG}
void main() {
  vec3 tex = texture2D(u_map, vUv).rgb;
  vec3 rock = vec3(0.40, 0.38, 0.34);
  // A sea cliff is a few elevation pixels stretched up the face. A light
  // rock mix keeps that smear from reading as a pale sheet, and the photo
  // still shows on the slope and the top.
  vec3 rgb = mix(tex, rock, clamp(vSteep, 0.0, 1.0) * 0.22);
  gl_FragColor = vec4(cityAir(rgb), 1.0);
}
`;

function addTerrain(parent, field, project, ppm) {
  const b = field && field.bounds;
  if (!field?.elevation || !b) return null;
  const span = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  const step = Math.max(8, span / 300);
  const nx = Math.max(2, Math.round((b.maxX - b.minX) / step));
  const ny = Math.max(2, Math.round((b.maxY - b.minY) / step));
  const stride = nx + 1;
  const count = stride * (ny + 1);
  const pos = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const steepA = new Float32Array(count);
  const heights = new Float32Array(count);
  const sx = (b.maxX - b.minX) / nx;
  const sy = (b.maxY - b.minY) / ny;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = b.minX + i * sx;
      const y = b.minY + j * sy;
      const h = field.sample(x, y);
      const k = j * stride + i;
      heights[k] = h;
      const p = project(x, y);
      pos[k * 3] = p.x;
      pos[k * 3 + 1] = -p.y;
      pos[k * 3 + 2] = h * ppm;
      uv[k * 2] = p.x;
      uv[k * 2 + 1] = p.y;
    }
  }
  const run = Math.max(sx, sy);
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const k = j * stride + i;
      let rise = 0;
      if (i > 0) rise = Math.max(rise, Math.abs(heights[k] - heights[k - 1]));
      if (i < nx) rise = Math.max(rise, Math.abs(heights[k] - heights[k + 1]));
      if (j > 0) rise = Math.max(rise, Math.abs(heights[k] - heights[k - stride]));
      if (j < ny) rise = Math.max(rise, Math.abs(heights[k] - heights[k + stride]));
      const slope = rise / run;
      steepA[k] = Math.max(0, Math.min(1, (slope - 0.55) / 1.15)) * 0.9;
    }
  }
  const idx = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * stride + i;
      const h00 = heights[k];
      const h10 = heights[k + 1];
      const h01 = heights[k + stride];
      const h11 = heights[k + stride + 1];
      if (h00 < 0.2 && h10 < 0.2 && h01 < 0.2 && h11 < 0.2) continue;
      idx.push(k, k + 1, k + stride, k + 1, k + stride + 1, k + stride);
    }
  }
  if (!idx.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('steep', new THREE.BufferAttribute(steepA, 1));
  geo.setIndex(idx);
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 2048;
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      u_map: { value: texture },
      u_origin: { value: new THREE.Vector2(0, 0) },
      u_span: { value: new THREE.Vector2(1, 1) },
      ...airUniforms
    },
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG,
    depthTest: true,
    depthWrite: true,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 0;
  mesh.visible = false;
  parent.push(mesh);
  terrainState = {
    mesh,
    canvas,
    ctx: canvas.getContext('2d'),
    texture,
    stamp: '',
    window: null
  };
  return mesh;
}

function blitWindow(blits) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of blits) {
    const d = b.dest;
    if (!d) continue;
    if (d.x < minX) minX = d.x;
    if (d.y < minY) minY = d.y;
    if (d.x + d.w > maxX) maxX = d.x + d.w;
    if (d.y + d.h > maxY) maxY = d.y + d.h;
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

function blitStamp(blits) {
  let s = blits.length;
  for (let i = 0; i < blits.length; i++) {
    const d = blits[i].dest;
    s = (Math.imul(s, 33) + (d.x | 0) + (d.y | 0) + (d.w | 0)) | 0;
  }
  return String(s);
}

function windowCovers(inner, outer) {
  if (!inner || !outer) return false;
  const mx = (outer.maxX - outer.minX) * 0.08;
  const my = (outer.maxY - outer.minY) * 0.08;
  return inner.minX >= outer.minX + mx && inner.maxX <= outer.maxX - mx
    && inner.minY >= outer.minY + my && inner.maxY <= outer.maxY - my;
}

function updateTerrainPaint(blits) {
  if (!terrainState || !blits?.length) return;
  const win = blitWindow(blits);
  if (!win) return;
  const stamp = blitStamp(blits);
  if (terrainState.stamp === stamp && windowCovers(win, terrainState.window)) return;
  const padX = (win.maxX - win.minX) * 0.22;
  const padY = (win.maxY - win.minY) * 0.22;
  const painted = {
    minX: win.minX - padX,
    minY: win.minY - padY,
    maxX: win.maxX + padX,
    maxY: win.maxY + padY
  };
  const { canvas, ctx, texture, mesh } = terrainState;
  const w = canvas.width;
  const h = canvas.height;
  const sx = w / (painted.maxX - painted.minX);
  const sy = h / (painted.maxY - painted.minY);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0c1a22';
  ctx.fillRect(0, 0, w, h);
  for (const b of blits) {
    if (!b.img || !b.dest) continue;
    const d = b.dest;
    const dx = (d.x - painted.minX) * sx;
    const dy = (d.y - painted.minY) * sy;
    const dw = d.w * sx;
    const dh = d.h * sy;
    const iw = b.img.width || 256;
    const ih = b.img.height || 256;
    const u0 = b.u0 || 0;
    const v0 = b.v0 || 0;
    const u1 = b.u1 == null ? 1 : b.u1;
    const v1 = b.v1 == null ? 1 : b.v1;
    ctx.drawImage(b.img, u0 * iw, v0 * ih, Math.max(1, (u1 - u0) * iw), Math.max(1, (v1 - v0) * ih), dx, dy, dw, dh);
  }
  texture.needsUpdate = true;
  mesh.material.uniforms.u_origin.value.set(painted.minX, painted.minY);
  mesh.material.uniforms.u_span.value.set(painted.maxX - painted.minX, painted.maxY - painted.minY);
  mesh.visible = true;
  terrainState.stamp = stamp;
  terrainState.window = painted;
}

function ensureGpu(frame, model) {
  // Both epochs belong in the signature. The bundle count stays put while
  // the live tiles are still arriving, and `||` would hide that and leave
  // the scene frozen on the beach mesh.
  const bundle = helsinkiEpoch();
  const tiles = helsinkiTileEpoch();
  const city = bundle || tiles;
  // The drawn disc follows the rider. A tenth of a degree is about 100 m,
  // so the scene is not rebuilt on every frame of a ride.
  const follow = city ? `|${metersToLatLng(frame.geo, frame.focus.x, frame.focus.y).lat.toFixed(3)},${metersToLatLng(frame.geo, frame.focus.x, frame.focus.y).lng.toFixed(3)}` : '';
  const sig = `${townState()}|${frame.ppm.toFixed(4)}|${projectSig(frame.project)}|${bundle}|${tiles}${follow}`;
  if (gpu && gpuSig === sig) return;
  if (!setup()) return;
  if (!!city !== lastCity) {
    lastCity = !!city;
    console.info(`Chase shore: Helsinki mesh ${city ? 'on' : 'off'} (bundle ${bundle ? 'on' : 'off'}, tiles ${tiles ? 'on' : 'off'})`);
  }
  if (city) {
    // Only the wide coast field cuts the sea out of the city mesh. The
    // map extract around the board was swapped in while that field was
    // missing; it changes every couple of hundred metres and can call the
    // beach water, which took the whole shore mesh with it until the next
    // one arrived.
    const mask = clip ? clip.field : null;
    if (mask !== lastMask) {
      lastMask = mask;
      console.info(`Chase shore: Helsinki coast field ${mask ? 'in use' : 'not loaded yet'}`);
    }
    // New patches are built within a few milliseconds per frame. When
    // time runs out the rest wait for the next frame, which runs this
    // pass again because the signature is left unset.
    const budget = frameBudget(CITY_BUILD_MS);
    const made = [];
    addHelsinkiMeshes(made, frame.geo, frame.project, frame.ppm, mask, budget);
    addHelsinkiTileMeshes(made, frame.geo, frame.project, frame.ppm, mask, budget);
    swapCityGpu(made);
    gpuSig = budget.more ? '' : sig;
    return;
  }
  dropGpu();
  const made = [];
  if (townActive()) addTown(made, frame.geo, frame.project, frame.ppm);
  else if (model) {
    addTerrain(made, model.field, frame.project, frame.ppm);
    addMesh(made, model.shore, frame.project, frame.ppm, false);
    addMesh(made, model.woods, frame.project, frame.ppm, false);
    addMesh(made, model.blocks, frame.project, frame.ppm, false);
    addMesh(made, model.pads, frame.project, frame.ppm, true);
    addTrees(made, model.trees, frame.project, frame.ppm);
  }
  for (const obj of made) view.scene.add(obj);
  gpu = made;
  gpuSig = sig;
}

function originKey(geo) {
  return `${geo.origin.lat.toFixed(5)},${geo.origin.lng.toFixed(5)},${geo.rotationDeg || 0}`;
}

function bboxAround(lat, lng, radiusM) {
  const dLat = radiusM / 111320;
  const dLng = radiusM / (111320 * Math.cos(lat * Math.PI / 180));
  return [lng - dLng, lat - dLat, lng + dLng, lat + dLat];
}

async function fetchOverpass(geo, center, elevationP) {
  const r = SHORE_RADIUS_M;
  const around = `(around:${r},${center.lat},${center.lng})`;
  const q = `[out:json][timeout:20];(` +
    `way["natural"="coastline"]${around};` +
    `way["place"~"^(island|islet)$"]${around};` +
    `way["natural"="water"]${around};` +
    `way["man_made"~"^(breakwater|groyne|pier)$"]${around};` +
    `way["waterway"="dock"]${around};` +
    `way["landuse"="forest"]${around};` +
    `way["natural"~"^(wood|scrub)$"]${around};` +
    `way["building"]${around};` +
    `);out tags geom;`;
  const attempts = SERVERS.map(async url => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: new URLSearchParams({ data: q }),
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) throw new Error('shore ' + res.status);
    const json = await res.json();
    const focus = latLngToMeters(geo, center.lat, center.lng);
    const elevationAt = elevationP ? await elevationP : null;
    return {
      model: buildShoreModel(json.elements || [], geo, focus, r, elevationAt),
      radius: r,
      source: 'overpass'
    };
  });
  return Promise.any(attempts);
}

async function fetchOsmBox(lat, lng, radiusM, depth, maxDepth = 2) {
  const bbox = bboxAround(lat, lng, radiusM).map(n => n.toFixed(6)).join(',');
  const res = await fetch(`${OSM_MAP}?bbox=${bbox}`, { signal: AbortSignal.timeout(20000) });
  if (res.status === 400 && depth < maxDepth && radiusM > 240) {
    const text = await res.text();
    if (!/too many nodes/i.test(text)) throw new Error('shore ' + text.slice(0, 80));
    const half = radiusM / 2;
    const dLat = half / 111320;
    const dLng = half / (111320 * Math.cos(lat * Math.PI / 180));
    const parts = await Promise.all([
      fetchOsmBox(lat + dLat, lng - dLng, half, depth + 1, maxDepth),
      fetchOsmBox(lat + dLat, lng + dLng, half, depth + 1, maxDepth),
      fetchOsmBox(lat - dLat, lng - dLng, half, depth + 1, maxDepth),
      fetchOsmBox(lat - dLat, lng + dLng, half, depth + 1, maxDepth)
    ]);
    return parts.flat();
  }
  if (!res.ok) throw new Error('shore map ' + res.status);
  return osmMapToElements(await res.text());
}

async function fetchOsm(geo, center, elevationP) {
  const elements = await fetchOsmBox(center.lat, center.lng, OSM_RADIUS_M, 0);
  const seen = new Set();
  const unique = [];
  for (const el of elements) {
    if (el.id && seen.has(el.id)) continue;
    if (el.id) seen.add(el.id);
    unique.push(el);
  }
  const focus = latLngToMeters(geo, center.lat, center.lng);
  const elevationAt = elevationP ? await elevationP : null;
  return {
    model: buildShoreModel(unique, geo, focus, OSM_RADIUS_M + 40, elevationAt),
    radius: OSM_RADIUS_M,
    source: 'osm'
  };
}

let clip = null;
let lastMask = undefined;
let lastCity = false;

// The water maps cut the sea out of the city mesh (venueScape.js).
function ensureClip(frame, ll) {
  if (!helsinkiCovers(ll.lat, ll.lng)) {
    if (clip) {
      clip = null;
      gpuSig = '';
    }
    return;
  }
  const scape = venueScape(frame.geo.origin);
  const key = originKey(frame.geo);
  if (!scape || (clip && clip.key === key && clip.scape === scape)) return;
  clip = { key, scape, field: coastField(scape, frame.geo) };
  gpuSig = '';
}

function syncModel(frame) {
  const ll = metersToLatLng(frame.geo, frame.focus.x, frame.focus.y);
  // The city's streamed tiles are the source. The bundled copy on disk is
  // only for when the city server cannot be reached: drawing both meant
  // two full-detail meshes' worth of memory, which Safari would not keep.
  noteHelsinkiTiles(ll.lat, ll.lng);
  if (helsinkiTilesStatus() === 'failed') noteHelsinkiFocus(ll.lat, ll.lng);
  else retireHelsinkiBundle();
  ensureClip(frame, ll);
  const key = originKey(frame.geo);
  // A baked town (chaseTown.js) replaces the map extract and its gray boxes.
  // The extract is only fetched when the town's files cannot be.
  const found = venueScape(frame.geo.origin);
  // At a surf spot the ground draws the town, waves and all (chaseLand.js).
  const scape = found && surfSpotNear(found.lat, found.lng) ? null : found;
  noteTown(scape && scape.town ? scape : null);
  if (townState() === 'ready') {
    ensureGpu(frame, null);
    return;
  }
  if (ready && ready.key !== key) {
    ready = null;
    dropGpu();
  }
  if (townState() === 'loading' || (!scape && townExpected(frame.geo.origin))) return;
  const keep = ready ? Math.min(RELOAD_M, ready.radius * 0.42) : RELOAD_M;
  if (ready && ready.key === key && haversineMeters(ll, ready.center) < keep) {
    ensureGpu(frame, ready.model);
    return;
  }
  // Either Helsinki source is enough to keep the city drawn. Checking only
  // the bundle left the streamed tiles frozen (or gone) once the board was
  // past the bundled shore and the map extract was still loading.
  if (realityMeshActive()) ensureGpu(frame, ready && ready.model);
  if (job && job.key === key && haversineMeters(ll, job.center) < 220) return;
  if (retryAt && performance.now() < retryAt) return;
  const gen = ++genCounter;
  const center = { lat: ll.lat, lng: ll.lng };
  job = { gen, key, center, pending: 2 };
  const adopt = (loaded) => {
    if (!job || job.gen !== gen) return;
    if (ready && ready.loadGen === gen && ready.radius >= loaded.radius) return;
    ready = { key, center, model: loaded.model, radius: loaded.radius, loadGen: gen };
    gpuSig = '';
    retryAt = 0;
    const c = loaded.model.counts;
    console.info(
      `Chase shore (${loaded.source}): ${c.coasts} coasts, ${c.islands} islands, ${c.buildings} buildings, ${c.forests} woods, ${c.trees} trees${c.elevation ? ', terrain' : ''}`
    );
  };
  const settle = (loaded, err) => {
    if (!job || job.gen !== gen) return;
    if (loaded) adopt(loaded);
    job.pending -= 1;
    if (job.pending > 0) return;
    if (!ready || ready.loadGen !== gen) {
      retryAt = performance.now() + RETRY_MS;
      console.warn('Chase shore unavailable', err);
    }
    job = null;
  };
  // The map extract is the reliable path. Overpass, when it answers,
  // covers a wider circle and replaces the extract.
  fetchOsm(frame.geo, center, null).then(loaded => settle(loaded)).catch(err => settle(null, err));
  fetchOverpass(frame.geo, center, null).then(loaded => settle(loaded)).catch(err => settle(null, err));
}

/** True once a loaded shore is using worldwide elevation, not only the bank. */
export function elevationActive() {
  return !!(ready && ready.model && ready.model.counts && ready.model.counts.elevation);
}

/** True while the Helsinki reality mesh is what the chase view is drawing. */
export function realityMeshActive() {
  return helsinkiEpoch() > 0 || helsinkiTileEpoch() > 0;
}

/** True while a baked town is the land in the chase view. */
export function townActive() {
  return townState() === 'ready';
}

/** Metres the land sits above the water at a track-meter point. 0 until the coast is loaded. */
export function landHeightAt(x, y) {
  const field = ready && ready.model && ready.model.field;
  if (!field || !Number.isFinite(x) || !Number.isFinite(y)) return 0;
  return field.sample(x, y);
}

/** The current land height field, or null. A new object means new land. */
export function landField() {
  return (ready && ready.model && ready.model.field) || null;
}

export function landFieldReady() {
  return !!(ready && ready.model && ready.model.field);
}

/** Start the fetch while the camera is still tilting down. */
export function requestChaseShore(frame) {
  if (!frame?.geo || !(frame.ppm > 0) || !frame.focus) return;
  try { syncModel(frame); } catch (err) { console.warn('Chase shore', err); }
}

// The city's WebGL canvas can sit on screen as its own layer, between the
// ground canvas and the game canvas. Copying it into the game canvas made
// Safari on iPad wait every frame for the GPU to finish the whole city
// (city 15 ms a frame); the browser composites a layer without waiting.
let layerEl = null;

function showLayer(el, above, alpha, clip) {
  if (layerEl !== el) {
    if (layerEl) layerEl.remove();
    layerEl = el;
    el.id = 'shoreCanvas';
    el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;';
  }
  if (el.nextSibling !== above || el.parentNode !== above.parentNode) {
    above.parentNode.insertBefore(el, above);
  }
  const a = String(Math.max(0, Math.min(1, alpha)));
  if (el.style.opacity !== a) el.style.opacity = a;
  // `clip`: corners in pixels of the picture, of the part that shows.
  const w = el.width || 1;
  const h = el.height || 1;
  const path = clip ? `polygon(${clip.map(([x, y]) => `${(100 * x / w).toFixed(3)}% ${(100 * y / h).toFixed(3)}%`).join(', ') || '0 0'})` : '';
  if (el.clipAsked !== path) {
    el.clipAsked = path;
    el.style.clipPath = path;
  }
  if (el.style.display !== 'block') el.style.display = 'block';
}

/** Hide the city layer for a frame that does not draw it. */
export function hideChaseShoreLayer() {
  if (layerEl && layerEl.style.display !== 'none') layerEl.style.display = 'none';
}

/**
 * Draw the loaded shore. Safe to call every frame. With `frame.layer` the
 * city stays in its own canvas, placed just under `ctx.canvas` with opacity
 * `frame.alpha`, and cut to the corners in `frame.clip`; without it, it is copied into `ctx`. Returns true when the
 * city layer is showing.
 */
export function drawChaseShore(ctx, cam, frame) {
  requestChaseShore(frame);
  if ((!ready && !realityMeshActive() && !townActive()) || !gpu || !gpu.length || !cam?.viewW || !cam.viewH) return false;
  const gl = setup();
  if (!gl) return false;
  const { renderer, scene, camera } = gl;
  const ppm = frame.ppm;
  // Wash and haze shared with the ground under the city (chaseAir.js).
  const air = frame.air || { dim: 0.32, thin: 0 };
  airUniforms.u_dim.value = air.dim;
  airUniforms.u_hazeThin.value = air.thin;
  airUniforms.u_ppm.value = ppm;
  scene.fog.density = fogDensity(ppm, air.thin);
  const near = Math.max(0.6 * ppm, 0.5);
  // The wide camera looks several kilometres. The mesh has to stay in
  // frame there, or the city ends in a hard edge while the photo continues.
  const reach = realityMeshActive() ? 8000 : townActive() ? 5000 : 3200;
  const far = Math.max(near * 4, reach * ppm);
  if (renderer.domElement.width !== cam.viewW || renderer.domElement.height !== cam.viewH) {
    renderer.setSize(cam.viewW, cam.viewH, false);
  }
  setTownEye(cam);
  updateTerrainPaint(frame.tiles);
  setCamera(cam, near, far);
  renderer.setViewport(0, 0, cam.viewW, cam.viewH);
  // Half in the water only the part over the waterline shows.
  const box = frame.layer && frame.clip ? boxRound(frame.clip, cam.viewW, cam.viewH) : null;
  renderer.setScissorTest(!!box);
  if (box) renderer.setScissor(box[0], cam.viewH - box[1] - box[3], box[2], box[3]);
  renderer.render(scene, camera);
  if (frame.layer) {
    showLayer(renderer.domElement, ctx.canvas, frame.alpha == null ? 1 : frame.alpha, frame.clip);
    return true;
  }
  ctx.drawImage(renderer.domElement, 0, 0, cam.viewW, cam.viewH);
  return false;
}

/** For the console: `(await import('./chaseShore.js')).chaseShoreDebug()`. */
export function chaseShoreDebug() {
  return {
    coastField: !!clip,
    shore: ready ? ready.model.counts : null
  };
}
