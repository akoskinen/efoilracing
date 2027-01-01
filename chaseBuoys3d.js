////////////////////////////////////////////////////////////
// chaseBuoys3d.js — chase-view turn buoys drawn with three.js.
// Geometry lives in inflatedTetraBuoy.js. Each buoy renders on the GPU to
// an offscreen canvas cropped to the area it covers, which is copied into
// the 2D canvas where the buoys belong in the draw order, so racing lines,
// numbers, the board and the HUD stack exactly as before.
////////////////////////////////////////////////////////////

import * as THREE from './lib/three/three.module.min.js';
import { cameraAt, depthAt, projectClipped, projectHeight } from './chaseCam.js';
import { buildInflatedTetra, makeBuoySolid } from './inflatedTetraBuoy.js';
import { SUN_DIR } from './chaseAir.js';
import { waterTime } from './waterClock.js';
import { plainRipples } from './chaseBoard3d.js';

/** Tip height above the water, in meters. */
export const INFLATABLE_HEIGHT_M = 1.5;

const SEGMENTS = 40;
const VINYL = 0xf6f8ff;
const PANEL_TEX = 1024;
const MAX_SUPERSAMPLED_PX = 2.5e6;
/** All buoy renders of one frame together, before MSAA. */
const MAX_FRAME_PX = 4e6;

// The reflection: strongest at the waterline, gone this far down. Seen from a
// low camera the water mirrors more, from above hardly at all.
const REFLECT_LOW = 0.5;
const REFLECT_HIGH = 0.1;
const REFLECT_FADE_M = 1.7;
// The buoy stands still, so its image sways less and slower than the board's,
// the short ripples least (Antti, 23 December 2026).
const REFLECT_SWAY = [0.6, 0.4, 0.25];
const REFLECT_PACE = 0.7;
const reflect = {
  uAt: { value: new THREE.Vector3() }, // the buoy, world px, and px a metre
  uShow: { value: 0 },
  uRipple: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }
};

// As on the board (chaseBoard3d.js): a point mirrored h below water that
// slopes by g appears 2·h·g along the slope.
function bendReflection(shader) {
  Object.assign(shader.uniforms, reflect);
  shader.vertexShader = 'varying float vDeepM;\nuniform vec3 uAt;\nuniform vec4 uRipple[3];\n'
    + shader.vertexShader.replace('#include <project_vertex>', `
vec4 wp = modelMatrix * vec4(transformed, 1.0);
vec2 m = vec2(wp.x - uAt.x, -wp.y - uAt.y) / uAt.z;
float down = max(0.0, -wp.z);
vDeepM = -wp.z / uAt.z;
// The mirror image of a point is seen in water nearer the eye, so its
// ripples follow its depth too, or the whole buoy would sway as one.
m += vec2(0.37, 0.93) * vDeepM;
vec2 g = vec2(0.0);
for (int i = 0; i < 3; i++) g += normalize(uRipple[i].xy) * uRipple[i].w * sin(dot(uRipple[i].xy, m) + uRipple[i].z);
wp.xy += 2.0 * down * vec2(g.x, -g.y);
vec4 mvPosition = viewMatrix * wp;
gl_Position = projectionMatrix * mvPosition;`);
  shader.fragmentShader = 'varying float vDeepM;\nuniform float uShow;\n'
    + shader.fragmentShader.replace('#include <opaque_fragment>', `
if (vDeepM < 0.0) discard;
diffuseColor.a *= uShow * smoothstep(${REFLECT_FADE_M.toFixed(2)}, 0.0, vDeepM);
#include <opaque_fragment>`);
}

// --- Seen from under the water (underwater.js) ---
// The hull in the water is drawn here, straight through the water. What stands
// over the surface, and the hull mirrored in it, the surface itself shows: it
// looks each buoy up in a picture from the side (buoyViews).
const wet = {
  uEye: { value: new THREE.Vector3() },   // from the buoy's own water, metres
  uFog: { value: new THREE.Vector3() },
  uFogUp: { value: new THREE.Vector3() },
  uWet: { value: 0 }                      // seconds
};
function patchWet(shader) {
  Object.assign(shader.uniforms, wet, { uAt: reflect.uAt });
  shader.vertexShader = 'varying vec3 vAt;\nuniform vec3 uAt;\n' + shader.vertexShader.replace('#include <project_vertex>', `
#include <project_vertex>
vec4 wp_ = modelMatrix * vec4(transformed, 1.0);
vAt = vec3(wp_.x - uAt.x, -wp_.y - uAt.y, wp_.z) / uAt.z;`);
  shader.fragmentShader = `varying vec3 vAt;
uniform vec3 uEye;
uniform vec3 uFog;
uniform vec3 uFogUp;
uniform float uWet;
` + shader.fragmentShader.replace('#include <opaque_fragment>', `
// The water washes up and down its side.
if (vAt.z > 0.018 * sin(dot(vAt.xy, vec2(2.9, 1.7)) - 2.3 * uWet) + 0.012 * sin(dot(vAt.xy, vec2(-3.1, 6.3)) - 3.7 * uWet)) discard;
float top_ = dot(normalize(normal), normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz));
vec2 n_ = vAt.xy * 5.0 + vAt.z * 3.0;
n_ += vec2(sin(n_.y * 0.7 + uWet * 1.3), sin(n_.x * 0.8 - uWet * 1.1)) * 1.3;
float net_ = pow(1.0 - abs(sin(n_.x * 0.6 + uWet) * cos(n_.y * 0.55 - uWet * 0.8)), 5.0);
outgoingLight *= 0.34 + 0.34 * smoothstep(-0.7, 0.6, top_) + 0.55 * net_ * smoothstep(-0.5, 0.4, top_);
#include <opaque_fragment>`).replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
vec3 way_ = vAt - uEye;
float far_ = length(way_);
gl_FragColor.rgb = mix(mix(uFog, uFogUp, clamp(way_.z / max(far_, 0.01) * 0.5 + 0.5, 0.0, 1.0)), gl_FragColor.rgb, exp(-vec3(0.30, 0.10, 0.085) * far_));`);
}

/** Build what the first dive needs, ahead of it. */
export function warmBuoysUnder() {
  if (!setup()) return;
  hullMesh();
  gl.wet.visible = true;
  gl.renderer.compile(gl.scene, gl.camera);
  // Compiled is not built: the GPU does that at the first drawing, here into one pixel.
  const culled = gl.wet.frustumCulled;
  gl.wet.frustumCulled = false;
  gl.renderer.setViewport(0, 0, 1, 1);
  gl.renderer.setScissor(0, 0, 1, 1);
  gl.renderer.setScissorTest(true);
  gl.renderer.render(gl.scene, gl.camera);
  gl.wet.frustumCulled = culled;
  gl.wet.visible = false;
}

/** How many buoys the surface can show, and what its pictures of them hold, metres. */
export const VIEWS = 4;
export const VIEW = { wideM: 3, topM: 1.6, lowM: 0.3 };
const VIEW_PX = [512, 256];
let views = null;
// Half the turn to the eye that is worth a new picture, and the one that can't wait.
const TURN_LEAST = Math.sin(0.0125);
const TURN_MOST = Math.sin(0.06);

/**
 * Pictures from the side of up to VIEWS buoys, as the eye at (0, 0) sees them.
 * `list` is [{ x, y, facing }], metres from the eye. Returns { canvas, version, at },
 * the pictures in rows, a version that changes with them, and for the shader
 * four numbers a buoy: x, y, how far out its front is, and 0. Null without WebGL.
 */
export function buoyViews(list) {
  if (!setup()) return null;
  const s = buildShape();
  if (!views) {
    const canvas = document.createElement('canvas');
    canvas.width = VIEW_PX[0];
    canvas.height = VIEW_PX[1] * VIEWS;
    const camera = new THREE.OrthographicCamera(-VIEW.wideM / 2, VIEW.wideM / 2, VIEW.topM, -VIEW.lowM, 0.1, 10);
    camera.up.set(0, 0, 1);
    // The outline at the waterline, for how far out the front is.
    const p = s.geometry.attributes.position.array;
    const rim = [];
    for (let i = 0; i < p.length; i += 9) {
      if (Math.abs(p[i + 1] * s.scale - s.draft) < 0.12) rim.push([p[i] * s.scale, p[i + 2] * s.scale]);
    }
    views = { canvas, ctx: canvas.getContext('2d'), camera, rim, turns: [], fronts: [], version: 0, at: new Float32Array(VIEWS * 4) };
  }
  views.at.fill(0);
  // Going by a buoy turns it to the eye all the time. Painting it anew and sending all
  // the pictures off every frame slowed the ride under water, so a small turn waits
  // for its turn: one a frame, the one furthest behind.
  const turned = (v, was) => Math.abs(Math.sin((v - was) / 2));
  let due = -1;
  let most = TURN_LEAST;
  list.slice(0, VIEWS).forEach((b, i) => {
    const was = views.turns[i];
    if (!was) return;
    const off = Math.max(turned(Math.atan2(-b.y, -b.x), was[0]), turned(b.facing || 0, was[1]));
    if (off > most) { most = off; due = i; }
  });
  list.slice(0, VIEWS).forEach((b, i) => {
    const toEye = Math.atan2(-b.y, -b.x);
    // The panels are the same but for how they are turned to the eye and the sun.
    const turn = [toEye, b.facing || 0];
    const was = views.turns[i];
    if (!was || i === due || was.some((v, k) => turned(v, turn[k]) > TURN_MOST) || !mapReady !== views.blank) {
      views.turns[i] = turn;
      views.fronts[i] = drawView(i, toEye, b.facing || 0);
    }
    views.at.set([b.x, b.y, views.fronts[i], 0], i * 4);
  });
  views.blank = !mapReady;
  return views;
}

function drawView(i, toEye, facing) {
  const s = buildShape();
  const { renderer, scene } = gl;
  const [w, h] = VIEW_PX;
  const nx = Math.cos(toEye);
  const ny = Math.sin(toEye);
  if (gl.bufW < w || gl.bufH < h) {
    gl.bufW = Math.max(gl.bufW, w);
    gl.bufH = Math.max(gl.bufH, h);
    renderer.setSize(gl.bufW, gl.bufH, false);
  }
  const mesh = hullMesh();
  placeMesh(mesh, { x: 0, y: 0, facing }, 1);
  gl.water[0].constant = 9;
  gl.mirror.visible = false;
  // Scene y points north, the world's south.
  views.camera.position.set(nx * 5, -ny * 5, 0);
  views.camera.lookAt(0, 0, 0);
  views.camera.updateMatrixWorld();
  renderer.setViewport(0, gl.bufH - h, w, h);
  renderer.setScissor(0, gl.bufH - h, w, h);
  renderer.setScissorTest(true);
  renderer.render(scene, views.camera);
  gl.water[0].constant = 0;
  gl.mirror.visible = true;
  views.ctx.clearRect(0, i * h, w, h);
  views.ctx.drawImage(gl.canvas, 0, 0, w, h, 0, i * h, w, h);
  views.version++;
  const yaw = facing - s.faceAz;
  const c = Math.cos(yaw);
  const sn = Math.sin(yaw);
  return views.rim.reduce((far, [x, z]) => Math.max(far, (c * x - sn * z) * nx + (sn * x + c * z) * ny), 0.3);
}

let gl = null;
let mapReady = false;
let failed = false;
let shape = null;

function buildShape() {
  if (shape) return shape;
  const geom = buildInflatedTetra({ segments: SEGMENTS });
  const visible = geom.height - geom.suggestedDraft;
  const scale = INFLATABLE_HEIGHT_M / visible;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(geom.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(geom.normals, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(geom.uvs, 2));
  g.setIndex(new THREE.BufferAttribute(geom.indices, 1));
  for (const gr of geom.groups) g.addGroup(gr.start, gr.count, gr.kind === 'side' ? 0 : 1);
  g.computeBoundingSphere();

  const n = SEGMENTS;
  const vertsPer = ((n + 1) * (n + 2)) / 2;
  let nx = 0;
  let nz = 0;
  for (let k = 0; k < vertsPer; k++) {
    nx += geom.normals[k * 3];
    nz += geom.normals[k * 3 + 2];
  }
  shape = {
    geometry: g,
    scale,
    draft: geom.suggestedDraft * scale,
    height: geom.height * scale,
    // Half-width of a box that holds the puffed hull, in meters.
    reach: geom.edge * scale * 0.72,
    faceAz: Math.atan2(nz, nx),
    edge: geom.edge * scale,
    logo: logoRect(geom),
    solid: null
  };
  shape.solid = makeBuoySolid(geom, scale, shape.faceAz);
  return shape;
}

/** True when a point in metres, at `heightM` above the water, is inside the
 *  inflatable drawn for turn buoys. `facing` matches courseFacing. */
export function chaseBuoyOccupies(dxM, dyM, heightM, facing) {
  return buildShape().solid.occupies(dxM, dyM, heightM, facing);
}

function logoRect(geom) {
  const slantOverEdge = geom.slant / geom.edge;
  const logoCenterV = 0.34;
  const aspect = 396 / 166;
  // The clamp keeps the plate inside the panel's triangle if the aspect changes.
  const k = 1 / (2 * aspect * slantOverEdge);
  const margin = 0.05;
  const logoWidth = Math.min(0.40, (1 - logoCenterV - margin * 2) / (1 + k));
  const vHalf = logoWidth * k;
  return {
    u0: 0.5 - logoWidth / 2,
    u1: 0.5 + logoWidth / 2,
    v0: logoCenterV - vHalf,
    v1: logoCenterV + vHalf
  };
}

// One texture covers a side panel's whole UV square: white vinyl with the
// SFT plate printed where the old flat card sat.
function panelTexture(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = PANEL_TEX;
  canvas.height = PANEL_TEX;
  const c2 = canvas.getContext('2d');
  c2.fillStyle = '#fff';
  c2.fillRect(0, 0, PANEL_TEX, PANEL_TEX);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    const box = buildShape().logo;
    // Texture v runs up the panel and the image's top row is the high-v edge.
    c2.imageSmoothingEnabled = true;
    c2.imageSmoothingQuality = 'high';
    c2.drawImage(
      img,
      box.u0 * PANEL_TEX,
      (1 - box.v1) * PANEL_TEX,
      (box.u1 - box.u0) * PANEL_TEX,
      (box.v1 - box.v0) * PANEL_TEX
    );
    tex.needsUpdate = true;
    mapReady = true;
  };
  img.src = new URL('./assets/buoy/sft.png', import.meta.url).href;
  return tex;
}

function setup() {
  if (gl || failed) return gl;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      premultipliedAlpha: true
    });
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0);
    renderer.localClippingEnabled = true;

    const scene = new THREE.Scene();
    // Physically based light levels: about π is full white on a lit face. The
    // ground colour stands in for light bounced off the water.
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c4cc, 2.7));
    // Fixed sun. A light that followed the camera made each facet flash as
    // the rider turned around the buoy.
    const sun = new THREE.DirectionalLight(0xfff8ee, 1.5);
    // The same sun as the sky and the water. Scene y points north, its y south.
    sun.position.set(SUN_DIR[0], -SUN_DIR[1], SUN_DIR[2]);
    scene.add(sun);

    const camera = new THREE.PerspectiveCamera();
    camera.matrixAutoUpdate = false;
    camera.matrixWorldAutoUpdate = false;

    const water = [new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)];
    const map = panelTexture(renderer);
    const makeMaterials = () => [
      new THREE.MeshStandardMaterial({ color: VINYL, map, roughness: 0.5, metalness: 0, clippingPlanes: water }),
      new THREE.MeshStandardMaterial({ color: VINYL, roughness: 0.5, metalness: 0, clippingPlanes: water })
    ];
    const makeMirror = () => [map, null].map(m => {
      // Darker and bluer than the vinyl, as the water takes some of it.
      const mat = new THREE.MeshStandardMaterial({ color: 0xc3d3de, map: m, roughness: 0.8, metalness: 0, transparent: true });
      mat.onBeforeCompile = bendReflection;
      mat.customProgramCacheKey = () => `buoy-reflect-${m ? 1 : 0}`;
      return mat;
    });

    const makeWet = () => [map, null].map(m => {
      const mat = new THREE.MeshStandardMaterial({ color: VINYL, map: m, roughness: 0.6, metalness: 0 });
      mat.onBeforeCompile = patchWet;
      mat.customProgramCacheKey = () => `buoy-wet-${m ? 1 : 0}`;
      return mat;
    });

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      gl = null;
    });

    gl = { canvas, renderer, scene, camera, water, makeMaterials, makeMirror, makeWet, mesh: null, mirror: null, wet: null, bufW: 0, bufH: 0 };
    return gl;
  }
  catch (err) {
    console.warn('Chase buoys: WebGL unavailable', err);
    failed = true;
    return null;
  }
}

/** False when WebGL is missing, so the caller can draw flat marks instead. */
export function chaseBuoysAvailable() {
  return !!setup();
}

function hullMesh() {
  if (!gl.mesh) {
    gl.mesh = new THREE.Mesh(buildShape().geometry, gl.makeMaterials());
    gl.mesh.matrixAutoUpdate = false;
    gl.scene.add(gl.mesh);
    gl.mirror = new THREE.Mesh(buildShape().geometry, gl.makeMirror());
    gl.mirror.matrixAutoUpdate = false;
    gl.mirror.frustumCulled = false;
    gl.scene.add(gl.mirror);
    gl.wet = new THREE.Mesh(buildShape().geometry, gl.makeWet());
    gl.wet.matrixAutoUpdate = false;
    gl.wet.visible = false;
    gl.scene.add(gl.wet);
  }
  return gl.mesh;
}

// The scene uses world pixels with y flipped (x right, y north, z up), which
// is right-handed, so the hull's outward winding and normals stay correct.
/** `b.z` lifts it, in world px. */
function placeMesh(mesh, b, ppm, up = 1) {
  const s = buildShape();
  const yaw = (b.facing || 0) - s.faceAz;
  const c = Math.cos(yaw);
  const sn = Math.sin(yaw);
  const k = s.scale * ppm;
  mesh.matrix.set(
    c * k, 0, -sn * k, b.x,
    -sn * k, 0, -c * k, -b.y,
    0, up * k, 0, -up * s.draft * ppm + (b.z || 0),
    0, 0, 0, 1
  );
  mesh.matrixWorldNeedsUpdate = true;
}

/** How far from its middle a buoy reaches, in metres. */
export const buoyReachM = () => buildShape().reach;

/**
 * A hull that can't be seen but still hides what is behind it, for a picture that is
 * laid over the buoys afterwards (the boards). `placeBuoyMask` puts it where `b` is.
 */
export function makeBuoyMask() {
  const mask = new THREE.Mesh(buildShape().geometry, new THREE.MeshBasicMaterial({ colorWrite: false }));
  mask.matrixAutoUpdate = false;
  mask.frustumCulled = false;
  mask.renderOrder = -10;
  mask.visible = false;
  return mask;
}

export const placeBuoyMask = placeMesh;

/** The outline of a buoy on the screen, or [] when it is not all in front of the eye. */
export function buoyOutline(cam, b, ppm) {
  const s = buildShape();
  const at = s.geometry.attributes.position;
  const yaw = (b.facing || 0) - s.faceAz;
  const c = Math.cos(yaw) * s.scale * ppm;
  const n = Math.sin(yaw) * s.scale * ppm;
  const here = cameraAt(cam, b.x, b.y);
  const pts = [];
  for (let i = 0; i < at.count; i += 5) {
    const X = at.getX(i);
    const Z = at.getZ(i);
    const z = (at.getY(i) * s.scale - s.draft) * ppm;
    if (z < 0) continue;
    const p = projectHeight(here, b.x + c * X - n * Z, b.y + n * X + c * Z, z);
    if (!p) return [];
    pts.push(p);
  }
  return outline(pts);
}

/** The corners of the smallest shape without dents round some points, in order. */
export function outline(pts) {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return [];
  const side = list => {
    const out = [];
    for (const q of list) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2);
        if ((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x) > 0) break;
        out.pop();
      }
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return [...side(p), ...side(p.reverse())];
}

function setCamera(cam, x0, y0, bw, bh, near, far) {
  const { camera } = gl;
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
  // Same pinhole as chaseCam.js, cropped to the box the buoys cover.
  const a = 2 * cam.f / bw;
  const bx = 2 * (cam.cx - x0) / bw - 1;
  const cy = 2 * cam.f / bh;
  const by = 1 - 2 * (cam.cy - y0) / bh;
  camera.projectionMatrix.set(
    a, 0, -bx, 0,
    0, cy, -by, 0,
    0, 0, -(far + near) / (far - near), -2 * far * near / (far - near),
    0, 0, -1, 0
  );
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

function screenBox(cam, list, ppm, under) {
  const s = buildShape();
  const rad = s.reach * ppm;
  const top = (under ? 0.05 : s.height - s.draft) * ppm;
  const low = under ? -0.3 * ppm : -top;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let minD = Infinity;
  let maxD = -Infinity;
  let behind = false;
  for (const b of list) {
    for (const dx of [-rad, rad]) {
      for (const dy of [-rad, rad]) {
        for (const z of [low, top]) {
          const x = b.x + dx;
          const y = b.y + dy;
          const d = depthAt(cam, x, y, z);
          minD = Math.min(minD, d);
          maxD = Math.max(maxD, d);
          const p = d < 1 ? null : projectHeight(cam, x, y, z);
          if (!p) {
            behind = true;
            continue;
          }
          minX = Math.min(minX, p.x);
          maxX = Math.max(maxX, p.x);
          minY = Math.min(minY, p.y);
          maxY = Math.max(maxY, p.y);
        }
      }
    }
  }
  if (!(maxD > 1)) return null;
  // A box corner behind the eye has no screen point, so the hull may reach
  // any edge of the view.
  if (behind) {
    minX = 0;
    minY = 0;
    maxX = cam.viewW;
    maxY = cam.viewH;
  }
  const x0 = Math.max(0, Math.floor(minX) - 2);
  const y0 = Math.max(0, Math.floor(minY) - 2);
  const x1 = Math.min(cam.viewW, Math.ceil(maxX) + 2);
  const y1 = Math.min(cam.viewH, Math.ceil(maxY) + 2);
  if (x1 - x0 < 1 || y1 - y0 < 1) return null;
  return { x0, y0, bw: x1 - x0, bh: y1 - y0, minD, maxD };
}

function drawShadow(ctx, cam, b, ppm) {
  const rad = 0.34 * buildShape().edge * ppm;
  const pts = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    pts.push({ x: b.x + Math.cos(a) * rad, y: b.y + Math.sin(a) * rad, z: 0 });
  }
  const poly = projectClipped(cam, pts);
  if (!poly) return;
  ctx.beginPath();
  ctx.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fill();
}

// Supersampling factor for a buoy box: as many samples per pixel as the
// budget allows on top of MSAA, so one a few pixels tall does not snap its
// outline and plate from pixel to pixel as the camera drifts.
function supersample(box, budget) {
  for (const k of [8, 6, 4, 3, 2]) {
    if (box.bw * box.bh * k * k <= budget) return k;
  }
  return 1;
}

// Shelf-pack the renders into one buffer `width` wide. Returns the height.
function packShelves(jobs, width) {
  let x = 0;
  let y = 0;
  let row = 0;
  for (const j of jobs) {
    if (x > 0 && x + j.vw > width) {
      x = 0;
      y += row;
      row = 0;
    }
    j.sx = x;
    j.sy = y;
    x += j.vw;
    row = Math.max(row, j.vh);
  }
  return y + row;
}

function renderJob(cam, job, ppm, under) {
  const { renderer } = gl;
  const { box, b, vw, vh } = job;
  // The tightest near plane that still holds the hull keeps the depth
  // buffer's precision on the buoy, not on empty space in front of the eye.
  const near = box.minD > 2 ? box.minD * 0.9 : Math.max(0.5, 0.05 * ppm);
  const far = Math.max(near * 4, box.maxD * 1.1 + 4);
  setCamera(cam, box.x0, box.y0, box.bw, box.bh, near, far);
  placeMesh(hullMesh(), b, ppm);
  placeMesh(gl.mirror, b, ppm, -1);
  reflect.uAt.value.set(b.x, b.y, ppm);
  if (under) {
    placeMesh(gl.wet, b, ppm);
    wet.uEye.value.set((cam.eyeX - b.x) / ppm, (cam.eyeY - b.y) / ppm, cam.eyeZ / ppm);
    wet.uFog.value.set(...under.fog[0]);
    wet.uFogUp.value.set(...under.fog[1]);
    wet.uWet.value = waterTime() % 1000;
  }
  gl.wet.visible = !!under;
  gl.mesh.visible = gl.mirror.visible = !under;
  plainRipples(reflect.uRipple.value, b.x, b.y, ppm, waterTime() * REFLECT_PACE);
  reflect.uRipple.value.forEach((v, i) => { v.w *= REFLECT_SWAY[i]; });
  const slant = cam.eyeZ / Math.max(1, Math.hypot(b.x - cam.eyeX, b.y - cam.eyeY, cam.eyeZ));
  reflect.uShow.value = REFLECT_HIGH + (REFLECT_LOW - REFLECT_HIGH) * (1 - Math.min(1, slant)) ** 3;
  const glY = gl.bufH - job.sy - vh;
  renderer.setViewport(job.sx, glY, vw, vh);
  renderer.setScissor(job.sx, glY, vw, vh);
  renderer.setScissorTest(true);
  renderer.render(gl.scene, gl.camera);
  gl.wet.visible = false;
  gl.mesh.visible = gl.mirror.visible = true;
}

/**
 * How large the buoys' picture is for a view: room for one that fills it and some more.
 * It never changes as buoys come and go. It used to grow on the way to a buoy, up to
 * 4096 by 4096 when one filled an iPad's screen, and each new size stood the ride still for 0.2 s
 * or more (1 January 2027).
 */
export function pictureRoom(viewW, viewH, maxSide = 4096) {
  const step = (v, by) => Math.min(maxSide, Math.ceil(v / by) * by);
  return [Math.max(768, step(viewW * 1.05, 256)), Math.max(768, step(viewH * 1.4, 256))];
}

/**
 * Draw every chase-view turn buoy into `ctx` (screen space, identity
 * transform), far to near. Items are `{ x, y, facing, alpha }` in world
 * pixels; `facing` aims one panel at the course. Returns false when WebGL
 * is unavailable. With `under` ({ fog, plane }) only the hull in the water is
 * drawn, for an eye under it: `plane` is metres of water over the eye.
 */
export function drawChaseBuoys(ctx, cam, list, ppm, under = null) {
  if (!setup()) return false;
  const { renderer } = gl;
  const maxSide = Math.min(4096, renderer.capabilities.maxTextureSize || 4096);
  const jobs = list
    .filter(b => !(b.alpha <= 0.001))
    .map(b => ({ b, d: depthAt(cam, b.x, b.y, 0) }))
    .sort((p, q) => q.d - p.d)
    .map(({ b }) => ({ b, cam: under ? { ...cam, eyeZ: -under.plane * ppm, sea: null } : cameraAt(cam, b.x, b.y) }))
    .map(({ b, cam: c }) => ({ b, cam: c, box: screenBox(c, [b], ppm, under) }))
    .filter(j => j.box);
  if (!jobs.length) return true;

  // Every buoy of the frame renders into its own corner of one buffer, then
  // all are copied out. Reading the WebGL canvas resolves the whole buffer,
  // so a copy per render cost a full-buffer resolve for each buoy.
  const [roomW, roomH] = pictureRoom(cam.viewW, cam.viewH, maxSide);
  let budget = MAX_SUPERSAMPLED_PX;
  for (let tries = 0; tries < 11; tries++) {
    // When even one sample a pixel is too much, all of them get a little less.
    const least = tries < 8 ? 1 : 0.7 ** (tries - 7);
    for (const j of jobs) {
      let ss = tries < 8 ? supersample(j.box, budget) : least;
      if (j.box.bw * ss > roomW || j.box.bh * ss > roomH) ss = Math.min(1, roomW / j.box.bw, roomH / j.box.bh);
      j.vw = Math.min(roomW, Math.ceil(j.box.bw * ss));
      j.vh = Math.min(roomH, Math.ceil(j.box.bh * ss));
    }
    const area = jobs.reduce((a, j) => a + j.vw * j.vh, 0);
    if (packShelves(jobs, roomW) <= roomH && area <= MAX_FRAME_PX) break;
    budget /= 2;
  }
  if (gl.bufW !== roomW || gl.bufH !== roomH) {
    gl.bufW = roomW;
    gl.bufH = roomH;
    renderer.setSize(roomW, roomH, false);
  }

  for (const j of jobs) renderJob(j.cam, j, ppm, under);

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const baseAlpha = ctx.globalAlpha;
  for (const j of jobs) {
    if (j.sy + j.vh > gl.bufH || j.sx + j.vw > gl.bufW) continue;
    ctx.globalAlpha = baseAlpha * (j.b.alpha != null ? j.b.alpha : 1);
    if (!under) drawShadow(ctx, j.cam, j.b, ppm);
    ctx.drawImage(gl.canvas, j.sx, j.sy, j.vw, j.vh, j.box.x0, j.box.y0, j.box.bw, j.box.bh);
  }
  ctx.restore();
  return true;
}
