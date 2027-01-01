////////////////////////////////////////////////////////////
// chaseBoard3d.js — the Lift5 Laird 5'2 efoil, drawn in chase view.
//
// assets/board/efoil.glb is made by tools/fixFoil.mjs. Its origin is the wing under
// the mast, +Z is the nose, +Y is up and +X is starboard. One model unit is
// half a metre: MODEL_M scales it to a real 1.575 × 0.59 m board, 85 cm
// from its underside to the wing, and a 45 cm front wing.
// The part below the water is clipped. A second copy, mirrored
// through the water and clipped the other way, is the faint reflection:
// only the part that was above the surface survives, so the wing and motor
// stay under. It is drawn as a solid, so it shows the side a camera under
// the water would see: the hull flying level, the deck once leaned toward a
// low camera. It bends with the simulated waves under the board.
//
// Over the water (`pose.clear`, and how clear it is in `pose.sight`) a third copy is what lies under the
// surface: mast, motor and wing, drawn where refraction makes them appear.
// The water is a plane through the point under the board, tilted with the
// wave (`pose.tilt`), and all three copies are cut at it.
//
// With the eye under water (`pose.under`) three others take over: what is in the
// water as it is, its mirror image in the surface from below, and what stands
// in the air, bent through the surface into Snell's window.
//
// The propeller is parts of its own (tools/fixFoil.mjs, propeller.js). Every copy
// of the board shares the parts' matrices, so setProp turns them all at once.
////////////////////////////////////////////////////////////

import * as THREE from './lib/three/three.module.min.js';
import { cameraAt, depthAt, projectHeight } from './chaseCam.js';
import { buoyReachM, makeBuoyMask, placeBuoyMask } from './chaseBuoys3d.js';
import { ghostSpray, spray, sprayFade, SPRAY_MAX } from './chaseSpray.js';
import { SUN_DIR } from './chaseAir.js';
import { waterTime } from './waterClock.js';
import { WAVE_SLOPE_GAIN } from './chaseWaves.js';
import { BUBBLES_MAX, VEILS, VEIL_N } from './bubbles.js';
import { LUMP_GLSL, LUMP_N, lumpData } from './lumps.js';
import { STANDARD_SETUP } from './foilSetup.js';
import { backWingShape, FIXED_BLADES, fixedChord, fixedPropShape, fixedSet, frontWingShape } from './foilShapes.js';
import { BLUR_FROM_RAD, bladeChord, bladeCover, bladeSet, FOLD_RAD, PROP } from './propeller.js';

const MODEL_URL = new URL('./assets/board/efoil.glb', import.meta.url);
const SKIN_URL = new URL('./assets/board/', import.meta.url);
// Metres per model unit. The board is drawn at real size in every view.
const MODEL_M = 0.5;
// Streaks show how far a droplet moves against the board in this long, so
// the camera riding along sees them smear back from the mast.
const STREAK_S = 0.028;
// The mast's plume is thousands of fine drops. Long streaks turn it to hair.
const MAST_STREAK_S = 0.005;

let gl = null;
let failed = false;
let craft = null;
let loading = null;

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
    const sky = new THREE.HemisphereLight(0xffffff, 0xb8c4cc, 2.7);
    scene.add(sky);
    const sun = new THREE.DirectionalLight(0xfff8ee, 1.6);
    // The same sun as the sky and the water. Scene y points north, its y south.
    sun.position.set(SUN_DIR[0], -SUN_DIR[1], SUN_DIR[2]);
    scene.add(sun);

    const camera = new THREE.PerspectiveCamera();
    camera.matrixAutoUpdate = false;
    camera.matrixWorldAutoUpdate = false;

    const water = [new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)];
    // The reflection lives below the plane. Discard anything the mirror
    // would lift into the air.
    const below = [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)];
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      gl = null;
    });
    gl = { canvas, renderer, scene, camera, sun, sky, water, below, bufW: 0, bufH: 0 };
    return gl;
  } catch (err) {
    console.warn('Chase board: WebGL unavailable', err);
    failed = true;
    return null;
  }
}

function accessorArray(json, bin, index) {
  const a = json.accessors[index];
  const view = json.bufferViews[a.bufferView];
  const start = (view.byteOffset || 0) + (a.byteOffset || 0);
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const width = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[a.componentType];
  const stride = view.byteStride || comps * width;
  const count = a.count;
  const aligned = (bin.byteOffset + start) % width === 0;
  if (aligned && a.componentType === 5126 && stride === comps * 4) {
    return new Float32Array(bin.buffer, bin.byteOffset + start, count * comps);
  }
  if (aligned && a.componentType === 5123 && comps === 1 && stride === 2) {
    return new Uint16Array(bin.buffer, bin.byteOffset + start, count);
  }
  if (aligned && a.componentType === 5125 && comps === 1 && stride === 4) {
    return new Uint32Array(bin.buffer, bin.byteOffset + start, count);
  }
  if (aligned && a.componentType === 5121 && comps === 1 && stride === 1) {
    return new Uint8Array(bin.buffer, bin.byteOffset + start, count);
  }
  const out = a.componentType === 5126
    ? new Float32Array(count * comps)
    : a.componentType === 5125
      ? new Uint32Array(count * comps)
      : a.componentType === 5123
        ? new Uint16Array(count * comps)
        : new Uint8Array(count * comps);
  const dv = new DataView(bin.buffer, bin.byteOffset + start, view.byteLength - (a.byteOffset || 0));
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < comps; k++) {
      const o = i * stride + k * width;
      if (a.componentType === 5126) out[i * comps + k] = dv.getFloat32(o, true);
      else if (a.componentType === 5125) out[i * comps + k] = dv.getUint32(o, true);
      else if (a.componentType === 5123) out[i * comps + k] = dv.getUint16(o, true);
      else out[i * comps + k] = dv.getUint8(o);
    }
  }
  return out;
}

function materialFor(json, bin, textures, index, water) {
  const src = json.materials[index] || {};
  const pbr = src.pbrMetallicRoughness || {};
  const color = pbr.baseColorFactor || [1, 1, 1, 1];
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color[0], color[1], color[2]),
    metalness: pbr.metallicFactor != null ? pbr.metallicFactor : 1,
    roughness: pbr.roughnessFactor != null ? pbr.roughnessFactor : 1,
    side: src.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    clippingPlanes: water
  });
  // A metallic paint with no sky to reflect reads as black. Keep the colour
  // the scan authored and let the hemisphere light show it.
  mat.metalness = Math.min(mat.metalness, 0.45);
  mat.roughness = Math.max(mat.roughness, 0.35);
  const texInfo = pbr.baseColorTexture;
  if (texInfo && textures[texInfo.index]) mat.map = textures[texInfo.index];
  // Most of the skin is the foam pad and matt paint. Shiny, a low sun ahead
  // turned the black pad pale grey.
  if (mat.map?.userData.skin) { mat.roughness = Math.max(mat.roughness, 0.78); mat.metalness = 0; }
  mat.userData.baseColor = mat.color.clone();
  return mat;
}

// Full strength at the waterline, gone before a mirrored rider's head.
const REFLECT_OPACITY = 0.28;
const REFLECT_FADE_M = 1.6;
const REFLECT_TINT = new THREE.Color(0xb7c6d1);
const reflectFade = { value: REFLECT_FADE_M };

// The water's slope under the board, from the wave sim (setReflectionWaves).
const waveUniforms = {
  uWave: { value: null },
  uWaveRect: { value: new THREE.Vector4(0, 0, 1, 0) },
  uWaveOn: { value: 0 },
  uWaveMax: { value: 0.6 },
  uSway: { value: 1 }, // REFLECT_SWAY_M in world px
  // The ripples that are always there: wave number x and y (per metre), phase,
  // slope (setReflectionRipple), and where they are counted from and px a metre.
  uRippleAt: { value: new THREE.Vector4(0, 0, 1, 0) },
  uRippleWay: { value: [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()] }, // which way each shifts, times its slope
  uRipple: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }
};
// Direction (radians), length (m) and slope of each plain ripple.
const PLAIN_RIPPLES = [[0.4, 1.9, 0.09], [1.7, 1.1, 0.07], [2.9, 0.7, 0.05]];
// The board's own: angle to the hull, length (m) and slope. They run nearly
// along it, so they bend it from side to side and leave its width alone (one
// that runs across makes it fat and thin by turns). The short one ruffles the edge.
export const HULL_RIPPLES = [[0.42, 1.9, 0.066], [-0.5, 1.15, 0.046], [0.4, 0.62, 0.038]];
// How much of the shift along the hull is kept: it stretches the drawing on it.
const RIPPLE_ALONG = 0.4;
// How fast a ripple passes under the board, in rad/s. As fast as it really does
// would be a shiver at speed, and one pace for all speeds hides the speed (Antti,
// 27 December 2026). So it is slowed more the faster it gets, but never stops
// growing: the long one makes about 0.3 waves a second at 10 km/h, 1.2 at 25
// and 2 at 48.
const PASS_FROM = 4;
const PASS_SLOWED = 0.45;
export const ripplePace = pass => pass / (1 + Math.abs(pass) / PASS_FROM) ** PASS_SLOWED;
// A ripple faster than this (rad/s) blurs, so it fades instead of flickering.
const PASS_BLUR = 30;
// The water is not equally rough everywhere: metres from one rough patch to the
// next, for each ripple, and how much rougher. They pass at the true speed.
const PATCH_M = [17, 23, 11];
const PATCH_MORE = 0.35;

// A point mirrored h below a surface tilted by slope g appears 2·h·g along
// the slope, so the reflection wobbles most where it is deepest. Only as long
// as the shift is small, though: the board's own wake slopes away on both sides
// under the tail, and pulled the reflection apart into a wide delta (Antti: a
// "space shuttle"). So the sim moves no point further than REFLECT_SWAY_M, and
// what one sees waver is HULL_RIPPLES.
const REFLECT_SWAY_M = 0.055;
const REFLECT_PROJECT = `
vec4 wp = modelMatrix * vec4(transformed, 1.0);
float d = max(0.0, -dot(wp.xyz - uWaterAt, uWaterN));
vec2 bend = vec2(0.0);
if (uRippleAt.w > 0.5) {
  vec2 m = vec2(wp.x - uRippleAt.x, -wp.y - uRippleAt.y) / uRippleAt.z;
  vec2 g = vec2(0.0);
  for (int i = 0; i < 3; i++) g += uRippleWay[i] * sin(dot(uRipple[i].xy, m) + uRipple[i].z);
  bend = 2.0 * d * vec2(g.x, -g.y);
}
if (uWaveOn > 0.5) {
  vec2 wuv = vec2((wp.x - uWaveRect.x) / uWaveRect.z, (-wp.y - uWaveRect.y) / uWaveRect.z);
  vec2 rim = smoothstep(vec2(0.0), vec2(0.15), wuv) * smoothstep(vec2(1.0), vec2(0.85), wuv);
  vec2 g = (texture2D(uWave, clamp(wuv, 0.0, 1.0)).rg * 2.0 - 1.0) * uWaveMax * rim.x * rim.y;
  bend += sway(2.0 * d * g);
}
wp.xy += bend;
vReflectZ = dot(wp.xyz - uWaterAt, uWaterN);
// Looked down on, clear water mirrors little and shows what is under it.
vMirror = mix(1.0, 0.15 + 0.85 * pow(1.0 - clamp(dot(normalize(uEye - wp.xyz), uWaterN), 0.0, 1.0), 2.0), uClear);
vec4 mvPosition = viewMatrix * wp;
gl_Position = projectionMatrix * mvPosition;
`;

function patchReflectVertex(shader) {
  Object.assign(shader.uniforms, waveUniforms, waterUniforms);
  shader.vertexShader = 'varying float vReflectZ;\nvarying float vMirror;\nuniform vec3 uWaterAt;\nuniform vec3 uWaterN;\nuniform vec3 uEye;\nuniform float uClear;\nuniform sampler2D uWave;\nuniform vec4 uWaveRect;\nuniform float uWaveOn;\nuniform float uWaveMax;\nuniform vec4 uRippleAt;\nuniform vec4 uRipple[3];\nuniform vec2 uRippleWay[3];\nuniform float uSway;\nvec2 sway(vec2 v) { return vec2(v.x, -v.y) * uSway / (uSway + length(v)); }\n'
    + shader.vertexShader.replace('#include <project_vertex>', REFLECT_PROJECT);
}

function patchReflectShader(shader) {
  shader.uniforms.uReflectFade = reflectFade;
  patchReflectVertex(shader);
  shader.fragmentShader = 'varying float vReflectZ;\nvarying float vMirror;\nuniform float uReflectFade;\n' + shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    'diffuseColor.a *= vMirror * smoothstep(-uReflectFade, 0.0, vReflectZ);\n#include <opaque_fragment>'
  );
}

function reflectionMaterial(src, below) {
  const mat = src.clone();
  mat.transparent = true;
  mat.opacity = REFLECT_OPACITY;
  mat.depthWrite = false;
  mat.premultipliedAlpha = true;
  // The scan's triangles do not all wind the same way (the model is double
  // sided), so both sides draw. The depth pass before it keeps only the
  // nearest surface, so the far side of the board never shows through.
  mat.side = THREE.DoubleSide;
  mat.clippingPlanes = below;
  mat.color.lerp(REFLECT_TINT, 0.22);
  if (mat.emissive) mat.emissive.multiplyScalar(0.35);
  mat.metalness = Math.min(mat.metalness, 0.2);
  mat.roughness = Math.max(mat.roughness, 0.62);
  mat.onBeforeCompile = patchReflectShader;
  mat.customProgramCacheKey = () => 'board-water-reflect';
  return mat;
}

// Writes only depth, bent the same way, so the faint copy after it keeps
// just the nearest face.
function reflectionDepthMaterial(below) {
  const mat = new THREE.MeshBasicMaterial({ colorWrite: false });
  mat.side = THREE.DoubleSide;
  // A hair farther than the faint copy, so its own surface always passes
  // even where the two programs round the depth differently.
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = 1;
  mat.polygonOffsetUnits = 2;
  mat.clippingPlanes = below;
  mat.onBeforeCompile = patchReflectVertex;
  mat.customProgramCacheKey = () => 'board-water-reflect-depth';
  return mat;
}

// The water's surface under the board: a point on it and which way is up.
const waterUniforms = {
  uWaterAt: { value: new THREE.Vector3() },
  uWaterN: { value: new THREE.Vector3(0, 0, 1) },
  uEye: { value: new THREE.Vector3() },
  uClear: { value: 0 }
};
const sunkUniforms = {
  ...waterUniforms,
  uPpm: { value: 1 },
  uTime: { value: 0 },
  uMurk: { value: 0.22 },
  uSoak: { value: new THREE.Vector3(0.95, 0.24, 0.20) },
  uMurkFog: { value: new THREE.Vector3(0.012, 0.16, 0.17) },
  uShimmer: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }
};

// Where a point under water appears. Its light meets the surface at the spot
// where Snell's law holds, and leaves along the line from there to the eye.
// The point is lifted straight up onto that line: to three quarters of its
// depth seen from above, to much less seen from low down. At the surface
// nothing moves, so the mast breaks there but does not come apart. Points
// above it move on by the same rule, for triangles that cross the waterline.
const SUNK_PROJECT = `
vec4 wp = modelMatrix * vec4(transformed, 1.0);
float deep = -dot(wp.xyz - uWaterAt, uWaterN);
float eyeUp = max(dot(uEye - uWaterAt, uWaterN), 0.05 * uPpm);
vec3 level = wp.xyz + uWaterN * deep - (uEye - uWaterN * eyeUp);
float away = length(level - uWaterN * dot(level, uWaterN));
float under = max(deep, 0.0);
// Newton's steps to the spot, s along the surface from under the eye.
float low = max(under, 0.002 * uPpm);
float s = away * eyeUp / (eyeUp + low * 0.75);
float c1 = 1.0;
float c2 = 1.0;
for (int i = 0; i < 4; i++) {
  float a = inversesqrt(s * s + eyeUp * eyeUp);
  float b = inversesqrt((away - s) * (away - s) + low * low);
  c1 = eyeUp * a;
  c2 = low * b;
  s -= (s * a - 1.333 * (away - s) * b) / (c1 * c1 * a + 1.333 * c2 * c2 * b);
  s = clamp(s, 0.0, away);
}
c1 = eyeUp * inversesqrt(s * s + eyeUp * eyeUp);
c2 = sqrt(1.0 - (1.0 - c1 * c1) / 1.777);
wp.xyz += uWaterN * deep * (1.0 - c1 / (1.333 * c2));
// Ripples tilt the surface, and what lies under it swims.
vec2 spot = vec2(wp.x - uWaterAt.x, uWaterAt.y - wp.y) / uPpm;
vec2 g = vec2(0.0);
for (int i = 0; i < 3; i++) g += normalize(uShimmer[i].xy) * uShimmer[i].w * sin(dot(uShimmer[i].xy, spot) + uShimmer[i].z);
wp.xy += vec2(g.x, -g.y) * under * 0.7;
vSpot = spot;
vWayM = under / uPpm / c2;
// What the surface mirrors hides what is under it.
vThrough = 1.0 - min(0.02 + 0.75 * pow(1.0 - c1, 4.0), 0.65);
vThrough *= smoothstep(0.05, 0.3, dot(uEye - uWaterAt, uWaterN) / uPpm);
vec4 mvPosition = viewMatrix * wp;
gl_Position = projectionMatrix * mvPosition;
// Behind everything over the water, and behind the reflection.
gl_Position.z = (0.95 + 0.05 * gl_Position.z / gl_Position.w) * gl_Position.w;
`;

function patchSunkVertex(shader) {
  Object.assign(shader.uniforms, sunkUniforms);
  shader.vertexShader = `
uniform vec3 uWaterAt;
uniform vec3 uWaterN;
uniform vec3 uEye;
uniform float uPpm;
uniform vec4 uShimmer[3];
varying vec2 vSpot;
varying float vWayM;
varying float vThrough;
` + shader.vertexShader.replace('#include <project_vertex>', SUNK_PROJECT);
}

function patchSunkShader(shader) {
  patchSunkVertex(shader);
  shader.fragmentShader = `
uniform float uClear;
uniform float uTime;
uniform float uMurk;
uniform vec3 uSoak;
uniform vec3 uMurkFog;
varying vec2 vSpot;
varying float vWayM;
varying float vThrough;
` + shader.fragmentShader.replace('#include <opaque_fragment>', `
// The bright net the ripples throw, as on the reef below.
vec2 n = vSpot * 9.0;
n += vec2(sin(n.y * 0.7 + uTime * 1.3), sin(n.x * 0.8 - uTime * 1.1)) * 1.3;
float net = pow(1.0 - abs(sin(n.x * 0.6 + uTime) * cos(n.y * 0.55 - uTime * 0.8)), 5.0);
outgoingLight *= 0.8 + 0.9 * net * smoothstep(0.02, 0.25, vWayM);
// Red goes first, and the water itself shines in between.
outgoingLight *= exp(-uSoak * vWayM);
outgoingLight = mix(uMurkFog, outgoingLight, exp(-0.55 * length(uSoak) * vWayM));
diffuseColor.a *= uClear * vThrough * exp(-uMurk * vWayM);
#include <opaque_fragment>`);
}

// Drawn before the rest, so it needs its blending spelled out: three.js
// draws see-through materials last.
function sunkMaterial(src, below) {
  const mat = src.clone();
  mat.blending = THREE.CustomBlending;
  mat.blendSrc = THREE.OneFactor;
  mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  mat.premultipliedAlpha = true;
  mat.depthWrite = false;
  mat.side = THREE.DoubleSide;
  mat.clippingPlanes = below;
  mat.onBeforeCompile = patchSunkShader;
  mat.customProgramCacheKey = () => 'board-under-water';
  return mat;
}

function sunkGroup(source, below) {
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  group.visible = false;
  const depth = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, clippingPlanes: below });
  depth.polygonOffset = true;
  depth.polygonOffsetFactor = 1;
  depth.polygonOffsetUnits = 2;
  depth.onBeforeCompile = patchSunkVertex;
  depth.customProgramCacheKey = () => 'board-under-water-depth';
  source.children.forEach(child => {
    for (const [mat, order] of [[depth, -2], [sunkMaterial(child.material, below), -1]]) {
      if (mat === depth && isBlur(child)) continue;
      const mesh = partMesh(child, mat);
      mesh.renderOrder = order + (isBlur(child) ? 0.5 : 0);
      group.add(mesh);
    }
  });
  return group;
}

// --- Seen from under the water (underwater.js) ---
const wetUniforms = {
  ...sunkUniforms,
  uFog: { value: new THREE.Vector3() },
  uFogUp: { value: new THREE.Vector3() }
};
const WET = { direct: 0, mirror: 1, over: 2 };
const wetProject = kind => `
vec4 wp = modelMatrix * vec4(transformed, 1.0);
vec2 spot = vec2(wp.x - uWaterAt.x, uWaterAt.y - wp.y) / uPpm;
vec2 g = vec2(0.0);
for (int i = 0; i < 3; i++) g += normalize(uShimmer[i].xy) * uShimmer[i].w * sin(dot(uShimmer[i].xy, spot * 1.7) + uShimmer[i].z);
vec3 wob = vec3(g.x, -g.y, 0.0);
float high = dot(wp.xyz - uWaterAt, uWaterN);
float deepEye = max(-dot(uEye - uWaterAt, uWaterN), 0.02 * uPpm);
vSpot = spot;
vShow = 1.0;
vNet = 0.0;
${kind === WET.direct ? 'vNet = 1.0;' : ''}
${kind === WET.mirror ? `
wp.xyz += wob * max(high, 0.0) * 1.5;
float c1 = (high + deepEye) / max(length(wp.xyz - uEye), 1.0);
// Steeper than the edge of the window there is no mirror.
// The foil shows in it only as a short smudge where the mast
// comes through, never as a second foil (Antti).
vShow = 0.55 * (1.0 - smoothstep(0.58, 0.72, c1)) * exp(-9.0 * max(high, 0.0) / uPpm);` : ''}
${kind === WET.over ? `
// Where the light from there goes in: Snell's law, by Newton's steps.
vec3 foot = uEye + uWaterN * deepEye;
vec3 level = wp.xyz - uWaterN * high - foot;
float away = length(level);
float up = max(high, 0.002 * uPpm);
float s = away * deepEye / (deepEye + up * 1.4);
for (int i = 0; i < 6; i++) {
  float a = inversesqrt(s * s + deepEye * deepEye);
  float b = inversesqrt((away - s) * (away - s) + up * up);
  s -= (1.333 * s * a - (away - s) * b) / (1.333 * deepEye * deepEye * a * a * a + up * up * b * b * b);
  s = clamp(s, 0.0, away);
}
vec3 in_ = foot + level * (s / max(away, 1e-3));
float after = length(wp.xyz - in_);
vec3 ray = normalize(in_ - uEye);
// Only what is over the surface. The foil under it was moved too, up past the
// surface, and cut its own shape out of the hull (Antti, 27 December 2026).
if (high > 0.0) wp.xyz = uEye + ray * (length(in_ - uEye) + after) + wob * after * 0.2;
float cosAir = clamp(up / max(after, 1e-3), 0.0, 1.0);
vShow = 0.92 * (1.0 - pow(1.0 - cosAir, 3.0));` : ''}
vWay = length(wp.xyz - uEye) / uPpm;
vRise = (wp.z - uEye.z) / max(length(wp.xyz - uEye), 1.0);
vec4 mvPosition = viewMatrix * wp;
gl_Position = projectionMatrix * mvPosition;
`;

function wetMaterial(src, kind, planes, solid = false) {
  const mat = src.clone();
  mat.transparent = kind !== WET.direct || src.transparent;
  mat.forceSinglePass = true;
  if (solid) {
    mat.colorWrite = false;
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = 1;
    mat.polygonOffsetUnits = 2;
  }
  mat.premultipliedAlpha = true;
  mat.side = THREE.DoubleSide;
  mat.clippingPlanes = planes;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, wetUniforms);
    shader.vertexShader = `
uniform vec3 uWaterAt;
uniform vec3 uWaterN;
uniform vec3 uEye;
uniform float uPpm;
uniform vec4 uShimmer[3];
varying vec2 vSpot;
varying float vShow;
varying float vNet;
varying float vWay;
varying float vRise;
` + shader.vertexShader.replace('#include <project_vertex>', wetProject(kind));
    shader.fragmentShader = `
uniform float uTime;
uniform vec3 uFog;
uniform vec3 uFogUp;
varying vec2 vSpot;
varying float vShow;
varying float vNet;
varying float vWay;
varying float vRise;
` + shader.fragmentShader.replace('#include <opaque_fragment>', `
// Under water the light comes from above, in a net of bright lines.
float top_ = dot(normalize(normal), normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz));
vec2 n_ = vSpot * 7.0;
n_ += vec2(sin(n_.y * 0.7 + uTime * 1.3), sin(n_.x * 0.8 - uTime * 1.1)) * 1.3;
float net_ = pow(1.0 - abs(sin(n_.x * 0.6 + uTime) * cos(n_.y * 0.55 - uTime * 0.8)), 5.0);
outgoingLight *= ${kind === WET.over ? '0.42 + 0.35 * smoothstep(-0.6, 0.8, top_)' : '0.30 + 0.34 * smoothstep(-0.5, 0.8, top_) + 0.75 * net_ * smoothstep(-0.35, 0.5, top_)'};
diffuseColor.a *= vShow;
#include <opaque_fragment>`).replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
gl_FragColor.rgb = mix(mix(uFog, uFogUp, clamp(vRise * 0.5 + 0.5, 0.0, 1.0)), gl_FragColor.rgb, exp(-vec3(0.30, 0.10, 0.085) * vWay));`);
  };
  mat.customProgramCacheKey = () => 'board-wet-' + kind;
  return mat;
}

/** The three looks of one board from below, made when the eye first dives. */
function wetGroups(source) {
  return [[WET.over, gl.water, 0], [WET.mirror, gl.water, 1], [WET.direct, gl.below, 2]].map(([kind, planes, order]) => {
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    group.visible = false;
    source.children.forEach(child => {
      // What shows through is half clear, so its depth goes first, or the deck
      // would show through the hull.
      for (const solid of kind === WET.direct || isBlur(child) ? [false] : [true, false]) {
        const mesh = partMesh(child, wetMaterial(child.material, kind, planes, solid));
        mesh.renderOrder = order + (solid ? 0 : 0.5);
        group.add(mesh);
      }
    });
    gl.scene.add(group);
    return { kind, group };
  });
}

function lumpPicture() {
  const map = new THREE.DataTexture(lumpData(), LUMP_N, LUMP_N, THREE.RedFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.unpackAlignment = 1;
  map.needsUpdate = true;
  return map;
}

const BUBBLE_VERTEX = `
attribute float aSize;
attribute float aAlpha;
uniform float uPx;
uniform float uPpm;
varying float vAlpha;
varying float vOwn;
varying float vWay;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float way = max(1.0, -mv.z);
  float px = aSize * uPx / way;
  gl_PointSize = clamp(px, 1.0, 120.0);
  vWay = way / uPpm;
  // Never a white sheet right on the lens.
  vAlpha = aAlpha * clamp(px, 0.3, 1.0) * smoothstep(0.35, 1.5, vWay);
  vOwn = fract(aSize * 971.0);
  // One that can't be seen isn't painted at all.
  if (vAlpha < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const BUBBLE_FRAGMENT = `${LUMP_GLSL}
uniform vec3 uFogUp;
varying float vAlpha;
varying float vOwn;
varying float vWay;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = dot(c, c);
  if (r > 1.0) discard;
  float l = lump(gl_PointCoord * 5.0 + vOwn * 40.0) * 0.6 + lump(gl_PointCoord * 11.0 + vOwn * 70.0) * 0.4;
  // Soft at the rim, or a row of them looks like beads.
  float a = vAlpha * min(1.0, 1.5 * (1.0 - r)) * smoothstep(0.0, 0.7, l + 0.35 - r * 0.6);
  if (a < 0.01) discard;
  vec3 col = mix(vec3(0.66, 0.86, 0.90), vec3(1.0), clamp(0.35 - 0.35 * c.y + 0.6 * l, 0.0, 1.0));
  col = mix(uFogUp, col, exp(-0.075 * vWay));
  gl_FragColor = vec4(col * a, a);
}`;

// The bands of the finest air (veils in bubbles.js), always turned to the eye.
const VEIL_VERTEX = `
attribute vec3 aTan;
attribute vec4 aLook; // half the width, how strong, how old, seconds along
attribute float aSide;
uniform float uPx;
uniform float uPpm;
varying vec4 vLook;
varying float vSide;
varying float vWay;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 t = (modelViewMatrix * vec4(aTan, 0.0)).xyz;
  vec3 side = cross(t, mv.xyz);
  float l = length(side);
  float way = max(1.0, -mv.z);
  // Never thinner than a hair, but then fainter.
  float wide = max(aLook.x * uPpm, 0.9 * way / uPx);
  mv.xyz += l > 1e-4 ? side / l * aSide * wide : vec3(0.0);
  gl_Position = projectionMatrix * mv;
  vLook = aLook;
  vLook.y *= min(1.0, aLook.x * uPpm / wide * 1.5);
  // Seen end on it would be one thick white wall.
  vLook.y *= mix(0.25, 1.0, l / max(length(t) * length(mv.xyz), 1e-4));
  vSide = aSide;
  vWay = way / uPpm;
}`;
const VEIL_FRAGMENT = `${LUMP_GLSL}
uniform vec3 uFogUp;
varying vec4 vLook;
varying float vSide;
varying float vWay;
void main() {
  float old = vLook.z;
  float rim = 1.0 - vSide * vSide;
  float most = vLook.y * rim * rim * (0.62 * exp(-9.0 * old) + 0.34 * (1.0 - old)) * smoothstep(0.35, 1.5, vWay);
  if (most < 0.004) discard;
  // Strands that wind round each other, and come apart as it ages.
  float bend = lump(vec2(vLook.w * 3.0, 3.7)) - 0.5;
  float v = vSide + bend * 0.9 * smoothstep(0.02, 0.4, old);
  float l = lump(vec2(vLook.w * 6.0, v * 1.8)) * 0.5 + lump(vec2(vLook.w * 17.0, v * 3.5 + 9.0)) * 0.3 + lump(vec2(vLook.w * 41.0, v * 6.0 + 5.0)) * 0.2;
  float a = most * smoothstep(1.1 * old - 0.05, 1.1 * old + 0.55, l);
  if (a < 0.004) discard;
  vec3 col = mix(vec3(0.62, 0.86, 0.90), vec3(0.95, 1.0, 1.0), l);
  col = mix(uFogUp, col, exp(-0.075 * vWay));
  gl_FragColor = vec4(col * a, a);
}`;
let bubbleFx = null;
function setupVeils(uniforms) {
  const total = VEILS * VEIL_N;
  const geo = new THREE.BufferGeometry();
  const attr = (name, size) => {
    const a = new THREE.BufferAttribute(new Float32Array(total * 2 * size), size);
    a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, a);
    return a;
  };
  const parts = { pos: attr('position', 3), tan: attr('aTan', 3), look: attr('aLook', 4) };
  geo.setAttribute('aSide', new THREE.BufferAttribute(Float32Array.from({ length: total * 2 }, (_, i) => i % 2 ? 1 : -1), 1));
  const index = [];
  for (let k = 0; k < VEILS; k++) {
    for (let i = 0; i < VEIL_N - 1; i++) {
      const a = (k * VEIL_N + i) * 2;
      index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, uniforms,
    vertexShader: VEIL_VERTEX, fragmentShader: VEIL_FRAGMENT
  }));
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 2.9;
  mesh.visible = false;
  gl.scene.add(mesh);
  return { mesh, parts, out: { pos: new Float32Array(total * 3), tan: new Float32Array(total * 3), look: new Float32Array(total * 4) } };
}

/** Both edges of each band from its places, in scene units. */
function syncVeils(pose, ppm) {
  const v = bubbleFx.veils;
  const on = !!(pose.under.veils && pose.under.veils(v.out));
  v.mesh.visible = on;
  if (!on) return;
  const { pos, tan, look } = v.parts;
  for (let i = 0; i < VEILS * VEIL_N; i++) {
    for (let e = i * 2; e < i * 2 + 2; e++) {
      pos.setXYZ(e, pose.x + v.out.pos[i * 3] * ppm, -(pose.y + v.out.pos[i * 3 + 1] * ppm), v.out.pos[i * 3 + 2] * ppm);
      tan.setXYZ(e, v.out.tan[i * 3], -v.out.tan[i * 3 + 1], v.out.tan[i * 3 + 2]);
      for (let c = 0; c < 4; c++) look.array[e * 4 + c] = v.out.look[i * 4 + c];
    }
  }
  pos.needsUpdate = tan.needsUpdate = look.needsUpdate = true;
}

function setupBubbles() {
  const geo = new THREE.BufferGeometry();
  const attr = (name, size) => {
    const a = new THREE.BufferAttribute(new Float32Array(BUBBLES_MAX * size), size);
    a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, a);
    return a;
  };
  const pos = attr('position', 3);
  const size = attr('aSize', 1);
  const alpha = attr('aAlpha', 1);
  const uniforms = { uPx: { value: 1 }, uPpm: sunkUniforms.uPpm, uFogUp: wetUniforms.uFogUp, uLumps: { value: lumpPicture() } };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true, uniforms,
    vertexShader: BUBBLE_VERTEX, fragmentShader: BUBBLE_FRAGMENT
  }));
  points.frustumCulled = false;
  points.matrixAutoUpdate = false;
  points.renderOrder = 3;
  points.visible = false;
  gl.scene.add(points);
  return { points, pos, size, alpha, uniforms, veils: setupVeils(uniforms), out: { pos: pos.array, size: size.array, alpha: alpha.array } };
}

/** The bubbles round `pose`, in scene units. `under.bubbles(out)` fills them in metres from the board. */
function syncBubbles(pose, ppm) {
  if (!bubbleFx) bubbleFx = setupBubbles();
  const fx = bubbleFx;
  const n = pose.under.bubbles ? pose.under.bubbles(fx.out) : 0;
  const { pos, size } = fx.out;
  for (let i = 0; i < n; i++) {
    pos[i * 3] = pose.x + pos[i * 3] * ppm;
    pos[i * 3 + 1] = -(pose.y + pos[i * 3 + 1] * ppm);
    pos[i * 3 + 2] *= ppm;
    size[i] *= ppm;
  }
  for (const a of [fx.pos, fx.size, fx.alpha]) {
    a.clearUpdateRanges();
    a.addUpdateRange(0, n * a.itemSize);
    a.needsUpdate = n > 0;
  }
  fx.points.geometry.setDrawRange(0, n);
  return n;
}

function mirrorGroup(source, below) {
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  group.visible = false;
  const depth = reflectionDepthMaterial(below);
  source.children.forEach(child => {
    if (!isBlur(child)) {
      const solid = partMesh(child, depth);
      solid.renderOrder = 1;
      group.add(solid);
    }
    const mesh = partMesh(child, reflectionMaterial(child.material, below));
    mesh.renderOrder = 2;
    group.add(mesh);
  });
  return group;
}

/**
 * The water's slope round the board (chaseWaves probe), or null for still
 * water. Call once a frame before the boards are drawn.
 */
export function setReflectionWaves(probe) {
  if (!probe) {
    waveUniforms.uWaveOn.value = 0;
    return;
  }
  let tex = waveUniforms.uWave.value;
  if (!tex || tex.image.width !== probe.n) {
    if (tex) tex.dispose();
    tex = new THREE.DataTexture(new Uint8Array(probe.n * probe.n * 4), probe.n, probe.n, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    waveUniforms.uWave.value = tex;
  }
  tex.image.data.set(probe.bytes);
  tex.needsUpdate = true;
  waveUniforms.uWaveRect.value.set(probe.x, probe.y, probe.sizePx, 0);
  // The probe has the lighting's gain in it.
  waveUniforms.uWaveMax.value = probe.slopeMax / WAVE_SLOPE_GAIN;
  waveUniforms.uWaveOn.value = 1;
}

/**
 * Ripple the reflection, or hold it still with no arguments: world px (x, y) of
 * the board, px per metre, seconds and where it heads. A phone has only these, because reading
 * the sim back makes it wait for everything the GPU still has to do.
 */
export function setReflectionRipple(x, y, ppm, time, heading) {
  waveUniforms.uRippleAt.value.set(x || 0, y || 0, ppm || 1, ppm ? 1 : 0);
  if (!ppm) return;
  stepHullRipples(hullPhase, x / ppm, y / ppm, time, heading);
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  HULL_RIPPLES.forEach(([off, lengthM, slope], i) => {
    const k = Math.PI * 2 / lengthM;
    waveUniforms.uRipple.value[i].set(Math.cos(heading + off) * k, Math.sin(heading + off) * k, hullPhase.at[i], slope);
    const now = slope * hullPhase.amp[i];
    const along = now * RIPPLE_ALONG * Math.cos(off);
    const side = now * Math.sin(off);
    waveUniforms.uRippleWay.value[i].set(along * c - side * s, along * s + side * c);
  });
}

/** Where each ripple stands under the board (`at`, rad) and how strong it is (`amp`). */
export const newHullRipples = () => ({ at: HULL_RIPPLES.map(() => 0), amp: HULL_RIPPLES.map(() => 1), way: 0, x: 0, y: 0, time: -1 });
const hullPhase = newHullRipples();

/** Moves each ripple on past a board now at (x, y) metres, at ripplePace. */
export function stepHullRipples(state, x, y, time, heading) {
  const dt = time - state.time;
  if (state.time >= 0 && dt > 0 && dt < 0.5) {
    const dx = x - state.x;
    const dy = y - state.y;
    const gone = Math.hypot(dx, dy);
    // Put somewhere else, not ridden there.
    if (gone < 40 * dt + 0.5) {
      state.way += gone;
      const ease = 1 - Math.exp(-dt / 0.15);
      HULL_RIPPLES.forEach(([off, lengthM], i) => {
        const dir = heading + off;
        const k = Math.PI * 2 / lengthM;
        const pace = ripplePace(k * (Math.cos(dir) * dx + Math.sin(dir) * dy) / dt - Math.sqrt(9.81 * k));
        state.at[i] = (state.at[i] + pace * dt) % (Math.PI * 2);
        const amp = (1 + PATCH_MORE * Math.sin(state.way * Math.PI * 2 / PATCH_M[i] + i * 2)) / (1 + (pace / PASS_BLUR) ** 2);
        state.amp[i] += (amp - state.amp[i]) * ease;
      });
    }
  }
  state.x = x;
  state.y = y;
  state.time = time;
  return state;
}

/** Fills three Vector4s with the plain ripples as they are at world px (x, y). */
export function plainRipples(out, x, y, ppm, time) {
  const turn = Math.PI * 2;
  PLAIN_RIPPLES.forEach(([dir, lengthM, slope], i) => {
    const k = turn / lengthM;
    const kx = Math.cos(dir) * k;
    const ky = Math.sin(dir) * k;
    // Deep water: short ripples run slower than long ones.
    const phase = (x / ppm) * kx + (y / ppm) * ky - Math.sqrt(9.81 * k) * time;
    out[i].set(kx, ky, phase % turn, slope);
  });
}

// --- The propeller ---
const partMatrix = { fixed: new THREE.Matrix4(), boss: new THREE.Matrix4(), hub: new THREE.Matrix4(), bladeA: new THREE.Matrix4(), bladeB: new THREE.Matrix4(), blur: new THREE.Matrix4() };
const GONE = new THREE.Matrix4().makeScale(0, 0, 0);
const BLUR_RINGS = 7;
const BLUR_STEPS = 60;
const BLUR_IN = 0.024;   // the disc's inner edge, model units
let blurColor = null;
let propShown = false;

/** A copy of one part of the board. The parts that turn share their matrix. */
function partMesh(child, mat) {
  const mesh = new THREE.Mesh(child.geometry, mat);
  mesh.matrixAutoUpdate = false;
  const part = child.userData.part;
  mesh.userData.part = part;
  if (partMatrix[part]) mesh.matrix = partMatrix[part];
  return mesh;
}
// The blur is half clear, so it must never hide what is behind it.
const isBlur = child => child.userData.part === 'blur';

// The disc the blades blur into. How clear it is goes into its colours, every frame.
function blurGeometry() {
  const pos = [];
  const nor = [];
  const uv = [];
  const index = [];
  for (let i = 0; i <= BLUR_RINGS; i++) {
    const rad = BLUR_IN + (PROP.radius - BLUR_IN) * i / BLUR_RINGS;
    for (let k = 0; k < BLUR_STEPS; k++) {
      const a = k / BLUR_STEPS * 2 * Math.PI;
      pos.push(-Math.sin(a) * rad, Math.cos(a) * rad, 0);
      nor.push(0, 0, -1);
      uv.push(0, 0);
      const n = (k + 1) % BLUR_STEPS;
      if (i) index.push((i - 1) * BLUR_STEPS + k, (i - 1) * BLUR_STEPS + n, i * BLUR_STEPS + k, (i - 1) * BLUR_STEPS + n, i * BLUR_STEPS + n, i * BLUR_STEPS + k);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  blurColor = new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 4).fill(1), 4);
  blurColor.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('color', blurColor);
  geo.setIndex(index);
  return geo;
}

const toShaft = new THREE.Matrix4().makeTranslation(PROP.x, PROP.y, PROP.z);
const propA = new THREE.Matrix4();
const propB = new THREE.Matrix4();

/** Set the propeller, `kind` fixed or folding, as `prop` { angle, open, sweep } has it (propeller.js), or folded and still. */
function setProp(prop, kind) {
  if (!propShown) return;
  const fixed = kind === 'fixed';
  const open = fixed ? 1 : prop?.open || 0;
  const angle = (prop?.angle || 0) % (2 * Math.PI);
  const sweep = prop?.sweep || 0;
  const blurred = open > 0.6 && sweep > BLUR_FROM_RAD;
  // Blade A points up at 0. Seen from behind it turns counterclockwise.
  const turn = propA.copy(toShaft).multiply(propB.makeRotationZ(angle));
  partMatrix.hub.copy(turn).multiply(propB.makeTranslation(-PROP.x, -PROP.y, -PROP.z));
  partMatrix.fixed.copy(fixed && !blurred ? partMatrix.hub : GONE);
  partMatrix.boss.copy(fixed && blurred ? partMatrix.hub : GONE);
  if (fixed) for (const part of ['hub', 'bladeA', 'bladeB']) partMatrix[part].copy(GONE);
  else for (const [part, sign] of [['bladeA', 1], ['bladeB', -1]]) {
    if (blurred) { partMatrix[part].copy(GONE); continue; }
    // Folded back about its hinge.
    partMatrix[part].copy(turn)
      .multiply(propB.makeTranslation(0, sign * PROP.hinge, 0))
      .multiply(propB.makeRotationX(-sign * (1 - open) * FOLD_RAD))
      .multiply(propB.makeTranslation(-PROP.x, -PROP.y - sign * PROP.hinge, -PROP.z));
  }
  if (!blurred) { partMatrix.blur.copy(GONE); return; }
  partMatrix.blur.copy(toShaft);
  const c = blurColor.array;
  const blades = fixed ? FIXED_BLADES : 2;
  for (let i = 0; i <= BLUR_RINGS; i++) {
    const f = i / BLUR_RINGS;
    // Half the blade's width, as an angle seen from the shaft.
    const out = (BLUR_IN + (PROP.radius - BLUR_IN) * f) / PROP.radius;
    const half = (fixed ? fixedChord(out) * Math.cos(fixedSet(out)) : bladeChord(out) * Math.cos(bladeSet(out))) / 2 / (out * PROP.radius);
    const edge = f === 1 ? 0 : 1;
    for (let k = 0; k < BLUR_STEPS; k++) {
      c[(i * BLUR_STEPS + k) * 4 + 3] = edge * Math.min(0.95, 1.25 * bladeCover(k / BLUR_STEPS * 2 * Math.PI, angle, sweep, half, blades));
    }
  }
  blurColor.needsUpdate = true;
}

// --- The wings (foilShapes.js) ---
// A fine twill, as a small picture that repeats.
function carbonMaterial(water) {
  const n = 64;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d');
  const cells = 8;
  const w = n / cells;
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      const over = (i + j) % 4 < 2;
      for (let k = 0; k < w; k++) {
        // Each bundle of threads is round, so it is lighter along its middle.
        const v = Math.round((over ? 27 : 19) + 8 * Math.sin((k + 0.5) / w * Math.PI));
        x.fillStyle = `rgb(${v},${v},${v + 1})`;
        if (over) x.fillRect(i * w + k, j * w, 1, w);
        else x.fillRect(i * w, j * w + k, w, 1);
      }
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map, metalness: 0.1, roughness: 0.5, side: THREE.DoubleSide, clippingPlanes: water });
  mat.userData.baseColor = mat.color.clone();
  return mat;
}

const shapes = new Map();
/** The shape of a part, made when it is first worn. */
function partGeometry(part, id) {
  const key = part + (id || '');
  if (!shapes.has(key)) {
    const s = part === 'front' ? frontWingShape(id) : part === 'back' ? backWingShape(id) : fixedPropShape(part === 'fixed');
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(s.nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2));
    geo.setIndex(new THREE.BufferAttribute(s.index, 1));
    shapes.set(key, geo);
  }
  return shapes.get(key);
}

/** Put a setup's wings on one drawing of the board. */
function wearWings(group, setup) {
  const key = setup.front + setup.back;
  if (group.userData.wings === key) return;
  group.userData.wings = key;
  for (const mesh of group.children) {
    const { part } = mesh.userData;
    if (part === 'front' || part === 'back') mesh.geometry = partGeometry(part, setup[part]);
  }
}

function buildMesh(json, bin, textures, water, below) {
  const materials = json.materials.map((_, i) => materialFor(json, bin, textures, i, water));
  const root = new THREE.Group();
  root.matrixAutoUpdate = false;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const grow = (arr) => {
    for (let i = 0; i < arr.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], arr[i + k]);
        max[k] = Math.max(max[k], arr[i + k]);
      }
    }
  };
  for (const meshDef of json.meshes) {
    for (const prim of meshDef.primitives) {
      if (prim.mode != null && prim.mode !== 4) continue;
      const pos = accessorArray(json, bin, prim.attributes.POSITION);
      grow(pos);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      if (prim.attributes.NORMAL != null) {
        geo.setAttribute('normal', new THREE.BufferAttribute(accessorArray(json, bin, prim.attributes.NORMAL), 3));
      } else geo.computeVertexNormals();
      if (prim.attributes.TEXCOORD_0 != null) {
        geo.setAttribute('uv', new THREE.BufferAttribute(accessorArray(json, bin, prim.attributes.TEXCOORD_0), 2));
      }
      if (prim.indices != null) geo.setIndex(new THREE.BufferAttribute(accessorArray(json, bin, prim.indices), 1));
      const mat = materials[prim.material] || materials[0];
      const mesh = partMesh({ geometry: geo, userData: { part: prim.extras?.part } }, mat);
      if (mesh.userData.part === 'bladeA') propShown = true;
      root.add(mesh);
    }
  }
  // The middle of the portrait goes by the board, the room it needs by the largest wings.
  const mid = min.map((v, i) => (v + max[i]) / 2);
  const carbon = carbonMaterial(water);
  const plain = carbon.clone();
  plain.map = null;
  plain.color.set(0x1c1d1f);
  plain.roughness = 0.62;
  plain.userData.baseColor = plain.color.clone();
  for (const part of ['front', 'back', 'fixed', 'boss']) {
    root.add(partMesh({ geometry: partGeometry(part, STANDARD_SETUP[part]), userData: { part } }, part === 'front' || part === 'back' ? carbon : plain));
  }
  grow([-0.81, -0.1, -0.93, 0.81, 0, 0.5]);
  if (propShown) {
    const mat = materials[0].clone();
    mat.map = null;
    mat.color.set(0x1b1e20);
    mat.userData.baseColor = mat.color.clone();
    mat.transparent = true;
    mat.depthWrite = false;
    mat.vertexColors = true;
    mat.side = THREE.DoubleSide;
    root.add(partMesh({ geometry: blurGeometry(), userData: { part: 'blur' } }, mat));
    setProp(null, STANDARD_SETUP.prop);
  }
  const ghost = new THREE.Group();
  ghost.matrixAutoUpdate = false;
  const pink = new THREE.Color(0xff88ff);
  for (const child of root.children) {
    const src = child.material;
    const mat = src.clone();
    mat.color.copy(src.userData.baseColor).lerp(pink, 0.82);
    mat.emissive.copy(pink).multiplyScalar(0.15);
    ghost.add(partMesh(child, mat));
  }
  const reflect = mirrorGroup(root, below);
  const ghostReflect = mirrorGroup(ghost, below);
  const sunk = sunkGroup(root, below);
  const ghostSunk = sunkGroup(ghost, below);
  return { root, ghost, reflect, ghostReflect, sunk, ghostSunk, min, max, mid };
}

function loadTextures(json, bin) {
  const textures = new Array(json.textures ? json.textures.length : 0);
  const pending = [];
  for (let i = 0; i < textures.length; i++) {
    const texDef = json.textures[i];
    const image = json.images[texDef.source];
    const view = json.bufferViews[image.bufferView];
    const start = view.byteOffset || 0;
    const bytes = bin.slice(start, start + view.byteLength);
    const blob = new Blob([bytes], { type: image.mimeType || 'image/jpeg' });
    const url = URL.createObjectURL(blob);
    const tex = new THREE.Texture();
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.flipY = false;
    tex.userData.skin = image.name === 'laird';
    textures[i] = tex;
    pending.push(new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        tex.image = img;
        tex.needsUpdate = true;
        URL.revokeObjectURL(url);
        resolve();
      };
      img.onerror = () => resolve();
      img.src = url;
    }));
  }
  return { textures, pending };
}

// --- The board's colour ---
// The rider's board, its reflection and what is under water share materials' maps,
// and each copy keeps its own. The ghost stays as it is: it is pink anyway.
const skins = new Map();   // file name → texture, ready to wear; '' is the model's own
const skinsAsked = new Set();
let skinAsked = null;      // the rider's own
let skinWorn = '';

// Put one on. Until its picture is in, the board stays as it was.
function wearSkin(file) {
  const want = file || '';
  if (!craft || want === skinWorn) return;
  if (want && !skins.has(want)) return loadSkin(want);
  for (const group of [craft.root, craft.reflect, craft.sunk, ...(craft.wet || []).map(g => g.group)]) {
    for (const { material } of group.children) {
      if (!material.map?.userData.skin) continue;
      if (!skins.has('')) skins.set('', material.map);
      material.map = skins.get(want);
    }
  }
  skinWorn = want;
}

function loadSkin(file) {
  if (!file || skinsAsked.has(file)) return;
  skinsAsked.add(file);
  const img = new Image();
  img.onload = () => {
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.flipY = false;
    tex.userData.skin = true;
    tex.needsUpdate = true;
    skins.set(file, tex);
  };
  // Without the picture the board stays the colour it was.
  img.onerror = () => console.warn('Board colour: could not load', file);
  img.src = new URL(file, SKIN_URL).href;
}

/** Paint the rider's board: a picture in assets/board, or null for the model's own blue. */
export function setBoardSkin(file) {
  skinAsked = file || null;
  loadSkin(skinAsked);
}

function loadModel() {
  if (craft || failed) return Promise.resolve(craft);
  if (loading) return loading;
  if (!setup()) return Promise.resolve(null);
  loading = fetch(MODEL_URL)
    .then((res) => {
      if (!res.ok) throw new Error('board model ' + res.status);
      return res.arrayBuffer();
    })
    .then((buffer) => {
      const data = new Uint8Array(buffer);
      const jsonLen = new DataView(buffer).getUint32(12, true);
      const json = JSON.parse(new TextDecoder().decode(data.subarray(20, 20 + jsonLen)));
      const binStart = 20 + jsonLen + 8;
      const bin = data.subarray(binStart);
      const { textures, pending } = loadTextures(json, bin);
      craft = buildMesh(json, bin, textures, gl.water, gl.below);
      gl.scene.add(craft.root);
      gl.scene.add(craft.ghost);
      gl.scene.add(craft.reflect);
      gl.scene.add(craft.ghostReflect);
      gl.scene.add(craft.sunk, craft.ghostSunk);
      craft.root.visible = false;
      craft.ghost.visible = false;
      craft.reflect.visible = false;
      craft.ghostReflect.visible = false;
      return Promise.all(pending).then(() => craft);
    })
    .catch((err) => {
      console.warn('Chase board: model failed to load', err);
      failed = true;
      craft = null;
      return null;
    });
  return loading;
}

loadModel();

const DROP_VERTEX = `
attribute float aSize;
attribute float aAlpha;
uniform float uPx;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = aSize * uPx / max(1.0, -mv.z);
  gl_PointSize = clamp(px, 1.15, 48.0);
  // A drop smaller than a pixel stays a speck. Fading it all the way out
  // made the sheet vanish while it was still above the water. Not too bright
  // either: from high up, the mast's thousands of specks are a white line.
  vAlpha = aAlpha * clamp(px, 0.38, 1.0);
}`;
const DROP_FRAGMENT = `
uniform vec3 uTint;
uniform float uTintMix;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = dot(c, c);
  if (r > 1.0) discard;
  float a = vAlpha * pow(1.0 - r, 1.4);
  vec3 water = mix(vec3(0.72, 0.84, 0.92), vec3(1.0), 1.0 - r);
  vec3 col = mix(water, uTint, uTintMix);
  gl_FragColor = vec4(col * a, a);
}`;
const STREAK_VERTEX = `
attribute float aAlpha;
varying float vAlpha;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vAlpha = aAlpha;
}`;
const STREAK_FRAGMENT = `
uniform vec3 uTint;
uniform float uTintMix;
varying float vAlpha;
void main() {
  vec3 col = mix(vec3(0.9, 0.96, 1.0), uTint, uTintMix);
  gl_FragColor = vec4(col * vAlpha, vAlpha);
}`;

// The ghost board is the model colour pulled 82% toward this pink.
const GHOST_PINK = new THREE.Color(0xff88ff);
const GHOST_TINT_MIX = 0.82;

let sprayFx = null;
let ghostSprayFx = null;
function makeSprayFx(tintMix) {
  const common = {
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true
  };
  const uniforms = {
    uPx: { value: 1 },
    uTint: { value: GHOST_PINK },
    uTintMix: { value: tintMix }
  };
  const dropGeo = new THREE.BufferGeometry();
  const dropPos = new THREE.BufferAttribute(new Float32Array(SPRAY_MAX * 3), 3);
  const dropSize = new THREE.BufferAttribute(new Float32Array(SPRAY_MAX), 1);
  const dropAlpha = new THREE.BufferAttribute(new Float32Array(SPRAY_MAX), 1);
  for (const a of [dropPos, dropSize, dropAlpha]) a.setUsage(THREE.DynamicDrawUsage);
  dropGeo.setAttribute('position', dropPos);
  dropGeo.setAttribute('aSize', dropSize);
  dropGeo.setAttribute('aAlpha', dropAlpha);
  const drops = new THREE.Points(dropGeo, new THREE.ShaderMaterial({
    ...common, uniforms, vertexShader: DROP_VERTEX, fragmentShader: DROP_FRAGMENT
  }));

  const streakGeo = new THREE.BufferGeometry();
  const streakPos = new THREE.BufferAttribute(new Float32Array(SPRAY_MAX * 6), 3);
  const streakAlpha = new THREE.BufferAttribute(new Float32Array(SPRAY_MAX * 2), 1);
  for (const a of [streakPos, streakAlpha]) a.setUsage(THREE.DynamicDrawUsage);
  streakGeo.setAttribute('position', streakPos);
  streakGeo.setAttribute('aAlpha', streakAlpha);
  const streaks = new THREE.LineSegments(streakGeo, new THREE.ShaderMaterial({
    ...common, uniforms, vertexShader: STREAK_VERTEX, fragmentShader: STREAK_FRAGMENT
  }));

  for (const obj of [drops, streaks]) {
    obj.frustumCulled = false;
    obj.matrixAutoUpdate = false;
    obj.renderOrder = 2;
    obj.visible = false;
    gl.scene.add(obj);
  }
  return { drops, streaks, uniforms, dropPos, dropSize, dropAlpha, streakPos, streakAlpha };
}

function setupSpray() {
  if (!gl) return null;
  if (!sprayFx) sprayFx = makeSprayFx(0);
  if (!ghostSprayFx) ghostSprayFx = makeSprayFx(GHOST_TINT_MIX);
  return sprayFx;
}

// Copy one simulated sheet into its buffers, in scene units.
function syncCloud(fx, cloud) {
  if (!fx) return 0;
  const n = cloud.count;
  const ppm = cloud.ppm;
  const p = fx.dropPos.array;
  const s = fx.dropSize.array;
  const a = fx.dropAlpha.array;
  const lp = fx.streakPos.array;
  const la = fx.streakAlpha.array;
  for (let i = 0; i < n; i++) {
    const x = cloud.x[i];
    const y = -cloud.y[i];
    const z = (cloud.z[i] + cloud.lift) * ppm;
    const fade = sprayFade(cloud.age[i], cloud.life[i], cloud.mast[i] === 1);
    const mist = cloud.mist[i] > 0;
    const streak = cloud.mast[i] === 1 ? MAST_STREAK_S : STREAK_S;
    p[i * 3] = x;
    p[i * 3 + 1] = y;
    p[i * 3 + 2] = z;
    s[i] = cloud.size[i] * ppm;
    a[i] = (mist ? (cloud.mist[i] === 2 ? 0.15 : 0.2) : 0.9) * fade;
    lp[i * 6] = x;
    lp[i * 6 + 1] = y;
    lp[i * 6 + 2] = z;
    lp[i * 6 + 3] = x - (cloud.vx[i] - cloud.boardVx) * streak;
    lp[i * 6 + 4] = y + (cloud.vy[i] - cloud.boardVy) * streak;
    // Off the flat a streak may well end below the board's own water.
    const tail = z - (cloud.vz[i] - cloud.boardVz) * ppm * streak;
    lp[i * 6 + 5] = cloud.level != null ? tail : Math.max(0, tail);
    la[i * 2] = !mist ? 0.42 * fade : 0;
    la[i * 2 + 1] = 0;
  }
  for (const attr of [fx.dropPos, fx.dropSize, fx.dropAlpha, fx.streakPos, fx.streakAlpha]) {
    // Send only the drops in the air, not the whole buffer.
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, n * attr.itemSize * (attr === fx.streakPos || attr === fx.streakAlpha ? 2 : 1));
    attr.needsUpdate = n > 0;
  }
  fx.drops.geometry.setDrawRange(0, n);
  fx.streaks.geometry.setDrawRange(0, n * 2);
  return n;
}

function setCloudVisible(fx, on) {
  if (!fx) return;
  fx.drops.visible = on;
  fx.streaks.visible = on;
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

const ORIGIN = new THREE.Vector3();
const WET_PIXELS = 1.1e6;

// `pose.water` { n, at } is any plane, its point in metres from the board's
// place. Without one, `tilt` is the slope of the water there.
function waterPlane(pose, ppm) {
  const w = pose.water;
  if (w) return { n: w.n, x: pose.x + w.at[0] * ppm, y: pose.y + w.at[1] * ppm, z: w.at[2] * ppm };
  const n = [-(pose.tilt?.x || 0), -(pose.tilt?.y || 0), 1];
  const l = Math.hypot(n[0], n[1], 1);
  return { n: [n[0] / l, n[1] / l, 1 / l], x: pose.x, y: pose.y, z: 0 };
}

// The water's plane for this board. `tilt` is its slope along world x and y.
function placeWater(pose, ppm) {
  const N = waterUniforms.uWaterN.value;
  const A = waterUniforms.uWaterAt.value;
  const { n, x, y, z } = waterPlane(pose, ppm);
  N.set(n[0], -n[1], n[2]);
  A.set(x, -y, z);
  gl.water[0].setFromNormalAndCoplanarPoint(N, A);
  gl.below[0].copy(gl.water[0]).negate();
}

// Model metres (X right, Y up, Z nose) to the chase scene (X right, Y north, Z up).
function place(group, pose, ppm, mirror) {
  const H = pose.heading;
  const roll = pose.roll || 0;
  const cosH = Math.cos(H);
  const sinH = Math.sin(H);
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  const k = ppm * MODEL_M;
  // Positive roll lowers the right rail.
  const rx = -sinH * cosR;
  const ry = -cosH * cosR;
  const rz = -sinR;
  const ux0 = -sinH * sinR;
  const uy0 = -cosH * sinR;
  const uz0 = cosR;
  // Nose-up pitch turns the nose toward the board's own up, about the wing.
  const pitch = pose.pitch || 0;
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const ux = ux0 * cosP - cosH * sinP;
  const uy = uy0 * cosP + sinH * sinP;
  const uz = uz0 * cosP;
  const fx = cosH * cosP + ux0 * sinP;
  const fy = -sinH * cosP + uy0 * sinP;
  const fz = uz0 * sinP;
  const side = (pose.wingSideM || 0) * ppm;
  const tx = pose.x - sinH * side;
  const ty = -(pose.y + cosH * side);
  const tz = (pose.wingZM || 0) * ppm;
  const ax = pose.axes;
  if (ax) {
    const [wx, wy, wz] = pose.wingAt;
    group.matrix.set(
      ax.r[0] * k, ax.u[0] * k, ax.f[0] * k, pose.x + wx * ppm,
      -ax.r[1] * k, -ax.u[1] * k, -ax.f[1] * k, -(pose.y + wy * ppm),
      ax.r[2] * k, ax.u[2] * k, ax.f[2] * k, wz * ppm,
      0, 0, 0, 1
    );
  } else group.matrix.set(
    rx * k, ux * k, fx * k, tx,
    ry * k, uy * k, fy * k, ty,
    rz * k, uz * k, fz * k, tz,
    0, 0, 0, 1
  );
  if (mirror) {
    // Mirror through the water: v - 2 N (N . v), and the same for the place.
    const e = group.matrix.elements;
    const N = waterUniforms.uWaterN.value;
    const A = waterUniforms.uWaterAt.value;
    for (let c = 0; c < 16; c += 4) {
      const o = c === 12 ? A : ORIGIN;
      const w = 2 * ((e[c] - o.x) * N.x + (e[c + 1] - o.y) * N.y + (e[c + 2] - o.z) * N.z);
      e[c] -= w * N.x;
      e[c + 1] -= w * N.y;
      e[c + 2] -= w * N.z;
    }
  }
  group.matrixWorldNeedsUpdate = true;
}

function scenePoint(pose, ppm, x, y, z) {
  const H = pose.heading;
  const roll = pose.roll || 0;
  const cosH = Math.cos(H);
  const sinH = Math.sin(H);
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  x *= MODEL_M;
  y *= MODEL_M;
  z *= MODEL_M;
  if (pose.axes) {
    const { r, u, f } = pose.axes;
    const at = i => (r[i] * x + u[i] * y + f[i] * z + pose.wingAt[i]) * ppm;
    return { x: pose.x + at(0), y: pose.y + at(1), z: at(2) };
  }
  const pitch = pose.pitch || 0;
  if (pitch) {
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const yp = y * cosP + z * sinP;
    z = z * cosP - y * sinP;
    y = yp;
  }
  const xr = x * cosR + y * sinR;
  const yr = -x * sinR + y * cosR;
  const side = pose.wingSideM || 0;
  return {
    x: pose.x + (-sinH * (xr + side) + cosH * z) * ppm,
    y: pose.y + (cosH * (xr + side) + sinH * z) * ppm,
    z: (yr + (pose.wingZM || 0)) * ppm
  };
}

const sprayOf = pose => pose.cloud || (pose.ghost ? ghostSpray : spray);

function screenBox(cam, pose, ppm) {
  const { min, max } = craft;
  const water = waterPlane(pose, ppm);
  const [nx, ny, nz] = water.n;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let minD = Infinity;
  let maxD = -Infinity;
  let behind = false;
  const add = (p) => {
    minD = Math.min(minD, depthAt(cam, p.x, p.y, p.z));
    maxD = Math.max(maxD, depthAt(cam, p.x, p.y, p.z));
    const s = projectHeight(cam, p.x, p.y, p.z);
    if (!s) {
      behind = true;
      return;
    }
    minX = Math.min(minX, s.x);
    maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y);
    maxY = Math.max(maxY, s.y);
  };
  for (const x of [min[0], max[0]]) {
    for (const y of [min[1], max[1]]) {
      for (const z of [min[2], max[2]]) {
        const p = scenePoint(pose, ppm, x, y, z);
        add(p);
        // The sheen hangs as far below the plane as the craft stands above it.
        const w = 2 * ((p.x - water.x) * nx + (p.y - water.y) * ny + (p.z - water.z) * nz);
        add({ x: p.x - w * nx, y: p.y - w * ny, z: p.z - w * nz });
      }
    }
  }
  const cloud = sprayOf(pose);
  const b = pose.spray && cloud.count ? cloud.bounds : null;
  if (b) {
    for (const x of [b.minX, b.maxX]) {
      for (const y of [b.minY, b.maxY]) {
        for (const z of [b.minZ, b.maxZ]) add({ x, y, z });
      }
    }
  }
  // With the board behind the eye its trail may still lie ahead.
  if (!(maxD > 1)) {
    if (!pose.under?.trail) return null;
    minD = 1;
    maxD = 2;
  }
  // Bent light and bubbles go anywhere in the picture.
  if (behind || pose.under) {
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

// Which groups show for this board, and where. Under water none of the usual.
function dressWet(cam, pose, ppm) {
  const key = pose.ghost ? 'ghostWet' : 'wet';
  if (!craft[key]) craft[key] = wetGroups(pose.ghost ? craft.ghost : craft.root);
  const N = waterUniforms.uWaterN.value;
  const A = waterUniforms.uWaterAt.value;
  // On a wave the board's own piece of water can lie on the wrong side of the
  // eye. Then the surface is taken a little over the eye instead.
  const high = (cam.eyeX - A.x) * N.x + (-cam.eyeY - A.y) * N.y + (cam.eyeZ - A.z) * N.z;
  const least = 0.12 * ppm;
  if (high > -least) {
    A.addScaledVector(N, high + least);
    gl.water[0].setFromNormalAndCoplanarPoint(N, A);
    gl.below[0].copy(gl.water[0]).negate();
  }
  wetUniforms.uFog.value.set(...pose.under.fog[0]);
  wetUniforms.uFogUp.value.set(...pose.under.fog[1]);
  for (const { kind, group } of craft[key]) {
    group.visible = true;
    wearWings(group, pose.setup || STANDARD_SETUP);
    place(group, pose, ppm, kind === WET.mirror);
  }
  const n = syncBubbles(pose, ppm);
  bubbleFx.points.visible = n > 0;
  syncVeils(pose, ppm);
}

/** Build what the first dive needs, ahead of it. */
export function warmUnder() {
  if (!gl || !craft || craft.wet) return;
  craft.wet = wetGroups(craft.root);
  if (!bubbleFx) bubbleFx = setupBubbles();
  craft.wet.forEach(g => { g.group.visible = true; });
  bubbleFx.points.visible = true;
  bubbleFx.veils.mesh.visible = true;
  gl.renderer.compile(gl.scene, gl.camera);
  undressWet();
  wetDue = true;
}
// Compiling is not all: textures go to the GPU and its pipelines are built with the first
// real drawing, and that held up the first dive. So the next board is also drawn from
// under water, into one pixel nobody sees.
let wetDue = false;
function rehearseWet(job, ppm) {
  wetDue = false;
  const k = Math.min(1, Math.sqrt(WET_PIXELS / (job.cam.viewW * job.cam.viewH)));
  wetRoom = [job.cam.viewW, job.cam.viewH].map(v => Math.ceil(v * k / 256) * 256);
  const one = out => { out.pos.fill(0, 0, 3); out.size[0] = 0.01; out.alpha[0] = 1; return 1; };
  const flat = out => { out.pos.fill(0); out.tan.fill(0); out.look.fill(0); return true; };
  const pose = { ...job.pose, ghost: false, spray: false, under: { trail: true, fog: [[0, 0, 0], [0, 0, 0]], bubbles: one, veils: flat } };
  renderJob(job.cam, { ...job, pose, hidden: [], vw: 1, vh: 1, sx: 0, sy: 0 }, ppm);
}

function undressWet() {
  for (const g of [...(craft.wet || []), ...(craft.ghostWet || [])]) g.group.visible = false;
  if (bubbleFx) bubbleFx.points.visible = bubbleFx.veils.mesh.visible = false;
}

// Buoys between the eye and a board hide what is behind them. They are painted
// before the boards, so each stands in the board's picture as well, unseen.
const buoyMasks = [];

/** The buoys of `list` that can hide something of this board, with how near they come. */
export function buoysBefore(cam, box, pose, list, reach) {
  const out = [];
  const seaZ = cam.sea ? cam.sea(pose.x, pose.y) : 0;
  for (const b of list) {
    const c = cameraAt(cam, b.x, b.y);
    const d = depthAt(c, b.x, b.y, 0);
    if (d - reach > box.maxD || d < reach) continue;
    const p = projectHeight(c, b.x, b.y, 0);
    const r = cam.f * 2 * reach / Math.max(1, d - reach);
    if (!p || p.x + r < box.x0 || p.x - r > box.x0 + box.bw || p.y + r < box.y0 || p.y - r > box.y0 + box.bh) continue;
    out.push({ x: b.x, y: b.y, facing: b.facing, z: cam.sea ? cam.sea(b.x, b.y) - seaZ : 0, nearD: d - reach });
  }
  return out;
}

function placeMasks(list, ppm) {
  while (buoyMasks.length < list.length) {
    const mask = makeBuoyMask();
    gl.scene.add(mask);
    buoyMasks.push(mask);
  }
  buoyMasks.forEach((mask, i) => {
    mask.visible = i < list.length;
    if (mask.visible) placeBuoyMask(mask, list[i], ppm);
  });
}

const TRAIL_SEEN_M = 160;
function renderJob(cam, job, ppm, onto = false) {
  const { renderer } = gl;
  const { box, pose, vw, vh } = job;
  const nearest = Math.min(box.minD, ...job.hidden.map(b => b.nearD));
  const near = nearest > 2 && !pose.under ? nearest * 0.85 : Math.max(0.5, 0.04 * ppm);
  placeMasks(job.hidden, ppm);
  // Its trail runs on far behind the board, as far as one can see in there.
  const far = Math.max(near * 4, box.maxD * 1.15 + 4, pose.under ? TRAIL_SEEN_M * ppm : 0);
  setCamera(cam, box.x0, box.y0, box.bw, box.bh, near, far);
  const ghost = !!pose.ghost;
  const worn = pose.setup || STANDARD_SETUP;
  setProp(pose.prop, worn.prop);
  if (!ghost) wearSkin(pose.skin === undefined ? skinAsked : pose.skin);
  for (const group of ghost ? [craft.ghost, craft.ghostReflect, craft.ghostSunk] : [craft.root, craft.reflect, craft.sunk]) wearWings(group, worn);
  placeWater(pose, ppm);
  const clear = pose.clear || 0;
  waterUniforms.uEye.value.set(cam.eyeX, -cam.eyeY, cam.eyeZ);
  waterUniforms.uClear.value = clear;
  const wet = !!pose.under;
  if (clear > 0 || wet) {
    sunkUniforms.uPpm.value = ppm;
    sunkUniforms.uTime.value = waterTime() % 1000;
    plainRipples(sunkUniforms.uShimmer.value, pose.x, pose.y, ppm, waterTime());
    if (pose.sight) {
      sunkUniforms.uMurk.value = pose.sight.murk;
      sunkUniforms.uSoak.value.fromArray(pose.sight.soak);
      sunkUniforms.uMurkFog.value.fromArray(pose.sight.fog);
    }
    if (!wet) place(ghost ? craft.ghostSunk : craft.sunk, pose, ppm, false);
  }
  craft.sunk.visible = !wet && clear > 0 && !ghost;
  craft.ghostSunk.visible = !wet && clear > 0 && ghost;
  craft.root.visible = !wet && !ghost;
  craft.ghost.visible = !wet && ghost;
  const mirror = !wet && pose.mirror !== false;
  craft.reflect.visible = mirror && !ghost;
  craft.ghostReflect.visible = mirror && ghost;
  undressWet();
  if (wet) dressWet(cam, pose, ppm);
  place(ghost ? craft.ghost : craft.root, pose, ppm, false);
  place(ghost ? craft.ghostReflect : craft.reflect, pose, ppm, true);
  const pink = !!ghost;
  const cloud = sprayOf(pose);
  const wetAir = !!(pose.spray && cloud.count);
  setCloudVisible(sprayFx, wetAir && !pink);
  setCloudVisible(ghostSprayFx, wetAir && pink);
  const fx = pink ? ghostSprayFx : sprayFx;
  if (wetAir) syncCloud(fx, cloud);
  if (fx) {
    const px = cam.f * vh / box.bh;
    fx.drops.material.uniforms.uPx.value = px;
    fx.streaks.material.uniforms.uPx.value = px;
  }
  if (bubbleFx) bubbleFx.uniforms.uPx.value = cam.f * vh / box.bh;
  const glY = gl.bufH - job.sy - vh;
  renderer.setViewport(job.sx, glY, vw, vh);
  renderer.setScissor(job.sx, glY, vw, vh);
  renderer.setScissorTest(true);
  if (onto) {
    renderer.autoClear = false;
    renderer.clearDepth();
  }
  renderer.render(gl.scene, gl.camera);
  renderer.autoClear = true;
}

/**
 * Draw scanned boards into `ctx` (screen space). Each pose is
 * `{ x, y, heading, roll, pitch, wingSideM, wingZM, alpha, ghost, spray }` with
 * x/y in world pixels and the wing offsets in metres; `spray` draws the
 * mast spray from chaseSpray.js with that board. `tilt` {x, y} is the slope of
 * the water there (or `water`, any plane), `axes` with `wingAt` places the board
 * freely in space instead of by angles (waveRide.js), and `clear` (0..1) how well what is under it shows.
 * `prop` { angle, open, sweep } is the propeller (propeller.js), `setup` { front, back, prop }
 * the wings and which propeller (foilSetup.js), the standard ones without. `skin` is its
 * colour's picture, null for the model's own blue; without it the board has the rider's.
 * `mirror` false leaves its reflection out. `cloud` is its own spray, for a board among many.
 * `hides` are the buoys, { x, y, facing }: a board shows only where none is before it.
 * `under` { fog: [dark, light], bubbles(out), veils(out), trail } is set with the eye under water. Returns false until the
 * model is ready, so the caller can keep the flat board.
 */
export function drawChaseBoards(ctx, cam, list, ppm, hides = []) {
  if (!setup() || !craft) {
    loadModel();
    return false;
  }
  const { renderer } = gl;
  const maxSide = Math.min(4096, renderer.capabilities.maxTextureSize || 4096);
  let jobs = list
    .filter(pose => !(pose.alpha <= 0.001))
    .map(pose => ({ pose, cam: cameraAt(cam, pose.x, pose.y) }))
    .map(job => ({ ...job, box: screenBox(job.cam, job.pose, ppm) }))
    .filter(job => job.box);
  if (!jobs.length) return false;

  const reach = buoyReachM() * ppm;
  for (const job of jobs) {
    job.hidden = job.pose.under ? [] : buoysBefore(cam, job.box, job.pose, hides, reach);
    const area = job.box.bw * job.box.bh;
    // Under water all is soft, and the box is the whole screen: fewer pixels do.
    const ss = job.pose.under ? Math.min(1, Math.sqrt(WET_PIXELS / area)) : area < 50000 ? 2 : 1;
    job.vw = Math.min(maxSide, Math.ceil(job.box.bw * ss));
    job.vh = Math.min(maxSide, Math.ceil(job.box.bh * ss));
  }
  jobs = shareLayers(jobs);
  reflectFade.value = REFLECT_FADE_M * ppm;
  waveUniforms.uSway.value = REFLECT_SWAY_M * ppm;
  setupSpray();
  // A field of boards close by would need a huge picture, so it is drawn in turns.
  let from = 0;
  while (from < jobs.length) {
    let to = from + 1;
    let size = packJobs(jobs.slice(from, to), maxSide);
    while (to < jobs.length) {
      const more = packJobs(jobs.slice(from, to + 1), maxSide);
      if (more.width * more.height > PASS_PIXELS || more.height > maxSide) break;
      size = more;
      to++;
    }
    const pass = jobs.slice(from, to);
    // The last try may have moved them.
    packJobs(pass, maxSide);
    drawPass(ctx, pass, size, maxSide, ppm);
    from = to;
  }
  if (wetDue && !jobs[0].pose.under && !jobs[0].pose.ghost) rehearseWet(jobs[0], ppm);
  return true;
}

const PASS_PIXELS = 4e6;

/**
 * Under water every board's picture is the whole screen, for its trail may be
 * anywhere. One each was slow, above all as another rider's trail came into view,
 * so they are painted one over the other into the same picture. A board that is
 * fading out keeps its own.
 */
export function shareLayers(jobs) {
  const whole = job => !!job.pose.under && !(job.pose.alpha < 0.999);
  const out = [];
  for (const job of jobs) {
    const last = out[out.length - 1];
    if (last && whole(last) && whole(job)) (last.over ||= []).push(job);
    else out.push(job);
  }
  return out;
}

// Lay the jobs out in rows, and say how much room they take.
function packJobs(jobs, maxSide) {
  let x = 0;
  let y = 0;
  let row = 0;
  let width = 0;
  for (const job of jobs) {
    if (x > 0 && x + job.vw > maxSide) {
      x = 0;
      y += row;
      row = 0;
    }
    job.sx = x;
    job.sy = y;
    x += job.vw;
    width = Math.max(width, x);
    row = Math.max(row, job.vh);
  }
  return { width, height: y + row };
}

function drawPass(ctx, jobs, { width, height }, maxSide, ppm) {
  const { renderer } = gl;
  const needW = Math.min(maxSide, Math.max(wetRoom[0], Math.ceil(width / 256) * 256));
  const needH = Math.min(maxSide, Math.max(wetRoom[1], Math.ceil(height / 256) * 256));
  const grow = needW > gl.bufW || needH > gl.bufH;
  const shrink = gl.bufW * gl.bufH > 4 * needW * needH && performance.now() > Math.max(portraitAt, fullAt) + 500;
  if (!shrink && gl.bufW * gl.bufH <= 4 * needW * needH) fullAt = performance.now();
  if (grow || shrink) {
    gl.bufW = shrink ? needW : Math.max(gl.bufW, needW);
    gl.bufH = shrink ? needH : Math.max(gl.bufH, needH);
    renderer.setSize(gl.bufW, gl.bufH, false);
  }
  for (const job of jobs) {
    renderJob(job.cam, job, ppm);
    for (const more of job.over || []) renderJob(more.cam, Object.assign(more, { sx: job.sx, sy: job.sy }), ppm, true);
  }
  placeMasks([], ppm);
  craft.root.visible = false;
  craft.ghost.visible = false;
  craft.reflect.visible = false;
  craft.ghostReflect.visible = false;
  craft.sunk.visible = false;
  craft.ghostSunk.visible = false;
  undressWet();
  setCloudVisible(sprayFx, false);
  setCloudVisible(ghostSprayFx, false);

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const baseAlpha = ctx.globalAlpha;
  for (const job of jobs) {
    if (job.sy + job.vh > gl.bufH || job.sx + job.vw > gl.bufW) continue;
    ctx.globalAlpha = baseAlpha * (job.pose.alpha != null ? job.pose.alpha : 1);
    ctx.drawImage(gl.canvas, job.sx, job.sy, job.vw, job.vh, job.box.x0, job.box.y0, job.box.bw, job.box.bh);
  }
  ctx.restore();
}

// --- The board on its own (boardSetup.js) ---
let portraitAt = -1e9;
// When the picture was last near its full size. Passes differ, and resizing it between them is slow.
let fullAt = -1e9;
// Where one can dive it is never smaller than a dive needs, or it changed size at each one.
let wetRoom = [0, 0];
let portraitEye = null;
const PORTRAIT_FOV = 26;
const PORTRAIT_PIXELS = 2.6e6;
const PORTRAIT_REACH_M = [0.98, 0.76];   // how far from its middle the picture reaches, across and up
const PORTRAIT_LIGHT = 1.35;

/**
 * Draw the whole board, dry, over a w × h canvas: `yaw` and `tilt` (radians) are
 * where it is looked at from, `near` how much closer than what shows all of it. `at` is
 * the spot looked at, metres to starboard, up and ahead of the board's middle, `room` the
 * part of the picture to fill (shares of its width and height), `setup` is what it wears
 * and `prop` how its propeller stands.
 */
export function drawBoardPortrait(ctx, w, h, { yaw, tilt, near, at = [0, 0, 0], room = { x: 0, y: 0, w: 1, h: 0.91 }, prop = null, setup: worn = STANDARD_SETUP }) {
  if (!setup() || !craft || !(w > 0 && h > 0)) {
    loadModel();
    return false;
  }
  portraitAt = performance.now();
  const { renderer } = gl;
  const most = Math.min(4096, renderer.capabilities.maxTextureSize || 4096);
  const k = Math.min(1, most / w, most / h, Math.sqrt(PORTRAIT_PIXELS / (w * h)));
  const vw = Math.max(1, Math.floor(w * k));
  const vh = Math.max(1, Math.floor(h * k));
  if (vw > gl.bufW || vh > gl.bufH) {
    gl.bufW = Math.max(gl.bufW, Math.min(most, Math.ceil(vw / 256) * 256));
    gl.bufH = Math.max(gl.bufH, Math.min(most, Math.ceil(vh / 256) * 256));
    renderer.setSize(gl.bufW, gl.bufH, false);
  }
  if (!portraitEye) portraitEye = new THREE.PerspectiveCamera();
  const eye = portraitEye;
  const mid = craft.mid.map((v, i) => v * MODEL_M + at[i]);
  const tanV = Math.tan(PORTRAIT_FOV / 2 * Math.PI / 180);
  const away = Math.max(PORTRAIT_REACH_M[1] / (tanV * room.h), PORTRAIT_REACH_M[0] / (tanV * vw / vh * room.w)) / near;
  eye.fov = PORTRAIT_FOV;
  eye.aspect = vw / vh;
  eye.near = Math.max(0.05, away - 2);
  eye.far = away + 3;
  eye.up.set(0, 0, 1);
  // The model's nose (+Z) points south here, where the sun is.
  eye.position.set(-mid[0] + away * Math.cos(tilt) * Math.sin(yaw), -mid[2] - away * Math.cos(tilt) * Math.cos(yaw), mid[1] + away * Math.sin(tilt));
  eye.lookAt(-mid[0], -mid[2], mid[1]);
  eye.setViewOffset(vw, vh, Math.round(vw * (0.5 - room.x - room.w / 2)), Math.round(vh * (0.5 - room.y - room.h / 2)), vw, vh);
  eye.updateProjectionMatrix();
  eye.updateMatrixWorld(true);

  setProp(prop, worn.prop);
  wearSkin(skinAsked);
  const { root } = craft;
  wearWings(root, worn);
  place(root, { x: 0, y: 0, heading: Math.PI / 2 }, 1, false);
  // No water to cut it.
  gl.water[0].normal.set(0, 0, 1);
  gl.water[0].constant = 1e6;
  root.visible = true;
  renderer.setViewport(0, gl.bufH - vh, vw, vh);
  renderer.setScissor(0, gl.bufH - vh, vw, vh);
  renderer.setScissorTest(true);
  // A lamp over the viewer's left shoulder, so the side looked at is the lit one.
  const { sun, sky } = gl;
  const sunAt = sun.position.clone();
  sun.position.set(-0.55, 0.75, 1).applyQuaternion(eye.quaternion);
  sun.intensity *= PORTRAIT_LIGHT;
  sky.intensity *= PORTRAIT_LIGHT;
  renderer.render(gl.scene, eye);
  sun.position.copy(sunAt);
  sun.intensity /= PORTRAIT_LIGHT;
  sky.intensity /= PORTRAIT_LIGHT;
  root.visible = false;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(gl.canvas, 0, 0, vw, vh, 0, 0, w, h);
  return true;
}
