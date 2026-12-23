////////////////////////////////////////////////////////////
// surf.js — waves that stand up, throw a lip and peel, at a surf spot.
//
// A peeling wave keeps its shape: the tube only moves along the crest. So
// one cross-section, as a function of the seconds since the lip began to
// throw there, is the whole wave. It is built once into a table
// (surfTable) that the graphics chip draws from (SURF_VERT) and the ride
// looks up (surfAt), so the board is on the water you see.
//
// A section runs from the flat water behind, over the crest, out along the
// lip, back under it, down the wall of the tube and out in front. Lengths
// are in wave heights. A bigger wave is the same wave, slower: times go with
// the square root of its height.
////////////////////////////////////////////////////////////

import { attribLoc, uniformLoc } from './glLocations.js';
import { AIR_GLSL } from './chaseAir.js';
import { WAVE_GLSL } from './chaseWaves.js';
import { WATER_GLSL } from './chaseWater.js';
import { SWELL_GLSL } from './swell.js';

/**
 * Surf spots. `peak` is where the wave first breaks, metres east and south of
 * the place; `fromDeg` is where it comes from; `runM` how far in it breaks.
 */
export const SURF_SPOTS = [{
  name: 'Supertubos', lat: 39.3435, lng: -9.366,
  peak: { east: 29, south: 92 }, fromDeg: 246,
  heightM: 3.2, everyS: 14, runM: 175, swell: { heightM: 0.5, periodS: 7, fromDeg: 246 }
}];

const REF_H = 3.2;
// At REF_H: how fast the wave comes in, and how fast it peels, m/s.
const SPEED = 7;
const PEEL = 5.5;
export const SURF_LIMITS = [1, 8];

// The rows of a section: back, lip, under the lip, wall, front.
const PART = [22, 14, 13, 28, 15];
export const SURF_Q = PART.reduce((a, b) => a + b, 1);
const FROM = PART.map((_, i) => PART.slice(0, i).reduce((a, b) => a + b, 0));
export const SURF_T = 256;
const T0 = -12;
const T_STEP = 0.1;
// The lip lands this long after it throws, this many heights out.
const FALL_S = 0.87;
const REACH = 1.28;
// The tube closes between these.
const SHUT_S = [2.5, 4.1];
const U_RANGE = [-10, 14];
const Z_RANGE = [-0.4, 1.4];

const smooth = (lo, hi, v) => {
  const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

/** The section `T` seconds after the lip throws: per row u, z, foam, thin, dark. */
function section(T) {
  const steep = smooth(-7, 0.1, T);
  const top = 0.62 + 0.38 * smooth(-12, -1, T);
  const deep = mix(0.04, 0.16, steep);
  const face = mix(5.5, 1.05, Math.pow(steep, 0.8));
  const flung = Math.max(0, Math.min(1, T / FALL_S));
  const lip = smooth(0, 0.35, T);
  const shut = smooth(SHUT_S[0], SHUT_S[1], T);
  // It is white all through before it has quite shut.
  const froth = smooth(SHUT_S[0] - 0.5, SHUT_S[0] + 0.45, T);
  const back = mix(4.2, 2.5, steep);
  const landed = smooth(FALL_S * 0.9, FALL_S * 1.5, T);
  const rootZ = top - 0.17 * lip;
  const p1 = [mix(0.42 * face, -0.62, steep), mix(top, top * 0.52, steep)];
  const p2 = [mix(0.55 * face, 0.0, steep), -deep];
  const out = [];
  const jet = tau => [REACH * tau, top - (top + deep) * tau * tau];
  // White water lies only where the wave has been since it broke. It moves
  // about 2.2 of its own heights a second.
  const been = 2.2 * (T - FALL_S);
  const reached = u => 1 - smooth(been - 1.2, been + 0.4, -u);
  const boreH = mix(0.66, 0.34, smooth(4, 12, T));
  const add = (u, z, foam, thin, dark, angle, backU) => {
    // What is left once the tube has shut: a rolling heap of white water.
    const bu = backU != null ? backU : 0.95 * Math.sin(angle);
    const bz = backU != null ? (backU < 0 ? boreH * Math.exp(-((backU / 3) ** 2)) : 0) : boreH * Math.cos(angle);
    const heap = backU != null ? (backU < 0 ? (0.35 + 0.65 * Math.exp(-((backU / 2.2) ** 2))) * reached(backU) : Math.max(0, 1 - (backU - 0.95) * 1.2)) : 1;
    out.push({
      u: mix(u, bu, shut), z: mix(z, bz, shut),
      foam: Math.max(0, Math.min(1, mix(foam, heap, froth))),
      thin: thin * (1 - shut), dark: dark * (1 - froth)
    });
  };
  for (let i = 0; i < PART[0]; i++) {
    const p = 1 - i / PART[0];
    const u = -9 * Math.pow(p, 1.7);
    // Where it has broken, the water behind stays white for a while.
    const left = landed * 0.75 * Math.exp(u / 4) * smooth(0, -0.6, u) * reached(u);
    add(u, top * Math.exp(-((u / back) ** 2)), left, (0.3 + 0.7 * steep) * 0.7 * Math.exp(-((u / 0.9) ** 2)), 0, 0, u);
  }
  for (let i = 0; i < PART[1]; i++) {
    const f = i / PART[1];
    const [u, z] = jet(f * flung);
    add(u, z, lip * smooth(0.45, 1, f) * 0.8, steep * (0.5 + 0.5 * f * lip), 0, f * Math.PI / 4);
  }
  for (let i = 0; i < PART[2]; i++) {
    const f = 1 - i / PART[2];
    const tau = f * flung;
    const [u, z] = jet(tau);
    const len = Math.hypot(REACH, 2 * (top + deep) * tau);
    const thick = 0.17 * lip * Math.pow(1 - f, 0.7);
    add(u - 2 * (top + deep) * tau / len * thick, z - REACH / len * thick, lip * smooth(0.6, 1, f) * 0.7,
      steep * (0.55 + 0.4 * f), lip * 0.35 * (1 - f), Math.PI * (1 / 4 + 0.14 * (1 - f)));
  }
  for (let i = 0; i < PART[3]; i++) {
    const t = i / PART[3];
    const a = (1 - t) ** 3;
    const b = 3 * (1 - t) ** 2 * t;
    const c = 3 * (1 - t) * t * t;
    const d = t ** 3;
    add(b * p1[0] + c * p2[0] + d * face, a * rootZ + b * p1[1] + c * p2[1] - d * deep,
      landed * 0.5 * smooth(0.8, 1, t), (0.35 + 0.65 * steep) * 0.9 * Math.exp(-t * 1.7), flung * 0.6 * Math.sin(Math.PI * Math.min(1, t + 0.15)),
      Math.PI * (0.39 + 0.11 * t));
  }
  for (let i = 0; i <= PART[4]; i++) {
    const f = i / PART[4];
    const run = 6 * Math.pow(f, 1.6);
    const u = face + run;
    const hit = landed * Math.exp(-(((u - REACH) / 0.55) ** 2));
    add(u, -deep * (1 - smooth(0, 5, run)), hit, 0, flung * 0.35 * smooth(REACH, face, u), 0, 0.95 + run);
  }
  return soften(out, T < 0.4 ? mix(0.2, 0.05, smooth(-1.6, 0.4, T)) : mix(0.05, 0.16, shut));
}

const WEIGHTS = Array.from({ length: 15 }, (_, i) => (i - 7) / 2.6);

/**
 * Round a section off over `r` heights along its own length, so the crest has
 * no corner and the lip a blunt edge. Gives each row its normal on the way.
 */
function soften(rows, r) {
  const n = rows.length;
  const far = new Float32Array(n);
  for (let i = 1; i < n; i++) far[i] = far[i - 1] + Math.hypot(rows[i].u - rows[i - 1].u, rows[i].z - rows[i - 1].z);
  const end = far[n - 1];
  const out = [];
  const from = new Int32Array(WEIGHTS.length);
  for (let q = 0; q < n; q++) {
    let u = 0;
    let z = 0;
    let tu = 0;
    let tz = 0;
    let all = 0;
    // The ends stay where they are.
    const reach = Math.min(r, far[q] / 2.7, (end - far[q]) / 2.7);
    WEIGHTS.forEach((x, k) => {
      const at = Math.max(0, Math.min(end, far[q] + x * Math.max(reach, 0.01)));
      let i = from[k];
      while (i < n - 2 && far[i + 1] < at) i++;
      from[k] = i;
      const w = Math.exp(-x * x / 2);
      const p = Math.max(0, Math.min(1, (at - far[i]) / Math.max(1e-6, far[i + 1] - far[i])));
      const a = mix(rows[i].u, rows[i + 1].u, p);
      const b = mix(rows[i].z, rows[i + 1].z, p);
      u += a * w;
      z += b * w;
      tu += a * w * x;
      tz += b * w * x;
      all += w;
    });
    const len = Math.hypot(tu, tz) || 1;
    out.push({ ...rows[q], u: u / all, z: z / all, nu: -tz / len, nz: tu / len });
  }
  return out;
}

let table = null;

/** The wave for every tenth of a second: Float32 u, z, nu, nz, foam, light through, shadow a row. */
export function surfTable() {
  if (table) return table;
  const data = new Float32Array(SURF_T * SURF_Q * 7);
  for (let k = 0; k < SURF_T; k++) {
    const s = section(T0 + k * T_STEP);
    for (let q = 0; q < SURF_Q; q++) {
      const o = (k * SURF_Q + q) * 7;
      data[o] = s[q].u;
      data[o + 1] = s[q].z;
      data[o + 2] = s[q].nu;
      data[o + 3] = s[q].nz;
      data[o + 4] = s[q].foam;
      data[o + 5] = s[q].thin;
      data[o + 6] = s[q].dark;
    }
  }
  table = data;
  return data;
}

const at = (k, q, i) => table[(k * SURF_Q + q) * 7 + i];

/** The spot near a place, or null. */
export function surfSpotNear(lat, lng) {
  return SURF_SPOTS.find(s => Math.hypot((s.lat - lat) * 111320, (s.lng - lng) * 111320 * Math.cos(lat * Math.PI / 180)) < 600) || null;
}

/** A spot laid on a course: `origin` its place in world px. */
export function placeSurf(spot, origin, ppm, heightM = spot.heightM) {
  surfTable();
  const a = spot.fromDeg * Math.PI / 180;
  const h = Math.max(SURF_LIMITS[0], Math.min(SURF_LIMITS[1], heightM));
  const slow = Math.sqrt(h / REF_H);
  return {
    spot, ppm, heightM: h, slow,
    x: origin.x + spot.peak.east * ppm, y: origin.y + spot.peak.south * ppm,
    dx: -Math.sin(a), dy: Math.cos(a),
    speed: SPEED * slow, peel: PEEL * slow,
    everyS: Math.max(spot.everyS, 13 * slow)
  };
}

const COME_S = 20;

/** The waves on the water now: seconds since each one broke, and its height. */
export function surfWaves(p, time) {
  const out = [];
  const endS = p.spot.runM / p.speed;
  const last = endS + 6;
  for (let i = Math.ceil((time - last) / p.everyS); i * p.everyS - time < COME_S; i++) {
    const t = time - i * p.everyS;
    // Sets: no two waves quite the same.
    const own = 0.9 + 0.1 * Math.sin(i * 2.4);
    const h = p.heightM * own * smooth(-COME_S, -3, t) * (1 - smooth(endS, last, t));
    if (h > 0.05) out.push({ i, t, h });
  }
  return out;
}

// The crest bends back on both sides of the peak.
const BEND_M = 700;
const ROUND_M = 3;
const SIDE_M = [150, 290];
const crestS = s => Math.sqrt(s * s + ROUND_M * ROUND_M) - ROUND_M;

const probe = { u: 0, z: 0 };

/** The water a board would be on, on one section: the lowest there is. */
function lowest(T, u) {
  const k = Math.max(0, Math.min(SURF_T - 1.001, (T - T0) / T_STEP));
  const k0 = Math.floor(k);
  const f = k - k0;
  const row = (q, i) => at(k0, q, i) * (1 - f) + at(k0 + 1, q, i) * f;
  let q = SURF_Q - 1;
  let ub = row(q, 0);
  let best = ub;
  // From the front, up the wall, as far as it leans away.
  for (; q > FROM[1]; q--) {
    const ua = row(q - 1, 0);
    if (ua >= ub) { if (q <= FROM[3] + 1) break; continue; }
    if (u >= ua) {
      const w = Math.max(0, Math.min(1, (u - ua) / (ub - ua)));
      probe.z = row(q - 1, 1) * (1 - w) + row(q, 1) * w;
      probe.foam = row(q - 1, 4) * (1 - w) + row(q, 4) * w;
      probe.front = true;
      return probe;
    }
    ub = ua;
    best = Math.min(best, ua);
  }
  for (q = FROM[1]; q > 0; q--) {
    const ua = row(q - 1, 0);
    if (u >= ua) {
      const w = Math.max(0, Math.min(1, (u - ua) / Math.max(1e-6, row(q, 0) - ua)));
      probe.z = row(q - 1, 1) * (1 - w) + row(q, 1) * w;
      probe.foam = row(q - 1, 4) * (1 - w) + row(q, 4) * w;
      probe.front = false;
      return probe;
    }
  }
  probe.z = 0;
  probe.foam = 0;
  probe.front = false;
  return probe;
}

/**
 * The surf at a point in world px: height in metres, foam 0..1, `cover` 0..1
 * for how far under the lip, `T` the seconds since it threw there and `u` the
 * metres ahead of the crest. Null off the waves.
 */
export function surfAt(p, waves, x, y, out = {}) {
  const rx = (x - p.x) / p.ppm;
  const ry = (y - p.y) / p.ppm;
  const along = rx * p.dx + ry * p.dy;
  const s = Math.abs(-rx * p.dy + ry * p.dx);
  if (s > SIDE_M[1]) return null;
  const round = crestS(s);
  const side = 1 - smooth(SIDE_M[0], SIDE_M[1], s);
  for (const w of waves) {
    const h = w.h * side;
    if (h < 0.03) continue;
    const u = (along - p.speed * w.t + s * s / (2 * BEND_M)) / h;
    if (u < -9 || u > 8) continue;
    const T = (w.t - round / p.peel) / p.slow;
    const r = lowest(T, u);
    out.h = r.z * h;
    out.foam = r.foam;
    out.T = T;
    out.u = u * h;
    out.waveM = h;
    const flung = Math.max(0, Math.min(1, T / FALL_S));
    out.cover = r.front && T > 0 && T < SHUT_S[1] && u < REACH * flung ? Math.min(1, flung * 1.4) * (1 - smooth(SHUT_S[0], SHUT_S[1], T)) : 0;
    return out;
  }
  return null;
}

const f = v => v.toFixed(4);

const SURF_POINT = `
uniform sampler2D u_surfShape;
uniform sampler2D u_surfLook;
uniform sampler2D u_surfFace;
uniform vec4 u_surfPlace;  // peak from the eye (world px), the way it travels
uniform vec4 u_surfWave;   // seconds since it broke, height, speed, peel
uniform float u_surfSlow;
uniform float u_ppm;
float surfRow(float T) {
  return clamp((T - ${f(T0)}) / ${f(T_STEP)}, 0.0, ${f(SURF_T - 1.01)});
}
vec2 surfShape1(float q, float k) {
  vec4 b = floor(texture2D(u_surfShape, vec2((q + 0.5) / ${f(SURF_Q)}, (k + 0.5) / ${f(SURF_T)})) * 255.0 + 0.5);
  return vec2(b.x * 256.0 + b.y, b.z * 256.0 + b.w) / 65535.0
    * vec2(${f(U_RANGE[1] - U_RANGE[0])}, ${f(Z_RANGE[1] - Z_RANGE[0])}) + vec2(${f(U_RANGE[0])}, ${f(Z_RANGE[0])});
}
vec2 surfShape(float q, float T) {
  float k = surfRow(T);
  float k0 = floor(k);
  return mix(surfShape1(q, k0), surfShape1(q, k0 + 1.0), k - k0);
}
vec4 surfLook(float q, float T) {
  float k = surfRow(T);
  float k0 = floor(k);
  float x = (q + 0.5) / ${f(SURF_Q)};
  return mix(texture2D(u_surfLook, vec2(x, (k0 + 0.5) / ${f(SURF_T)})), texture2D(u_surfLook, vec2(x, (k0 + 1.5) / ${f(SURF_T)})), k - k0);
}
vec2 surfFace1(float q, float k) {
  vec4 b = floor(texture2D(u_surfFace, vec2((q + 0.5) / ${f(SURF_Q)}, (k + 0.5) / ${f(SURF_T)})) * 255.0 + 0.5);
  return vec2(b.x * 256.0 + b.y, b.z * 256.0 + b.w) / 32767.5 - 1.0;
}
vec2 surfFace(float q, float T) {
  float k = surfRow(T);
  float k0 = floor(k);
  return normalize(mix(surfFace1(q, k0), surfFace1(q, k0 + 1.0), k - k0) + vec2(0.0, 1e-5));
}
float surfTime(float s) {
  return (u_surfWave.x - (sqrt(s * s + ${f(ROUND_M * ROUND_M)}) - ${f(ROUND_M)}) / u_surfWave.w) / u_surfSlow;
}
float surfHeight(float s) {
  return u_surfWave.y * (1.0 - smoothstep(${f(SIDE_M[0])}, ${f(SIDE_M[1])}, s));
}
// Metres from the peak, up in z: across the crest and s along it.
vec3 surfWorld(float side, float s, float ahead, float up) {
  float go = u_surfWave.x * u_surfWave.z - s * s / ${f(2 * BEND_M)} + ahead;
  vec2 way = u_surfPlace.zw;
  return vec3(way * go + vec2(-way.y, way.x) * side * s, up);
}
`;

const CAMERA = `
uniform float u_eyeZ;
uniform vec2 u_f;
uniform vec3 u_r3;
uniform vec3 u_u3;
uniform float u_sp;
uniform float u_cp;
uniform float u_focal;
uniform vec2 u_view;
vec4 eyeSee(vec3 d) {
  float vd = (d.x * u_f.x + d.y * u_f.y) * u_sp - d.z * u_cp;
  return vec4(2.0 * u_focal * dot(d, u_r3) / u_view.x, 2.0 * u_focal * dot(d, u_u3) / u_view.y, vd - 1.0, vd);
}
`;

export const SURF_VERT = `
attribute vec3 a_surf; // row, column (below 0 broken, above it not yet), side
${SURF_POINT}
${SWELL_GLSL}
${CAMERA}
varying vec3 v_rel;
varying vec3 v_n;
varying vec4 v_look;  // foam, light through, shadow, how much it shows
varying vec4 v_on;    // metres along, metres down the section, seconds, height
varying vec2 v_row;   // row, metres above the sea round it
float hash1(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float bump(vec2 p) {
  vec2 i = floor(p);
  vec2 w = fract(p);
  w = w * w * (3.0 - 2.0 * w);
  return mix(mix(hash1(i), hash1(i + vec2(1.0, 0.0)), w.x), mix(hash1(i + vec2(0.0, 1.0)), hash1(i + vec2(1.0, 1.0)), w.x), w.y);
}
void main() {
  float q = a_surf.x;
  // Columns crowd round the throwing lip and travel with it.
  float lipS = max(u_surfWave.x * u_surfWave.w, 0.0);
  float s = a_surf.y < 0.0 ? lipS * (1.0 - pow(-a_surf.y, 1.7)) : lipS + 300.0 * pow(a_surf.y, 2.2);
  float T = surfTime(s);
  float h = surfHeight(s);
  vec2 p = surfShape(q, T) * h;
  vec4 look = surfLook(q, T);
  vec2 n = surfFace(q, T);
  float ds = 0.4;
  vec2 p2 = surfShape(q, surfTime(s + ds)) * surfHeight(s + ds);
  vec2 along = (p2 - p) / ds + vec2(-s / ${f(BEND_M)}, 0.0);
  float ns = -dot(n, along) * a_surf.z;
  // White water heaves.
  float heap = smoothstep(${f(SHUT_S[0])}, ${f(SHUT_S[1])}, T);
  if (heap > 0.0 && q > ${f(FROM[1] * 0.5)} && q < ${f(FROM[4] + PART[4] * 0.3)}) {
    vec2 at = vec2(s * 0.55, q * 0.2 + u_surfWave.x * 2.2);
    p += n * (bump(at) + 0.5 * bump(at * 2.3) - 0.72) * heap * h * 0.34;
  }
  vec2 way = u_surfPlace.zw;
  vec3 m = surfWorld(a_surf.z, s, p.x, p.y);
  vec2 delta = m.xy * u_ppm + u_surfPlace.xy;
  // The wave rides on the swell like everything else.
  vec3 d = vec3(delta, (m.z + swellLift(delta)) * u_ppm - u_eyeZ);
  gl_Position = eyeSee(d);
  v_rel = d;
  v_n = vec3(way * n.x + vec2(-way.y, way.x) * ns, n.y);
  float edge = smoothstep(0.0, ${f(PART[0] * 0.4)}, q) * (1.0 - smoothstep(${f(FROM[4] + PART[4] * 0.45)}, ${f(SURF_Q - 1)}, q)) * smoothstep(0.02, 0.25, h);
  v_look = vec4(look.xyz, edge);
  v_on = vec4(s * a_surf.z, p.x - p.y, T, h);
  v_row = vec2(q, p.y);
}
`;

// The sea's own shading (waterFace) on the wave's shape. All that is added
// here is light through the lip, and foam.
export const SURF_FRAG = `
precision highp float;
varying vec3 v_rel;
varying vec3 v_n;
varying vec4 v_look;
varying vec4 v_on;
varying vec2 v_row;
uniform float u_ppm;
uniform float u_dim;
uniform float u_eyeUp;
uniform float u_time;
uniform vec4 u_surfPlace;
${AIR_GLSL}
${WAVE_GLSL}
${SWELL_GLSL}
${WATER_GLSL}
float foamLace(vec2 g) {
  return waveNoise(g) * 0.45 + waveNoise(g * 2.9 + 7.0) * 0.33 + waveNoise(g * 7.3 + 3.0) * 0.22;
}
void main() {
  if (v_look.w <= 0.004) discard;
  vec2 on = v_on.xy;
  // The lip tears off in drops and strings, not along a line.
  float tip = abs(v_row.x - ${f(FROM[2])});
  float thrown = smoothstep(0.1, 0.7, v_on.z) * (1.0 - smoothstep(${f(SHUT_S[0])}, ${f(SHUT_S[0] + 0.8)}, v_on.z));
  float torn = waveNoise(vec2(on.x * 1.7, v_on.z * 2.0)) * 0.5 + waveNoise(vec2(on.x * 6.0, on.y * 6.0 + u_time * 3.0)) * 0.5;
  float whole = smoothstep(-0.2, 0.9, tip - 1.9 * thrown * smoothstep(0.35, 0.9, torn));
  whole = mix(1.0, whole, thrown);
  if (whole < 0.03) discard;
  vec3 view = normalize(v_rel);
  vec3 n0 = normalize(v_n);
  // Seen from inside the water: only its own green.
  float inside = smoothstep(0.02, 0.22, dot(view, n0));
  float distM = length(v_rel) / u_ppm;
  // Ripples lie on the sea and the wave runs in under them, so they are
  // drawn up its face.
  vec2 along = v_rel.xy / u_ppm - u_surfPlace.zw * v_row.y;
  // The sun through the lip and the top of the face.
  float back = 0.6 + 0.4 * max(dot(normalize(view.xy + 1e-4), normalize(SUN.xy)), 0.0);
  float vein = 0.86 + 0.28 * waveNoise(vec2(on.x * 0.9, on.y * 0.22 + u_time * 0.8));
  float thin = clamp(v_look.y * back * vein, 0.0, 0.92);
  vec4 water = waterFace(u_waterTint, v_rel, 0.0, along, n0, thin, v_look.z);
  // Water drawn up a face shows fine lines.
  float line_ = waveNoise(vec2(on.x * 2.1, on.y * 0.10 + u_time * 0.5)) * 0.6 + waveNoise(vec2(on.x * 6.5, on.y * 0.28 + u_time)) * 0.4;
  water.rgb *= 1.0 + (line_ - 0.5) * 0.42 * smoothstep(0.1, 0.7, 1.0 - n0.z) * exp(-distM / 60.0);
  vec3 c = mix(water.rgb, vec3(0.045, 0.23, 0.23), inside);
  // Foam: solid where the wave has broken, lace as it thins.
  vec2 g = on * 0.9 + vec2(0.0, v_on.z > ${f(SHUT_S[0])} ? u_time * 1.2 : u_time * 0.5);
  float lace = foamLace(g);
  float foam = smoothstep(0.46, 0.96, v_look.x * 0.95 + lace * 0.62 * smoothstep(0.0, 0.25, v_look.x));
  // Lit as the lumps it is made of.
  float lump = (foamLace(g + vec2(0.16, 0.22)) - lace) * exp(-distM / 45.0);
  vec3 white = vec3(0.95, 0.98, 1.0) * clamp(0.80 + 0.26 * (dot(dot(view, n0) > 0.0 ? -n0 : n0, SUN) - 0.4) - 0.8 * lump, 0.5, 1.1) * (1.0 - 0.3 * v_look.z);
  c = mix(c, white, foam);
  c = mix(c, WASH, u_dim);
  c = mix(c, HAZE, hazeAmount(distM));
  gl_FragColor = vec4(c, v_look.w * water.a * whole);
}
`;

// Spray torn off the lip, and the splash where it lands. Each drop's whole
// flight is worked out here from its number.
const DROPS = 900;
export const DROP_VERT = `
attribute vec4 a_drop; // side, and three random numbers
${SURF_POINT}
${CAMERA}
uniform float u_px;
varying float v_a;
float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  v_a = 0.0;
  float life = 0.9 + 0.9 * a_drop.w;
  float turn = u_surfWave.x / life + a_drop.y;
  float age = fract(turn) * life;
  float round_ = floor(turn);
  float born = u_surfWave.x - age;
  if (born < 0.0) return;
  float pick = rnd(vec2(round_, a_drop.z * 91.7));
  bool splash = a_drop.w > 0.45;
  // Where on the crest it left, counted from the lip at that moment.
  float T = splash ? ${f(FALL_S)} + pick * 2.6 : pick * 1.6;
  float s = born * u_surfWave.w - T * u_surfSlow * u_surfWave.w;
  if (s < 0.0) return;
  float h = surfHeight(s);
  if (h < 0.6) return;
  float a = rnd(vec2(a_drop.z, round_ + 3.1));
  float b = rnd(vec2(a_drop.y, round_ + 7.7));
  float big = sqrt(h / ${f(REF_H)});
  vec2 from = splash ? vec2(${f(REACH)} * h, 0.0) : surfShape(${f(FROM[1] + 1)} + ${f(PART[1] * 0.5)} * a, T) * h;
  // The offshore wind blows it back over the wave.
  vec2 v = splash ? vec2(1.5 + 4.0 * a, 2.0 + 5.0 * b) * big : vec2(-1.0 - 3.0 * a, 1.2 + 2.2 * b) * big;
  float drag = splash ? 1.0 : 0.6;
  vec2 at = from + v * age - vec2(0.0, 0.5 * 9.81 * drag * age * age);
  if (at.y < 0.0) return;
  vec3 m = surfWorld(a_drop.x, s, at.x + (splash ? -u_surfWave.z * age * 0.35 : 0.0), at.y);
  vec3 d = vec3(m.xy * u_ppm + u_surfPlace.xy, m.z * u_ppm - u_eyeZ);
  gl_Position = eyeSee(d);
  float vd = max(gl_Position.w, 1.0);
  float size = (splash ? 0.16 : 0.10) * (0.6 + a) * (1.0 + 2.6 * age) * big;
  gl_PointSize = clamp(size * u_ppm * u_px / vd, 1.0, 60.0);
  v_a = (1.0 - age / life) * (splash ? 0.55 : 0.4) * smoothstep(0.6, 1.5, h);
}
`;
export const DROP_FRAG = `
precision mediump float;
varying float v_a;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = v_a * (1.0 - smoothstep(0.1, 1.0, d));
  if (a < 0.01) discard;
  gl_FragColor = vec4(0.95, 0.97, 0.99, a);
}
`;

const BROKEN = 66;
const AHEAD = 58;

/** The surf in the ground renderer's context. `link` builds a program. */
export function createSurfGpu(gl, link) {
  if (gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 5) return null;
  if (gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS) < 11) return null;
  const program = link(SURF_VERT, SURF_FRAG);
  const drops = link(DROP_VERT, DROP_FRAG);
  const t = surfTable();
  const shape = new Uint8Array(SURF_T * SURF_Q * 4);
  const look = new Uint8Array(SURF_T * SURF_Q * 4);
  const face = new Uint8Array(SURF_T * SURF_Q * 4);
  const word = (v, [lo, hi]) => Math.max(0, Math.min(65535, Math.round((v - lo) / (hi - lo) * 65535)));
  const byte = v => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let i = 0; i < SURF_T * SURF_Q; i++) {
    const u = word(t[i * 7], U_RANGE);
    const z = word(t[i * 7 + 1], Z_RANGE);
    shape.set([u >> 8, u & 255, z >> 8, z & 255], i * 4);
    const nu = word(t[i * 7 + 2], [-1, 1]);
    const nz = word(t[i * 7 + 3], [-1, 1]);
    face.set([nu >> 8, nu & 255, nz >> 8, nz & 255], i * 4);
    look.set([byte(t[i * 7 + 4]), byte(t[i * 7 + 5]), byte(t[i * 7 + 6]), 255], i * 4);
  }
  const texture = bytes => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SURF_Q, SURF_T, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    return tex;
  };
  const shapeTex = texture(shape);
  const lookTex = texture(look);
  const faceTex = texture(face);

  const cols = BROKEN + AHEAD + 1;
  const grid = new Float32Array(cols * SURF_Q * 2 * 3);
  const index = new Uint16Array((cols - 1) * (SURF_Q - 1) * 6 * 2);
  let g = 0;
  let o = 0;
  for (const side of [0, 1]) {
    for (let c = 0; c < cols; c++) {
      const e = c < BROKEN ? -(1 - c / BROKEN) : (c - BROKEN) / AHEAD;
      for (let q = 0; q < SURF_Q; q++) {
        grid[g++] = q;
        grid[g++] = e;
        grid[g++] = side ? 1 : -1;
      }
    }
    for (let c = 0; c < cols - 1; c++) {
      for (let q = 0; q < SURF_Q - 1; q++) {
        const a = (side * cols + c) * SURF_Q + q;
        const b = a + SURF_Q;
        index.set([a, b, a + 1, a + 1, b, b + 1], o);
        o += 6;
      }
    }
  }
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const cloud = new Float32Array(DROPS * 4);
  for (let i = 0; i < DROPS; i++) cloud.set([i % 2 ? 1 : -1, rnd(), rnd(), rnd()], i * 4);
  const buffer = (kind, data) => {
    const b = gl.createBuffer();
    gl.bindBuffer(kind, b);
    gl.bufferData(kind, data, gl.STATIC_DRAW);
    return b;
  };
  const gridBuf = buffer(gl.ARRAY_BUFFER, grid);
  const indexBuf = buffer(gl.ELEMENT_ARRAY_BUFFER, index);
  const dropBuf = buffer(gl.ARRAY_BUFFER, cloud);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);

  return {
    /**
     * `surf`: { place (placeSurf), waves (surfWaves), time }. `view(p)` sets the
     * camera on a program and `surface(p)` the look of the sea round it
     * (chaseGround.js). Uses texture units from `unit`, three of them.
     */
    draw(surf, camera, view, surface, unit) {
      const { place, waves } = surf;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, shapeTex);
      gl.activeTexture(gl.TEXTURE0 + unit + 1);
      gl.bindTexture(gl.TEXTURE_2D, lookTex);
      gl.activeTexture(gl.TEXTURE0 + unit + 2);
      gl.bindTexture(gl.TEXTURE_2D, faceTex);
      gl.activeTexture(gl.TEXTURE0);
      const common = p => {
        view(p);
        const loc = name => uniformLoc(gl, p, name);
        gl.uniform1i(loc('u_surfShape'), unit);
        gl.uniform1i(loc('u_surfLook'), unit + 1);
        gl.uniform1i(loc('u_surfFace'), unit + 2);
        gl.uniform1f(loc('u_ppm'), place.ppm);
        gl.uniform1f(loc('u_surfSlow'), place.slow);
        gl.uniform4f(loc('u_surfPlace'), place.x - camera.eyeX, place.y - camera.eyeY, place.dx, place.dy);
        return loc;
      };
      const wave = (loc, w) => gl.uniform4f(loc('u_surfWave'), w.t, w.h, place.speed, place.peel);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      let loc = common(program);
      surface(program);
      gl.uniform1f(loc('u_time'), surf.time % 1000);
      gl.bindBuffer(gl.ARRAY_BUFFER, gridBuf);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuf);
      const a = attribLoc(gl, program, 'a_surf');
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 0, 0);
      for (const w of waves) {
        wave(loc, w);
        gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0);
      }
      gl.disableVertexAttribArray(a);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
      gl.depthMask(false);
      loc = common(drops);
      gl.uniform1f(loc('u_px'), camera.f);
      gl.bindBuffer(gl.ARRAY_BUFFER, dropBuf);
      const d = attribLoc(gl, drops, 'a_drop');
      gl.enableVertexAttribArray(d);
      gl.vertexAttribPointer(d, 4, gl.FLOAT, false, 0, 0);
      for (const w of waves) {
        if (w.t < 0) continue;
        wave(loc, w);
        gl.drawArrays(gl.POINTS, 0, DROPS);
      }
      gl.disableVertexAttribArray(d);
      gl.depthMask(true);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
    }
  };
}
