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
// the square root of its height. It also breaks further out, in deeper water,
// runs in faster and comes less often (placeSurf).
//
// The foam moves as the water does (SURF_FRAG). It is born on the lip and
// falls with it, is drawn up the wall with the water of the trough, tumbles
// down the rolling front, and stays where it is behind the wave.
////////////////////////////////////////////////////////////

import { attribLoc, uniformLoc } from './glLocations.js';
import { AIR_GLSL, SKY_GLSL } from './chaseAir.js';
import { WAVE_GLSL } from './chaseWaves.js';
import { WATER_GLSL } from './chaseWater.js';
import { SWELL_GLSL } from './swell.js';
import { foamTexture } from './foam.js';
import { SURF_BEND_M as BEND_M, SURF_ROUND_M as ROUND_M } from './shoreBreak.js';
import { underSurfFrag } from './underwater.js';

/**
 * Surf spots. `peak` is where the wave first breaks, metres east and south of
 * the place; `fromDeg` is where it comes from; `runM` how far in it breaks.
 * `shape` is its section (SHAPES). `inM` is how much further in than its peak a
 * low wave may break, as a share of `runM`; `shiftM` how far to the side the peak
 * wanders from wave to wave; `sideM` where the crest begins to drop on both
 * sides and where it is gone; `reef` whether the bottom shows. `heightM` is the
 * size those numbers are for, `usualM` the size the sim runs it at, if another.
 * `sand` is the colour of its beach, if not the usual (shoreBreak.js).
 */
export const SURF_SPOTS = [{
  name: 'Supertubos', lat: 39.3435, lng: -9.366,
  peak: { east: 29, south: 92 }, fromDeg: 246,
  heightM: 3.2, usualM: 4, everyS: 14, runM: 175, swell: { heightM: 0.5, periodS: 7, fromDeg: 246 },
  shape: 'tube', inM: 0, shiftM: 0, sideM: [150, 290], reef: true, waitSide: 1, waitLookDeg: 32
}, {
  // Off the beach north of the lighthouse. The canyon turns part of the swell
  // in from the south-west, and where it crosses the rest a peak stands up.
  name: 'Praia do Norte', lat: 39.6065, lng: -9.0895,
  peak: { east: -258, south: -168 }, fromDeg: 285,
  sand: [0.783, 0.70, 0.58], heightM: 15, everyS: 14, runM: 608, swell: { heightM: 2.2, periodS: 12, fromDeg: 290 },
  shape: 'peak', inM: 0.6, shiftM: 70, sideM: [15, 260], reef: false, waitSide: -1, waitLookDeg: 42
}];

/** How high a spot's biggest waves are unless the player asks for another height. */
export const surfUsualM = spot => spot.usualM || spot.heightM;

/**
 * The two kinds of wave. A tube stands up hollow and throws its lip clear. A
 * peak is a hill of water: a long face, steep only near the top, where the
 * crest falls on it and runs down it as an avalanche of white water.
 * `face` and `back` are how long the two sides are, flat and steep; `p1` and
 * `p2` bend the face; the lip lands `reach` out and `drop` down.
 */
export const SHAPES = {
  tube: { face: [5.5, 1.05], back: [4.2, 2.5], deep: 0.16, p1: [-0.62, 0.52], p2: 0, reach: 1.28, drop: null, spill: 0 },
  peak: { face: [5.5, 1.95], back: [4.6, 3.2], deep: 0.12, p1: [0.22, 0.5], p2: 1.0, reach: 0.46, drop: 0.55, spill: 1 }
};

const REF_H = 3.2;
// At REF_H: how fast the wave comes in, and how fast it peels, m/s.
const SPEED = 7;
const PEEL = 5.5;
export const SURF_LIMITS = [1, 30];

// The rows of a section: back, lip, under the lip, wall, front.
const PART = [22, 14, 13, 28, 22];
export const SURF_Q = PART.reduce((a, b) => a + b, 1);
const FROM = PART.map((_, i) => PART.slice(0, i).reduce((a, b) => a + b, 0));
export const SURF_T = 256;
const T0 = -12;
const T_STEP = 0.1;
// The lip lands this long after it throws.
const FALL_S = 0.87;
// The tube closes between these.
const SHUT_S = [2.5, 4.1];
// Out at sea a wave rises over this long, and by the beach it lies down over
// this far.
const COME_S = 20;
const LAY_M = 42;
// How far ahead of the crest rolling white water reaches.
const FRONT = 1.15;
// A wave is looked for this many heights behind and ahead of its crest. The
// section is level with the sea at both ends, or a big wave ends in a step.
const NEAR_U = [-9, 8];
// A board gets on a wave between these, on the level water at its ends, and
// off again at SURF_OFF, so neither moves it.
export const SURF_ON = [-8.8, 7.6];
export const SURF_OFF = [-8.9, 7.9];
const U_RANGE = [-10, 14];
const Z_RANGE = [-0.4, 1.4];

const smooth = (lo, hi, v) => {
  const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

/** The section `T` seconds after the lip throws: per row u, z, foam, thin, dark. */
function section(T, form) {
  const { reach: REACH, spill } = form;
  const steep = smooth(-7, 0.1, T);
  const top = 0.62 + 0.38 * smooth(-12, -1, T);
  const deep = mix(0.04, form.deep, steep);
  const face = mix(form.face[0], form.face[1], Math.pow(steep, 0.8));
  const flung = Math.max(0, Math.min(1, T / FALL_S));
  const lip = smooth(0, 0.35, T);
  const shut = smooth(SHUT_S[0], SHUT_S[1], T);
  // It is white all through before it has quite shut.
  const froth = smooth(SHUT_S[0] - 0.5, SHUT_S[0] + 0.45, T);
  const back = mix(form.back[0], form.back[1], steep);
  const landed = smooth(FALL_S * 0.9, FALL_S * 1.5, T);
  const burst = smooth(FALL_S * 0.95, FALL_S * 1.35, T) * mix(0.27, 0.17, smooth(FALL_S * 1.3, 2.5, T));
  const rootZ = top - 0.17 * lip;
  const p1 = [mix(0.42 * face, form.p1[0], steep), mix(top, top * form.p1[1], steep)];
  const p2 = [mix(0.55 * face, form.p2, steep), -deep];
  const drop = form.drop ?? top + deep;
  // How far down the face the avalanche has come, as a share of the way.
  const slid = mix(0.25, 1.35, smooth(FALL_S * 0.7, SHUT_S[0] + 0.3, T));
  const avalanche = spill * smooth(FALL_S * 0.6, FALL_S * 1.2, T);
  // Until it throws, the lip's rows all lie on the crest, and the light there
  // has to be the same from the back over to the face. Any less in them drew a
  // dark thread along the whole crest.
  const glow = 0.8 * (0.33 + 0.67 * steep);
  const out = [];
  const jet = tau => [REACH * tau, top - drop * tau * tau];
  // White water lies only where the wave has been since it broke. It moves
  // about 2.2 of its own heights a second.
  const been = 2.2 * (T - FALL_S);
  const reached = u => 1 - smooth(been - 1.2, been + 0.4, -u);
  const boreH = mix(0.66, 0.34, smooth(4, 12, T));
  const add = (u, z, foam, thin, dark, angle, backU) => {
    // What is left once the tube has shut: a rolling heap of white water,
    // its front a slope that runs out flat, with no ledge at its foot.
    const down = angle / (Math.PI / 2);
    const bu = backU != null ? backU : FRONT * down;
    const bz = backU != null ? (backU < 0 ? boreH * Math.exp(-((backU / 3) ** 2)) : 0) : boreH * (0.5 + 0.5 * Math.cos(Math.PI * down)) ** 0.85;
    const heap = backU != null ? (backU < 0 ? (0.35 + 0.65 * Math.exp(-((backU / 2.2) ** 2))) * reached(backU) : Math.max(0, 1 - (backU - FRONT) * 1.2)) : 1;
    out.push({
      u: mix(u, bu, shut), z: mix(z, bz, shut),
      foam: Math.max(0, Math.min(1, mix(foam, heap, froth))),
      thin: thin * (1 - shut), dark: dark * (1 - froth)
    });
  };
  for (let i = 0; i < PART[0]; i++) {
    const p = 1 - i / PART[0];
    const u = NEAR_U[0] * Math.pow(p, 1.7);
    // Where it has broken, the water behind stays white for a while.
    const left = landed * 0.75 * Math.exp(u / 4) * smooth(0, -0.6, u) * reached(u);
    // Where the crest topples it is white right over the top.
    const over = 0.95 * avalanche * smooth(-0.75, -0.1, u);
    add(u, top * Math.exp(-((u / back) ** 2)) * smooth(NEAR_U[0], NEAR_U[0] + 3.5, u), Math.max(left, over), mix(glow, (0.3 + 0.7 * steep) * 0.7, lip) * Math.exp(-((u / 0.9) ** 2)), 0, 0, u);
  }
  for (let i = 0; i < PART[1]; i++) {
    const f = i / PART[1];
    const [u, z] = jet(f * flung);
    add(u, z, Math.max(lip * smooth(0, 0.85, f) * 0.8, 0.95 * avalanche), mix(glow, steep * (0.5 + 0.5 * f), lip), 0, f * Math.PI / 4);
  }
  for (let i = 0; i < PART[2]; i++) {
    const f = 1 - i / PART[2];
    const tau = f * flung;
    const [u, z] = jet(tau);
    const len = Math.hypot(REACH, 2 * drop * tau);
    const thick = 0.17 * lip * Math.pow(1 - f, 0.7);
    add(u - 2 * drop * tau / len * thick, z - REACH / len * thick, Math.max(lip * smooth(0.6, 1, f) * 0.7, 0.95 * avalanche),
      mix(glow, steep * (0.55 + 0.4 * f), lip), lip * 0.35 * (1 - f), Math.PI * (1 / 4 + 0.14 * (1 - f)));
  }
  for (let i = 0; i < PART[3]; i++) {
    const t = i / PART[3];
    const a = (1 - t) ** 3;
    const b = 3 * (1 - t) ** 2 * t;
    const c = 3 * (1 - t) * t * t;
    const d = t ** 3;
    // The avalanche lies on the face, thickest at its front.
    const under = avalanche * smooth(0, 0.14, slid - t);
    const pile = under * smooth(0, 0.2, t) * (0.07 + 0.13 * Math.exp(-(((slid - t - 0.12) / 0.16) ** 2)));
    add(b * p1[0] + c * p2[0] + d * face + 0.7 * pile, a * rootZ + b * p1[1] + c * p2[1] - d * deep + 0.7 * pile,
      Math.max(landed * 0.5 * smooth(0.45, 1, t) * (1 - spill), 0.95 * under), mix(glow, (0.35 + 0.65 * steep) * 0.9, lip) * Math.exp(-t * 1.7), flung * mix(0.6, 0.15, spill) * Math.sin(Math.PI * Math.min(1, t + 0.15)),
      Math.PI * (0.39 + 0.11 * t));
  }
  for (let i = 0; i <= PART[4]; i++) {
    const f = i / PART[4];
    const run = 6 * Math.pow(f, 1.6);
    const u = face + run;
    // Where the lip lands the water goes up in a heap and is pushed ahead.
    const out_ = u - REACH - 0.2 - 0.35 * smooth(FALL_S, 2.6, T);
    const ran = avalanche * smooth(0, 0.14, slid - 1 - run * 0.4);
    const heap = (1 - spill) * burst * Math.exp(-((out_ / (out_ < 0 ? 0.24 : 0.36)) ** 2)) + 0.14 * ran;
    const hit = Math.max((1 - spill) * landed * Math.exp(-((out_ / (out_ < 0 ? 0.45 : 0.75)) ** 2)), 0.95 * ran);
    add(u, -deep * (1 - smooth(0, Math.min(5, NEAR_U[1] - 0.7 - face), run)) + heap, hit, 0, flung * 0.35 * (1 - spill) * smooth(REACH, face, u), 0, FRONT + run);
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

const tables = {};

/** A shape's wave for every tenth of a second: Float32 u, z, nu, nz, foam, light through, shadow a row. */
export function surfTable(shape = 'tube') {
  if (tables[shape]) return tables[shape];
  const data = new Float32Array(SURF_T * SURF_Q * 7);
  for (let k = 0; k < SURF_T; k++) {
    const s = section(T0 + k * T_STEP, SHAPES[shape]);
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
  tables[shape] = data;
  return data;
}

const at = (table, k, q, i) => table[(k * SURF_Q + q) * 7 + i];

/** The spot near a place, or null. */
export function surfSpotNear(lat, lng) {
  return SURF_SPOTS.find(s => Math.hypot((s.lat - lat) * 111320, (s.lng - lng) * 111320 * Math.cos(lat * Math.PI / 180)) < 600) || null;
}

const heightHere = h => Math.max(SURF_LIMITS[0], Math.min(SURF_LIMITS[1], h));

/** How much further out than its usual peak a wave this high breaks: metres east and south. */
export function surfOut(spot, heightM = spot.heightM) {
  const a = spot.fromDeg * Math.PI / 180;
  const m = spot.runM * Math.max(-spot.inM, Math.sqrt(heightHere(heightM) / spot.heightM) - 1);
  return { m, east: Math.sin(a) * m, south: -Math.cos(a) * m };
}

/** The open sea that goes with waves this high: longer and higher with them. */
export function surfSea(spot, heightM = spot.heightM) {
  const k = heightHere(heightM) / spot.heightM;
  return { ...spot.swell, heightM: spot.swell.heightM * k ** 0.8, periodS: spot.swell.periodS * k ** 0.3 };
}

/** A spot laid on a course: `origin` its place in world px. */
export function placeSurf(spot, origin, ppm, heightM = spot.heightM) {
  surfTable(spot.shape);
  const a = spot.fromDeg * Math.PI / 180;
  const h = heightHere(heightM);
  const slow = Math.sqrt(h / REF_H);
  const out = surfOut(spot, h);
  const speed = SPEED * slow;
  // It lies down over the last metres to the beach.
  const layM = LAY_M * Math.max(1, slow);
  const runM = out.m + spot.runM + LAY_M - layM;
  return {
    spot, ppm, heightM: h, slow,
    sand: spot.sand, shape: spot.shape, reach: SHAPES[spot.shape].reach, spill: SHAPES[spot.shape].spill,
    side: spot.sideM, shiftM: spot.shiftM * Math.sqrt(h / spot.heightM),
    // How much longer the crest is, and how gently it bends.
    wide: 1 + 0.8 * Math.max(0, slow - 1),
    x: origin.x + (spot.peak.east + out.east) * ppm, y: origin.y + (spot.peak.south + out.south) * ppm,
    dx: -Math.sin(a), dy: Math.cos(a),
    speed, peel: PEEL * slow, runM, layS: layM / speed,
    comeS: COME_S * Math.max(1, slow),
    everyS: spot.everyS * Math.max(1, h / REF_H) ** 0.3
  };
}

// Where the rider waits: this many wave heights out to sea from where the lip
// first throws, and to the side of the peak, clear of the furthest one. Every
// wave passes there about five seconds before it would break (at REF_H).
const WAIT_BACK = 4;
const WAIT_SIDE = 8;

/**
 * The start behind the break, in world px, and the heading there: along the
 * crest at the peak, turned `waitLookDeg` in to the beach. At Nazaré that has
 * the fort in the picture too.
 */
export function surfLineup(p) {
  const back = WAIT_BACK * p.heightM * p.ppm;
  const side = p.spot.waitSide * (WAIT_SIDE * p.heightM + p.shiftM) * p.ppm;
  const look = p.spot.waitLookDeg * Math.PI / 180;
  const c = Math.cos(look) * p.spot.waitSide;
  const s = Math.sin(look);
  return {
    x: p.x - p.dx * back - p.dy * side,
    y: p.y - p.dy * back + p.dx * side,
    heading: Math.atan2(p.dy * s - p.dx * c, p.dx * s + p.dy * c)
  };
}

// How high the crest stands in a table's row, in wave heights.
const crests = {};
function crestOf(shape, T) {
  const table = surfTable(shape);
  crests[shape] ??= Float32Array.from({ length: SURF_T }, (_, k) => {
    let z = 0;
    for (let q = 0; q < SURF_Q; q++) z = Math.max(z, at(table, k, q, 1));
    return z;
  });
  const k = Math.max(0, Math.min(SURF_T - 1.001, (T - T0) / T_STEP));
  const f = k % 1;
  return crests[shape][Math.floor(k)] * (1 - f) + crests[shape][Math.floor(k) + 1] * f;
}

/**
 * How high a wave stands now, metres, at the highest place along its crest. It
 * grows on the way in, is whole where the lip throws, and shrinks as the white
 * water spreads and the wave lies down.
 */
export function surfHeight(p, w) {
  let most = 0;
  const end = p.side[1] * p.wide;
  for (let k = 0; k <= 120; k++) {
    const s = end * k / 120;
    const T = (w.t - crestS(s, ROUND_M * p.wide) / p.peel) / p.slow;
    most = Math.max(most, w.h * (1 - smooth(p.side[0], p.side[1], s / p.wide)) * crestOf(p.shape, T));
  }
  return most;
}

/**
 * Which wave is the next to reach a point in world px. It may be too far out to
 * have risen yet, and so not be among surfWaves.
 */
export function surfNext(p, time, x, y) {
  const here = onBreak(p, x, y);
  for (let i = Math.floor((time - here.along / p.speed) / p.everyS) - 3; ; i++) {
    const side = Math.abs(here.across - surfShift(p, i));
    const crest = p.speed * (time - surfStart(p, i)) - side * side / (2 * BEND_M * p.wide);
    if (crest < here.along) return i;
  }
}

const noise = v => { const n = Math.sin(v * 127.1) * 43758.5453; return n - Math.floor(n); };

/**
 * When wave `i` throws, seconds. The sea is no clock: a wave comes up to 15% of
 * the time between two early or late, but never so near the last that they overlap.
 */
export function surfStart(p, i) {
  const room = 1 - 17.5 * p.heightM / (p.everyS * p.speed);
  return (i + Math.max(0, Math.min(0.15, room / 2)) * (2 * noise(i * 3.17 + 0.6) - 1)) * p.everyS;
}

/** How far to the side of the usual one a wave's peak stands, metres along the crest. */
export const surfShift = (p, i) => p.shiftM * (2 * noise(i * 5.77 + 2.3) - 1);

/**
 * Waves come in sets: the first is the smallest, the third and fourth are the
 * biggest (Antti, 24 December 2026). The shares are what such sets average in
 * simulated ocean swell (random waves with a swell's spectrum): 57, 75, 90, 90
 * and 71% of the biggest, and about 40% between the sets. The real sea waits some
 * ten waves for the next set; here one low wave is the lull.
 */
const SET = [0.57, 0.75, 0.92, 1, 0.71, 0.4];
export const SURF_SET = SET.length;

/** How big wave `i` is, as a share of the biggest of its set. */
export function surfShare(i) {
  const set = Math.floor(i / SET.length);
  let k = i - set * SET.length;
  // The third is the biggest as often as the fourth.
  if ((k === 2 || k === 3) && noise(set * 4.13 + 1.7) < 0.5) k = 5 - k;
  return SET[k] === 1 ? 1 : SET[k] * (1 + 0.05 * (2 * noise(i * 2.71 + 0.9) - 1));
}

/** The waves on the water now: seconds since each one broke, its height, and where its peak is. */
export function surfWaves(p, time) {
  const out = [];
  const endS = p.runM / p.speed;
  const last = endS + p.layS;
  // Each comes a little before or after its turn (surfStart), so look one further.
  for (let i = Math.ceil((time - last) / p.everyS) - 1; (i - 1) * p.everyS - time < p.comeS; i++) {
    const t = time - surfStart(p, i);
    if (t > last || t <= -p.comeS) continue;
    const full = p.heightM * surfShare(i);
    const h = full * smooth(-p.comeS, -0.15 * p.comeS, t) * (1 - smooth(endS, last, t));
    if (h > 0.05) out.push({ i, t, h, full, off: surfShift(p, i) });
  }
  return out;
}

/** The same waves and those of the last `extraS` seconds that have died, oldest first: what they left is still there. */
export function surfPast(p, time, extraS) {
  const out = [];
  const last = p.runM / p.speed + p.layS + extraS;
  for (let i = Math.ceil((time - last) / p.everyS) - 1; (i - 1) * p.everyS < time; i++) {
    const t = time - surfStart(p, i);
    if (t > 0 && t <= last) out.push({ i, t, full: p.heightM * surfShare(i), off: surfShift(p, i) });
  }
  return out;
}

/** Metres a second, for everything heard from a wave. */
export const SOUND_MS = 343;
// A heavy section is where the crest's lumps (crestJitter) make a wide piece of
// lip land nearly at once. Looked for in steps of LIP_STEP, landing within LIP_WIN.
// The lumps come at even distances, so when to listen for one is left to chance.
const LIP_STEP = 0.25;
const LIP_WIN = 0.35;

/**
 * The crashes of one wave's lip as it breaks along the crest, in time order:
 * { t, s, way, part }, seconds after it throws and metres to the side of the
 * peak. The first, at the peak, has part 1. Worked out once per wave.
 *
 * What follows it comes at random moments. A small wave has one or two more,
 * each softer than the last; a big one goes on pounding (Antti, 23 December 2026).
 */
export function lipSections(p, i) {
  p.lips ??= new Map();
  const known = p.lips.get(i);
  if (known) return known;
  const first = FALL_S * p.slow;
  const out = [{ t: first, s: 0, way: 1, part: 1 }];
  const step = LIP_STEP * p.slow * p.slow;
  const win = LIP_WIN * p.slow / 2;
  const n = Math.floor(p.side[1] * 0.9 * p.wide / step);
  const sides = [-1, 1].map(way => {
    const land = Float32Array.from({ length: n }, (_, k) =>
      crestS(k * step, ROUND_M * p.wide) / p.peel + first - crestJitter(k * step, way, { i }, p.slow) * p.slow);
    const wide = Array.from(land, (t, k) => {
      let c = 0;
      for (let j = Math.max(0, k - 20); j < Math.min(n, k + 20); j++) if (Math.abs(land[j] - t) < win) c++;
      return c;
    });
    return { way, land, wide };
  });
  // 0 for a 1 m wave, 1 from 8 m.
  const big = Math.max(0, Math.min(1, Math.log(p.heightM * surfShare(i)) / Math.log(8)));
  const until = Math.min(p.runM / p.speed, 18 * Math.sqrt(p.slow));
  const from = first + 1.2 * Math.sqrt(p.slow);
  const mean = (until - from) / (1 + 4.5 * big);
  const keep = mix(0.5, 1, big);
  const dice = k => noise(i * 7.31 + k * 1.913 + 0.4);
  let t = from;
  let last = 1;
  for (let k = 1; k < 40; k++) {
    // Now two close together, now a long pause.
    t += mean * Math.min(3, 0.2 + 0.8 * -Math.log(1 - 0.98 * dice(4 * k)));
    if (t > until) break;
    const side = sides[dice(4 * k + 1) < 0.5 ? 0 : 1];
    // The widest piece of lip that lands about then.
    let at = -1;
    for (let j = 1; j < n; j++) {
      if (Math.abs(side.land[j] - t) < 0.5 * p.slow && (at < 0 || side.wide[j] > side.wide[at])) at = j;
    }
    if (at < 0 || out.some(o => Math.abs(o.t - side.land[at]) < 0.4)) continue;
    let part = mix(0.6, 0.3 + 0.55 * dice(4 * k + 2), big) * keep ** k;
    if (big < 0.7) part = Math.min(part, 0.9 * last);
    if (part < 0.06) break;
    last = part;
    out.push({ t: side.land[at], s: at * step, way: side.way, part });
  }
  out.sort((a, b) => a.t - b.t);
  if (p.lips.size > 12) p.lips.delete(p.lips.keys().next().value);
  p.lips.set(i, out);
  return out;
}

/**
 * Where and when lips hit the water between two times: { t, x, y, h, part },
 * world px and the wave's height there. `REACH` heights out from the crest.
 */
export function surfLandings(p, from, to) {
  const out = [];
  const longest = p.runM / p.speed + p.layS;
  for (let i = Math.floor((from - longest) / p.everyS) - 1; (i - 1) * p.everyS <= to; i++) {
    for (const lip of lipSections(p, i)) {
      const t = surfStart(p, i) + lip.t;
      if (t <= from || t > to) continue;
      const w = surfWaves(p, t).find(v => v.i === i);
      if (!w) continue;
      const h = w.h * (1 - smooth(p.side[0], p.side[1], lip.s / p.wide));
      if (h < 0.3) continue;
      const along = p.speed * lip.t - lip.s * lip.s / (2 * BEND_M * p.wide) + p.reach * h;
      const across = lip.s * lip.way + w.off;
      out.push({ t, x: p.x + (p.dx * along - p.dy * across) * p.ppm, y: p.y + (p.dy * along + p.dx * across) * p.ppm, h, part: lip.part });
    }
  }
  return out;
}

// White water sounds from about this many wave heights in front of the crest.
const FOAM_AHEAD = 2;

// Where a point is seen from a break: metres along the way the waves run, and
// metres to the side of the peak.
function onBreak(p, x, y) {
  const rx = (x - p.x) / p.ppm;
  const ry = (y - p.y) / p.ppm;
  const across = ry * p.dx - rx * p.dy;
  return { along: rx * p.dx + ry * p.dy, across, side: Math.abs(across) };
}

// The same from one wave's own peak.
const beside = (ear, w) => (w.off ? { along: ear.along, across: ear.across - w.off, side: Math.abs(ear.across - w.off) } : ear);

/**
 * How much of a sound the waves keep from an ear `eyeM` above the water, 0..1.
 * It comes from the water `from` metres along. A wave with its crest in between
 * is a wall, unless the straight line from the ear passes over it or its end.
 */
function wallBetween(p, waves, from_, eyeM, from) {
  let most = 0;
  for (const w of waves) {
    const ear = beside(from_, w);
    const h = w.h * (1 - smooth(p.side[0], p.side[1], ear.side / p.wide));
    if (h < 0.3) continue;
    const crest = p.speed * w.t - ear.side * ear.side / (2 * BEND_M * p.wide);
    // How far the crest is in between, from the ear and from the sound.
    const way = from > ear.along ? 1 : -1;
    const near = (crest - ear.along) * way;
    const rest = (from - crest) * way;
    if (near <= 0 || rest <= 0) continue;
    const over = eyeM + (0.3 * h - eyeM) * near / (near + rest);
    most = Math.max(most, smooth(0, 1.5 * h, near) * smooth(0, h, rest) * (1 - smooth(0.5 * h, 1.1 * h, over)) * smooth(0.3, 1.5, h));
  }
  return most;
}

/**
 * The breaking waves as an ear hears them: `level` 0..1, `dull` 0..1 for how much
 * of that comes through a wave, and `lee` 0..1, how far the waves shut out the
 * beach. White water runs in front of its wave, so behind one it is quiet.
 *
 * Nothing is heard before the lip lands. From then on it lands further and further
 * along the crest, a barrage from both ends of the white water, which surges with
 * each heavy section (lipSections) and fizzles out as the wave lies down. The foam
 * in between rolls on more quietly. All of it is late by the way to the ear.
 */
export function surfHeard(p, waves, x, y, eyeM) {
  const here = onBreak(p, x, y);
  const reach = 10 * Math.max(1, p.slow) ** 1.5;
  const near = farM => Math.min(1, reach / Math.max(1, farM)) ** 0.9;
  let level = 0;
  let dull = 0;
  for (const w of waves) {
    if (w.t <= FALL_S * p.slow) continue;
    const ear = beside(here, w);
    const crest = p.speed * w.t - ear.side * ear.side / (2 * BEND_M * p.wide);
    const off = ear.along - crest;
    const foamFar = Math.hypot(off, Math.max(0, ear.side - w.t * p.peel), eyeM);
    const t = w.t - foamFar / SOUND_MS - FALL_S * p.slow;
    if (t <= 0) continue;
    const foam = 0.45 * smooth(0, 2 * p.slow, t) * near(foamFar);
    let surge = 0;
    for (const lip of lipSections(p, w.i)) {
      const ago = t + FALL_S * p.slow - lip.t;
      if (ago < 0) break;
      surge += lip.part * Math.min(1, ago / 0.15) * Math.exp(-ago / (0.9 * Math.sqrt(p.slow)));
    }
    let lip = 0;
    for (const way of [-1, 1]) {
      const s = Math.min(t * p.peel, p.side[1] * p.wide);
      const still = 1 - smooth(p.side[0], p.side[1], s / p.wide);
      const bend = (ear.side * ear.side - s * s) / (2 * BEND_M * p.wide);
      lip = Math.max(lip, still * near(Math.hypot(off + bend, ear.across - way * s, eyeM)));
    }
    lip *= smooth(0, 0.4 * p.slow, t) * (0.45 + 0.44 * Math.min(1, surge));
    const wall = wallBetween(p, waves, here, eyeM, crest + FOAM_AHEAD * w.h);
    const own = Math.min(1, p.heightM / 3) * Math.min(1, w.h / (0.9 * p.heightM)) * Math.min(1, Math.hypot(foam, lip)) * (1 - 0.85 * wall);
    if (own > level) {
      level = own;
      dull = wall;
    }
  }
  return { level, dull, lee: wallBetween(p, waves, here, eyeM, p.runM + 20) };
}

/** How much a wave stands between an ear and a lip landing (surfLandings), 0..1. */
export function lipShut(p, hit, x, y, eyeM) {
  return wallBetween(p, surfWaves(p, hit.t), onBreak(p, x, y), eyeM, onBreak(p, hit.x, hit.y).along);
}

// The crest bends back on both sides of the peak. All three grow with the
// wave (`wide`).
const crestS = (s, r) => Math.sqrt(s * s + r * r) - r;

/**
 * A crest is never a line. The sea it has lifted is lumpy, so it is higher
 * here and lower there (crestRough, about -1..1) and throws a little early or
 * late (crestJitter, seconds). `slow` stretches the lumps with the wave, and
 * the fine ones fade away from the lip, where the mesh is too coarse for them.
 * CREST_GLSL is the same sums, so the board stays on the water that is drawn.
 */
const near = (s, w, slow) => Math.abs(s - Math.max(0, w.t) * PEEL * slow) / slow;
export function crestRough(s, side, w, slow) {
  const x = s / slow;
  const n = w.i * 1.37 % 6.2832 + side * 2.1;
  const d = near(s, w, slow);
  return Math.min(1, x / 8) * (0.50 * Math.sin(x * 0.71 + n * 1.7 + 1.1 * Math.sin(x * 0.19 + n))
    + 0.32 * Math.sin(x * 1.93 + n * 2.9 + w.t * 1.1 + 0.8 * Math.sin(x * 0.53)) * (1 - smooth(22, 50, d))
    + 0.22 * Math.sin(x * 4.3 + n - w.t * 1.9 + 1.3 * Math.sin(x * 0.9)) * (1 - smooth(6, 16, d)));
}
export function crestJitter(s, side, w, slow) {
  // In step with the peeling, or a big lip would throw in blocks.
  const x = s / (slow * slow);
  const n = w.i * 1.37 % 6.2832 + side * 2.1;
  return Math.min(1, x / 8) * (0.13 * Math.sin(x * 0.67 + n * 2.3 + 0.9 * Math.sin(x * 0.23 + n)) + 0.05 * Math.sin(x * 1.71 + n * 1.1));
}
// Of the wave's height, and less so on a wave higher than this.
const ROUGH = 0.075;
const ROUGH_MOST_M = 4;
const ROUGH_MORE = 0.35;
const roughOf = h => Math.min(h, ROUGH_MOST_M + ROUGH_MORE * Math.max(0, h - ROUGH_MOST_M));
const roughHere = (z, T) => ROUGH * smooth(0.45, 0.95, z) * smooth(-9, -2, T);

const probe = { u: 0, z: 0 };

/** The water a board would be on, on one section: the lowest there is. */
function lowest(table, T, u) {
  const k = Math.max(0, Math.min(SURF_T - 1.001, (T - T0) / T_STEP));
  const k0 = Math.floor(k);
  const f = k - k0;
  const row = (q, i) => at(table, k0, q, i) * (1 - f) + at(table, k0 + 1, q, i) * f;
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
 *
 * `deep` is the wave as a wing under the surface feels it: the lumps on the
 * crest are too short to reach down there, so they are left out.
 */
export function surfAt(p, waves, x, y, out = {}, deep = false) {
  const rx = (x - p.x) / p.ppm;
  const ry = (y - p.y) / p.ppm;
  const along = rx * p.dx + ry * p.dy;
  const across = -rx * p.dy + ry * p.dx;
  const table = surfTable(p.shape);
  for (const w of waves) {
    const s = Math.abs(across - w.off);
    const way = across < w.off ? -1 : 1;
    if (s > p.side[1] * p.wide) continue;
    const round = crestS(s, ROUND_M * p.wide);
    const h = w.h * (1 - smooth(p.side[0], p.side[1], s / p.wide));
    if (h < 0.03) continue;
    const u = (along - p.speed * w.t + s * s / (2 * BEND_M * p.wide)) / h;
    if (u < NEAR_U[0] || u > NEAR_U[1]) continue;
    const even = (w.t - round / p.peel) / p.slow;
    // Only as it is about to throw: the wall before that is even.
    const T = even + crestJitter(s, way, w, p.slow) * smooth(-2.5, -0.3, even);
    const r = lowest(table, deep ? even : T, u);
    out.h = r.z * h + (deep ? 0 : crestRough(s, way, w, p.slow) * roughHere(r.z, T) * roughOf(h));
    out.foam = r.foam;
    out.T = T;
    out.u = u * h;
    out.waveM = h;
    out.i = w.i;
    const flung = Math.max(0, Math.min(1, T / FALL_S));
    out.cover = !p.spill && r.front && T > 0 && T < SHUT_S[1] && u < p.reach * flung ? Math.min(1, flung * 1.4) * (1 - smooth(SHUT_S[0], SHUT_S[1], T)) : 0;
    return out;
  }
  return null;
}

// --- The section as a road (waveRide.js) ---
// A board follows the surface itself, so its place is how far along the
// section it is, not how high the water is there: a wall that leans over has
// three heights at one spot. Distances run from the flat water in front back
// up the wall, under the lip and out to its tip, in wave heights, and equal
// `u` on the flat. The back and the top of the lip go by `u`.
export const SURF_CREST_Q = FROM[1];
export const SURF_TIP_Q = FROM[2];
const cutU = new Float32Array(SURF_Q);
const cutZ = new Float32Array(SURF_Q);
const cutA = new Float32Array(SURF_Q);
const cutF = new Float32Array(SURF_Q);
let cutT = NaN;
let cutOf = '';

/** The section of a shape at `T`, ready for roadAt and roadFrom. */
export function surfCut(T, shape = 'tube') {
  const table = surfTable(shape);
  const k = Math.max(0, Math.min(SURF_T - 1.001, (T - T0) / T_STEP));
  if (k !== cutT || shape !== cutOf) {
    cutT = k;
    cutOf = shape;
    const k0 = Math.floor(k);
    const f = k - k0;
    for (let q = SURF_Q - 1; q >= 0; q--) {
      cutU[q] = at(table, k0, q, 0) * (1 - f) + at(table, k0 + 1, q, 0) * f;
      cutZ[q] = at(table, k0, q, 1) * (1 - f) + at(table, k0 + 1, q, 1) * f;
      cutF[q] = at(table, k0, q, 4) * (1 - f) + at(table, k0 + 1, q, 4) * f;
      cutA[q] = q === SURF_Q - 1 ? cutU[q] : cutA[q + 1] - Math.hypot(cutU[q + 1] - cutU[q], cutZ[q + 1] - cutZ[q]);
    }
  }
  return { u: cutU, z: cutZ, a: cutA, foam: cutF };
}

/** Where the section is at distance `a`: u, z and foam. */
export function roadAt(cut, a, out = {}) {
  let lo = 0;
  let hi = SURF_Q - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cut.a[m] <= a) lo = m; else hi = m;
  }
  const t = Math.max(0, Math.min(1, (a - cut.a[lo]) / Math.max(1e-6, cut.a[hi] - cut.a[lo])));
  out.u = cut.u[lo] + (cut.u[hi] - cut.u[lo]) * t;
  out.z = cut.z[lo] + (cut.z[hi] - cut.z[lo]) * t;
  out.foam = cut.foam[lo] + (cut.foam[hi] - cut.foam[lo]) * t;
  // Past either end the water runs on level.
  if (a > cut.a[SURF_Q - 1]) out.u += a - cut.a[SURF_Q - 1];
  if (a < cut.a[0]) out.u += a - cut.a[0];
  return out;
}

/** The distance along the section of the water at `u`: the lowest, or from the `back` over the crest. */
export function roadFrom(cut, u, back = false) {
  if (!back) {
    // Past the end the water runs on level.
    if (u > cut.u[SURF_Q - 1]) return { a: cut.a[SURF_Q - 1] + u - cut.u[SURF_Q - 1], back: false };
    for (let q = SURF_Q - 1; q > SURF_TIP_Q; q--) {
      if (cut.u[q - 1] > cut.u[q]) break;
      if (u >= cut.u[q - 1]) {
        return { a: cut.a[q - 1] + (cut.a[q] - cut.a[q - 1]) * Math.min(1, (u - cut.u[q - 1]) / Math.max(1e-6, cut.u[q] - cut.u[q - 1])), back: false };
      }
    }
  }
  for (let q = 1; q <= SURF_TIP_Q; q++) {
    if (u <= cut.u[q]) {
      return { a: cut.a[q - 1] + (cut.a[q] - cut.a[q - 1]) * Math.max(0, Math.min(1, (u - cut.u[q - 1]) / Math.max(1e-6, cut.u[q] - cut.u[q - 1]))), back: true };
    }
  }
  return { a: cut.a[SURF_TIP_Q], back: true };
}

/** The wave a spot is on, and the numbers its section hangs on. Null off the waves. */
export function surfFrame(p, waves, x, y, index = null) {
  const rx = (x - p.x) / p.ppm;
  const ry = (y - p.y) / p.ppm;
  const along = rx * p.dx + ry * p.dy;
  const across = -rx * p.dy + ry * p.dx;
  for (const w of waves) {
    if (index != null && w.i !== index) continue;
    const fr = surfSlice(p, w, across);
    if (!fr || fr.h < 0.3) continue;
    fr.u = along - fr.crest;
    if (index == null && (fr.u < SURF_ON[0] * fr.h || fr.u > SURF_ON[1] * fr.h)) continue;
    return fr;
  }
  return null;
}

/** The underside of the lip over a spot, metres above still water. Null with open sky there. */
export function surfCeiling(p, waves, x, y) {
  if (p.spill) return null;
  const fr = surfFrame(p, waves, x, y);
  if (!fr || fr.T < 0.25 || fr.T > SHUT_S[1] - 0.6) return null;
  const cut = surfCut(fr.T, p.shape);
  const u = fr.u / fr.h;
  for (let q = SURF_TIP_Q; q < FROM[4]; q++) {
    if (u <= cut.u[q] && u >= cut.u[q + 1]) {
      const t = (cut.u[q] - u) / Math.max(1e-6, cut.u[q] - cut.u[q + 1]);
      return (cut.z[q] + (cut.z[q + 1] - cut.z[q]) * t) * fr.h;
    }
    if (cut.u[q + 1] > cut.u[q] && q > FROM[3]) break;
  }
  return null;
}

/**
 * How far a point at `zM` metres is under the surface of the wave it is at:
 * `depth` to the nearest water, below 0 in the air (under the lip too), `n` the
 * way out of the water there, on the map, and `up` how much water is straight
 * overhead. Null off the waves.
 */
export function surfDepth(p, waves, x, y, zM) {
  const fr = surfFrame(p, waves, x, y);
  if (!fr) return null;
  const cut = surfCut(fr.T, p.shape);
  const u = fr.u / fr.h;
  const z = zM / fr.h;
  let best = Infinity;
  let nu = 0;
  let nz = 1;
  let over = 0;
  let up = Infinity;
  for (let q = 1; q < SURF_Q; q++) {
    const u0 = cut.u[q - 1];
    const z0 = cut.z[q - 1];
    const du = cut.u[q] - u0;
    const dz = cut.z[q] - z0;
    if ((u0 <= u) !== (cut.u[q] <= u)) {
      const zAt = z0 + dz * (u - u0) / du;
      if (zAt > z) { over++; up = Math.min(up, zAt - z); }
    }
    const l2 = du * du + dz * dz;
    if (l2 < 1e-12) continue;
    const t = Math.max(0, Math.min(1, ((u - u0) * du + (z - z0) * dz) / l2));
    const d = Math.hypot(u - u0 - du * t, z - z0 - dz * t);
    if (d < best) {
      best = d;
      // The rows run from the back over the crest and down the front, so the
      // air is always on the same side of them.
      const l = Math.sqrt(l2);
      nu = -dz / l;
      nz = du / l;
    }
  }
  const wet = over % 2 === 1;
  return {
    depth: (wet ? 1 : -1) * best * fr.h, n: [p.dx * nu, p.dy * nu, nz],
    up: wet ? up * fr.h : 0, T: fr.T, waveM: fr.h, u: fr.u
  };
}

/** One wave's section `across` metres along its crest: T, height, and where its u starts. */
export function surfSlice(p, w, across) {
  const s = Math.abs(across - w.off);
  if (s > p.side[1] * p.wide) return null;
  const bend = BEND_M * p.wide;
  return {
    w, across,
    h: w.h * (1 - smooth(p.side[0], p.side[1], s / p.wide)),
    T: (w.t - crestS(s, ROUND_M * p.wide) / p.peel) / p.slow,
    crest: p.speed * w.t - s * s / (2 * bend),
    lean: (across - w.off) / bend
  };
}
export const SURF_SHUT_S = SHUT_S;

const f = v => v.toFixed(4);

const SURF_POINT = `
uniform sampler2D u_surfShape;
uniform sampler2D u_surfLook;
uniform sampler2D u_surfFace;
uniform vec4 u_surfPlace;  // peak from the eye (world px), the way it travels
uniform vec4 u_surfWave;   // seconds since it broke, height, speed, peel
// Its height before it dies down at the beach. Anything that multiplies or
// divides the running time has to use this one: with a height that changes,
// the pattern races.
uniform float u_surfFull;
uniform float u_surfSlow;
uniform float u_surfWide;
uniform float u_surfSeed;
uniform vec2 u_surfSide;   // where the crest starts to drop, and where it is gone
uniform float u_surfReach; // heights out the lip lands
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
float crestRough(float s, float side, float t) {
  float x = s / u_surfSlow;
  float n = u_surfSeed + side * 2.1;
  float d = abs(s - max(t, 0.0) * u_surfWave.w) / u_surfSlow;
  return min(1.0, x / 8.0) * (0.50 * sin(x * 0.71 + n * 1.7 + 1.1 * sin(x * 0.19 + n))
    + 0.32 * sin(x * 1.93 + n * 2.9 + t * 1.1 + 0.8 * sin(x * 0.53)) * (1.0 - smoothstep(22.0, 50.0, d))
    + 0.22 * sin(x * 4.3 + n - t * 1.9 + 1.3 * sin(x * 0.9)) * (1.0 - smoothstep(6.0, 16.0, d)));
}
float surfTimeAt(float s, float side, float t) {
  float x = s / (u_surfSlow * u_surfSlow);
  float n = u_surfSeed + side * 2.1;
  float r = ${f(ROUND_M)} * u_surfWide;
  float even = (t - (sqrt(s * s + r * r) - r) / u_surfWave.w) / u_surfSlow;
  return even + min(1.0, x / 8.0) * smoothstep(-2.5, -0.3, even)
    * (0.13 * sin(x * 0.67 + n * 2.3 + 0.9 * sin(x * 0.23 + n)) + 0.05 * sin(x * 1.71 + n * 1.1));
}
float surfHeight(float s) {
  return u_surfWave.y * (1.0 - smoothstep(u_surfSide.x, u_surfSide.y, s / u_surfWide));
}
// Metres ahead of the crest and up, with the lumps of the crest.
vec2 surfPoint(float q, float s, float side, float t) {
  float T = surfTimeAt(s, side, t);
  vec2 p = surfShape(q, T);
  float h = surfHeight(s);
  float rough = crestRough(s, side, t) * ${f(ROUGH)} * smoothstep(0.45, 0.95, p.y) * smoothstep(-9.0, -2.0, T);
  return p * h + vec2(0.0, rough * min(h, ${f(ROUGH_MOST_M)} + ${f(ROUGH_MORE)} * max(0.0, h - ${f(ROUGH_MOST_M)})));
}
// Metres from the peak, up in z: across the crest and s along it.
vec3 surfWorld(float side, float s, float ahead, float up) {
  float go = u_surfWave.x * u_surfWave.z - s * s / (${f(2 * BEND_M)} * u_surfWide) + ahead;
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
uniform float u_surfSpill; // 1 where the crest runs down the face as white water
${SURF_POINT}
${SWELL_GLSL}
${CAMERA}
varying vec3 v_rel;
varying vec3 v_n;
varying vec4 v_look;  // foam, light through, shadow, how much it shows
varying vec4 v_on;    // metres along, metres down the section, seconds, height
varying vec3 v_row;   // row, metres above the sea round it, metres of water behind
float hash1(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float bump(vec2 p) {
  vec2 i = floor(p);
  vec2 w = fract(p);
  w = w * w * (3.0 - 2.0 * w);
  return mix(mix(hash1(i), hash1(i + vec2(1.0, 0.0)), w.x), mix(hash1(i + vec2(0.0, 1.0)), hash1(i + vec2(1.0, 1.0)), w.x), w.y);
}
float lumps(float s, float q, float t) {
  // They tumble down the front, as the foam on them does.
  float x = s / (u_surfSlow * u_surfSlow);
  vec2 at = vec2(x * 0.42 + q * 0.03, q * 0.13 - t / u_surfSlow * 2.6 - x * 0.05);
  float near = 1.0 - smoothstep(12.0, 40.0, abs(s - max(t, 0.0) * u_surfWave.w) / u_surfSlow);
  return bump(at) * 0.7 + mix(0.5, bump(vec2(at.x * 1.9 - at.y * 1.1, at.y * 1.9 + at.x * 1.1) + 5.0), near) * 0.3;
}
void main() {
  float q = a_surf.x;
  // Columns crowd round the throwing lip and travel with it.
  float lipS = max(u_surfWave.x * u_surfWave.w, 0.0);
  float s = a_surf.y < 0.0 ? lipS * (1.0 - pow(-a_surf.y, 1.4)) : lipS + 300.0 * u_surfWide * pow(a_surf.y, 2.2);
  float t = u_surfWave.x;
  float T = surfTimeAt(s, a_surf.z, t);
  float h = surfHeight(s);
  vec2 p = surfPoint(q, s, a_surf.z, t);
  vec4 look = surfLook(q, T);
  vec2 n = surfFace(q, T);
  float ds = 0.4;
  vec2 p2 = surfPoint(q, s + ds, a_surf.z, t);
  vec2 along = (p2 - p) / ds + vec2(-s / (${f(BEND_M)} * u_surfWide), 0.0);
  float ns = -dot(n, along) * a_surf.z;
  // White water heaves, and boils where the lip lands.
  float heap = smoothstep(${f(SHUT_S[0])}, ${f(SHUT_S[1])}, T);
  float boil = smoothstep(${f(FALL_S)}, ${f(FALL_S * 1.4)}, T) * mix(1.0, 0.5, smoothstep(${f(FALL_S * 1.5)}, 2.5, T)) * (1.0 - heap)
    * smoothstep(${f(FROM[4] - 1)}, ${f(FROM[4] + 3)}, q) * (1.0 - smoothstep(${f(FROM[4] + 9)}, ${f(FROM[4] + 13)}, q));
  heap *= smoothstep(${f(FROM[1] * 0.35)}, ${f(FROM[1] * 0.8)}, q) * (1.0 - smoothstep(${f(FROM[4] + PART[4] * 0.15)}, ${f(FROM[4] + PART[4] * 0.4)}, q));
  // An avalanche is lumpy from the moment it starts down the face.
  heap = max(heap, 0.8 * u_surfSpill * look.x * smoothstep(${f(FALL_S)}, 2.0, T) * smoothstep(${f(FROM[1])}, ${f(FROM[2])}, q));
  float wild = max(heap * 0.24, boil * 0.22) * h;
  if (wild > 0.0) {
    float d0 = lumps(s, q, t);
    p += n * (d0 - 0.4) * wild;
    ns -= (lumps(s + 0.3 * u_surfSlow, q, t) - d0) / (0.3 * u_surfSlow) * wild * a_surf.z;
    n -= vec2(n.y, -n.x) * (lumps(s, q + 0.6, t) - d0) / (0.6 * 0.09 * h) * wild * 0.7;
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
  // How much water a level look through it crosses: from the wall to the
  // back of the wave at the same height, or just the lip.
  vec2 raw = surfShape(q, T);
  float top = surfShape(${f(FROM[1])}, T).y;
  float wide = mix(4.2, 2.5, smoothstep(-7.0, 0.1, T)) * sqrt(max(log(max(top, 0.05) / max(raw.y, 0.03)), 0.0));
  float body = q < ${f(FROM[1])} ? wide + 0.1 : max(raw.x + wide, 0.03);
  float under = clamp((q - ${f(FROM[2])}) / ${f(PART[2])}, 0.0, 1.0);
  float lipped = smoothstep(0.0, 0.35, T);
  body = mix(body, 0.03 + 0.15 * pow(under, 0.7), lipped * (1.0 - smoothstep(${f(FROM[3] - 2)}, ${f(FROM[3] + 8)}, q)) * step(${f(FROM[2])}, q));
  // From outside the lip only the tube is behind it, and where it has
  // broken the back of the wave is white.
  body += 9.0 * lipped * step(${f(FROM[1] + 0.5)}, q) * step(q, ${f(FROM[2] - 0.5)}) + 2.0 * smoothstep(1.0, 2.2, T) * smoothstep(${f(FROM[3])}, ${f(FROM[3] + 8)}, q);
  v_row = vec3(q, p.y, min(body, 9.0) * h);
}
`;

// From inside, a fold in the wave is seen through water full of air, so its
// foam and its slopes run into each other over a few rows and metres.
const softly = (what, wide) => `(${what('q')} * 2.0 + ${what(`max(q - ${f(wide)}, 0.0)`)} + ${what(`min(q + ${f(wide)}, ${f(SURF_Q - 1)})`)}
    + ${what(`max(q - ${f(2 * wide)}, 0.0)`)} + ${what(`min(q + ${f(2 * wide)}, ${f(SURF_Q - 1)})`)}) / 6.0`;
export const SURF_UNDER_VERT = [
  ['vec4 look = surfLook(q, T);', `vec4 look = ${softly(q => `surfLook(${q}, T)`, 3)};`],
  ['vec2 n = surfFace(q, T);', `vec2 n = normalize(${softly(q => `surfFace(${q}, T)`, 2)} + vec2(0.0, 1e-4));`],
  ['float ds = 0.4;', 'float ds = 1.5 * u_surfSlow;'],
  // Its two halves meet at the peak without a crease.
  ['float ns = -dot(n, along) * a_surf.z;', 'float ns = -dot(n, along) * a_surf.z * smoothstep(0.0, 6.0 * u_surfSlow, s);']
].reduce((vert, [from, to]) => {
  if (!vert.includes(from)) throw new Error('surf.js: ' + from);
  return vert.replace(from, to);
}, SURF_VERT);

// The sea's own shading (waterFace) on the wave's shape. All that is added
// here is light through the lip, and foam.
export const SURF_FRAG = `
precision highp float;
varying vec3 v_rel;
varying vec3 v_n;
varying vec4 v_look;
varying vec4 v_on;
varying vec3 v_row;
uniform float u_ppm;
uniform float u_dim;
uniform float u_eyeUp;
uniform float u_time;
uniform vec4 u_surfPlace;
${AIR_GLSL}
${SKY_GLSL}
${WAVE_GLSL}
${SWELL_GLSL}
uniform float u_surfFull;
uniform vec4 u_surfWave;
uniform float u_surfSlow;
uniform float u_surfSpill;
${WATER_GLSL}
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
  float vein = 0.86 + 0.28 * waveNoise(vec2(on.x * 0.7, on.y * 0.22 - v_row.y * 0.8 + u_time * 0.8));
  float thin = clamp(v_look.y * back * vein, 0.0, 0.92);
  // Near the crest and in the lip there is little water in the way, and the
  // sky behind shows through it, bent, and greener the more there is.
  float clear_ = exp(-0.17 * v_row.z) * smoothstep(-8.0, -3.0, v_on.z) * (1.0 - inside);
  // Looking down on an unbroken crest there is the whole wave underneath,
  // not the little that is behind it on the level.
  float down_ = smoothstep(0.04, 0.3, -view.z) * (1.0 - smoothstep(0.0, 0.4, v_on.z));
  clear_ *= 1.0 - down_;
  // So less light comes up through it as well.
  thin *= 1.0 - 0.62 * down_;
  // Metres of water behind a big wall let less light through than a lip.
  thin *= 1.0 - 0.5 * smoothstep(8.0, 32.0, v_row.z);
  if (clear_ > 0.002) {
    // Measured up the face as well as along it, or a steep wall gets stripes.
    vec2 face = vec2(on.x, on.y - 1.4 * v_row.y);
    vec2 wob = (vec2(waveNoise(face * vec2(0.55, 0.8) + vec2(0.0, u_time * 0.8)), waveNoise(face * vec2(0.6, 0.9) + vec2(9.0, u_time * 0.7)))
      + 0.5 * vec2(waveNoise(face * vec2(1.7, 2.1) + vec2(3.0, u_time * 1.2)), waveNoise(face * vec2(1.9, 2.3) + vec2(5.0, u_time)))) - 0.75;
    vec3 facing_ = normalize(n0 + vec3(-u_surfPlace.w, u_surfPlace.z, 0.0) * wob.x * 0.5 + vec3(0.0, 0.0, wob.y * 0.5));
    vec3 dir = normalize(mix(view, refract(view, facing_, 0.752), 0.4));
    vec3 behind = mix(u_waterTint * 1.2 + vec3(0.03, 0.06, 0.07), skyAt(normalize(vec3(dir.xy, max(dir.z, 0.004)))), smoothstep(-0.10, 0.03, dir.z));
    // The sky fades out with the water in the way. Switched off at some
    // depth, it left a hard line along a big wave.
    float sky_ = smoothstep(0.0, 0.4, clear_);
    seenThrough = mix(seenThrough, behind * exp(-vec3(0.42, 0.085, 0.07) * v_row.z) + vec3(0.03, 0.30, 0.28) * (1.0 - exp(-0.25 * v_row.z)), sky_);
    thin = mix(thin, max(thin * 0.6, 0.94 * clear_), sky_);
  }
  vec4 water = waterFace(u_waterTint, v_rel, 0.0, along, n0, thin, v_look.z);
  // Water drawn up a face shows fine lines.
  // The wave runs in under the water, so they climb its face, but on the lip
  // they come down with it. "ago" is how long ago the water here was thrown,
  // as a share of the whole fall, and "fall" its place in the pattern.
  float q = v_row.x;
  float T = v_on.z;
  float t = u_surfWave.x;
  float lip = step(${f(FROM[1])}, q) * (1.0 - smoothstep(${f(FROM[3] - 1)}, ${f(FROM[3])}, q)) * (1.0 - smoothstep(2.1, 2.9, T));
  float ago = clamp(q < ${f(FROM[2])} ? (q - ${f(FROM[1])}) / ${f(PART[1])} : 1.0 - (q - ${f(FROM[2])}) / ${f(PART[2])}, 0.0, 1.0) * clamp(T / ${f(FALL_S)}, 0.0, 1.0);
  float fall = 1.25 * u_surfFull * (ago - t / (${f(FALL_S)} * u_surfSlow));
  float thrown_ = lip * smoothstep(0.0, 0.4, T);
  float up_ = on.y + u_surfWave.z * t;
  float line_ = mix(waveNoise(vec2(on.x * 2.1, up_ * 0.10)) * 0.6 + waveNoise(vec2(on.x * 6.5, up_ * 0.28)) * 0.4,
    waveNoise(vec2(on.x * 2.6, fall * 0.35)) * 0.6 + waveNoise(vec2(on.x * 7.5, fall * 0.8)) * 0.4, thrown_);
  water.rgb *= 1.0 + (line_ - 0.5) * mix(0.42, 0.8, thrown_) * smoothstep(0.1, 0.7, 1.0 - n0.z) * exp(-distM / 60.0);
  vec3 c = mix(water.rgb, vec3(0.045, 0.23, 0.23), inside);
  // Before it throws the crest feathers: white strings where the wind catches it.
  float top_ = max(max(${f(FROM[1])} - v_row.x, v_row.x - ${f(FROM[3])}), 0.0);
  float strings = waveNoise(vec2(on.x * 1.3, u_time * 0.7)) * 0.55 + waveNoise(vec2(on.x * 5.0, on.y * 1.6 + u_time * 2.0)) * 0.45;
  float feather = smoothstep(-1.9, -0.1, v_on.z) * (1.0 - smoothstep(0.4, 1.2, v_on.z)) * smoothstep(0.30, 0.75, strings + 0.25 - top_ * 0.16);
  // What it leaves behind it lies in the sea's own picture (leftFoam).
  float much = v_look.x * (1.0 - 0.9 * smoothstep(0.7, 3.2, -on.y / v_on.w) * smoothstep(2.6, 4.2, v_on.z));
  if (much > 0.01 || feather > 0.01) {
    // The foam goes where the water goes. "lies" is water at rest: the wave
    // runs in under it, so behind the wave it is left lying and in front it
    // is drawn up the wall. "falls" left the crest at one moment and goes
    // down with the lip: its place in the pattern is that moment.
    // "rolls" tumbles down the front of the white water.
    float roll = (1.0 - lip) * (smoothstep(-1.5, -0.2, (on.y + v_row.y) / v_on.w) * smoothstep(2.1, 2.9, T)
      + smoothstep(${f(FALL_S * 0.95)}, ${f(FALL_S * 1.35)}, T) * (1.0 - smoothstep(2.1, 2.9, T)) * smoothstep(${f(FROM[4] - 3)}, ${f(FROM[4] + 1)}, q + u_surfSpill * ${f(PART[3] - 1)}));
    float lie = max(1.0 - lip - roll, 0.0);
    float size = sqrt(u_surfSlow);
    vec4 fo = vec4(0.0);
    vec4 big = vec4(0.0);
    float patchy = 0.0;
    float close_ = 1.0 - smoothstep(4.0, 14.0, distM);
    vec4 fine = vec4(0.5);
    if (lie > 0.01) {
      vec2 p = vec2(on.x, on.y + u_surfWave.z * t) / size;
      fo += lie * foamAt(p);
      big += lie * texture2D(u_foamTile, vec2(p.x + 0.3 * p.y, p.y - 0.3 * p.x) / 15.0);
      patchy += lie * waveNoise(p * vec2(0.22, 0.3));
      if (close_ > 0.0) fine += lie * (texture2D(u_foamTile, vec2(p.x * 0.6 - p.y * 0.8, p.y * 0.6 + p.x * 0.8) / 0.62) - 0.5);
    }
    if (lip > 0.01) {
      // Falling faster and faster, it is pulled into strings.
      vec2 p = vec2(on.x, fall) / size + 1.9;
      fo += lip * foamAt(p);
      big += lip * texture2D(u_foamTile, vec2(p.x + 0.3 * p.y, p.y - 0.3 * p.x) / 15.0);
      patchy += lip * waveNoise(p * vec2(0.5, 0.35));
      if (close_ > 0.0) fine += lip * (texture2D(u_foamTile, vec2(p.x * 0.6 - p.y * 0.8, p.y * 0.6 + p.x * 0.8) / 0.62) - 0.5);
    }
    if (roll > 0.01) {
      // Two layers take turns: each wells up, tumbles down a stretch and is
      // gone, so it boils and does not slide past like a belt.
      vec4 sum = vec4(0.0);
      vec4 sumBig = vec4(0.0);
      vec4 sumFine = vec4(0.0);
      float even = 0.0;
      for (int i = 0; i < 2; i++) {
        float turn = t / (1.3 * u_surfSlow) + 40.0 + 0.5 * float(i);
        float at = fract(turn);
        float w = 1.0 - abs(2.0 * at - 1.0);
        float own = floor(turn) * 3.71 + float(i) * 9.3;
        vec2 p = vec2(on.x + own, on.y - 0.55 * u_surfWave.z * 1.3 * u_surfSlow * (at - 0.5) + 1.7 * own) / size;
        sum += w * foamAt(p);
        sumBig += w * texture2D(u_foamTile, vec2(p.x + 0.3 * p.y, p.y - 0.3 * p.x) / 15.0);
        if (close_ > 0.0) sumFine += w * texture2D(u_foamTile, vec2(p.x * 0.6 - p.y * 0.8, p.y * 0.6 + p.x * 0.8) / 0.62);
        even += w * w;
      }
      // Two at once are flatter than one, so bring the depth back.
      even = 1.0 / sqrt(even);
      vec4 mid = vec4(0.5, 0.45, 0.0, 0.0);
      fo += roll * (mid + (sum - mid) * even);
      big += roll * (0.5 + (sumBig - 0.5) * even);
      patchy += roll * waveNoise(vec2(on.x * 0.22, on.y * 0.3 - 0.8 * t / u_surfSlow));
      if (close_ > 0.0) fine += roll * (sumFine - 0.5) * even;
    }
    // Bubbles, up close.
    fo.r = mix(fo.r, fo.r * 0.62 + fine.r * 0.38, close_);
    fo.g = mix(fo.g, fo.g * 0.75 + fine.g * 0.25, close_);
    fo.zw += (fine.ba - 0.5) * 0.35 * close_;
    // Nowhere evenly thick.
    // And it turns white here sooner, there later, not along a line.
    float ragged = waveNoise(vec2(on.x * 0.45, on.y * 0.35) / size) * 0.6 + waveNoise(vec2(on.x * 1.4, on.y * 0.9) / size + 4.0) * 0.4 - 0.5;
    much = clamp(much * (0.62 + 0.62 * patchy) + 1.5 * ragged * smoothstep(1.3, 2.1, T) * (1.0 - smoothstep(2.6, 3.6, T)) * smoothstep(0.02, 0.2, much), 0.0, 1.0);
    float net = mix(fo.g, max(fo.g, fo.r), smoothstep(0.45, 0.9, much));
    float thick = smoothstep(0.98 - much, 1.42 - much, net);
    // Seen edge-on it is spray, with no outline.
    float flat_ = abs(dot(view, n0));
    if (flat_ + 0.08 < 0.23 * fo.r * thick * smoothstep(${f(FALL_S)}, ${f(FALL_S + 0.4)}, v_on.z)) discard;
    vec2 way = u_surfPlace.zw;
    vec3 up = dot(view, n0) > 0.0 ? -n0 : n0;
    vec3 lit = normalize(up - (vec3(-way.y, way.x, 0.0) * fo.z + vec3(way * up.z, -dot(way, up.xy)) * fo.w) * 1.3
      - vec3(-way.y, way.x, 0.0) * (big.b - 0.5) * 1.4 - vec3(way, 0.0) * (big.a - 0.5) * 1.4);
    float sun = clamp(dot(lit, SUN) * 0.85 + 0.15, 0.0, 1.0);
    float deep = smoothstep(0.05, 0.85, fo.r * 0.65 + big.r * 0.35);
    vec3 white = mix(vec3(0.40, 0.58, 0.64), vec3(0.98, 0.99, 1.0), clamp(0.02 + 0.46 * deep + 0.56 * sun, 0.0, 1.0));
    white *= 1.0 - 0.3 * v_look.z;
    // Under and round the foam the water is full of bubbles.
    c = mix(c, vec3(0.34, 0.66, 0.66) * (0.75 + 0.3 * sun), 0.6 * smoothstep(0.05, 0.75, much));
    c = mix(c, white, max(thick, 0.8 * feather * smoothstep(0.1, 0.8, fo.g)));
  }
  c = mix(c, WASH, u_dim);
  c = mix(c, HAZE, hazeAmount(distM));
  gl_FragColor = vec4(c, v_look.w * water.a * whole);
}
`;

// What flies: drops and mist the wind tears off the crest, and the burst
// where the lip lands. Each one's whole flight is worked out here from its
// number: thrown, slowed by the air, and carried off by the offshore wind.
const DROPS = 6000;
const WIND = 5;
// Kinds, by the last random number: lip drops, lip mist, burst drops, burst clouds.
const KIND = [0.24, 0.46, 0.70];
export const DROP_VERT = `
attribute vec4 a_drop; // side, and three random numbers
${SURF_POINT}
${CAMERA}
uniform float u_px;
uniform float u_surfSpill;
varying float v_a;
varying vec4 v_puff;  // how it is stretched on screen, how soft, its own number
float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  v_a = 0.0;
  v_puff = vec4(1.0, 0.0, 0.0, 0.0);
  float kind = a_drop.w;
  bool burst = kind > ${f(KIND[1])};
  bool cloud = burst ? kind > ${f(KIND[2])} : kind > ${f(KIND[0])};
  // Of the wave's full height: a drop in the air does not shrink with it.
  float big = sqrt(u_surfFull / ${f(REF_H)});
  float life = (burst ? (cloud ? 1.1 : 1.5) : (cloud ? 1.0 : 1.2)) * (0.7 + 0.6 * a_drop.z) * big;
  float turn = (u_surfWave.x + 60.0) / life + a_drop.y;
  float age = fract(turn) * life;
  float round_ = floor(turn);
  float born = u_surfWave.x - age;
  float pick = rnd(vec2(round_, a_drop.z * 91.7));
  float a = rnd(vec2(a_drop.z, round_ + 3.1));
  float b = rnd(vec2(a_drop.y, round_ + 7.7));
  float c = rnd(vec2(a_drop.w, round_ + 1.9));
  // Where on the crest it left: seconds from the throw there. Most of the
  // burst comes as the lip lands.
  // Some of it is what the rolling white water keeps throwing.
  bool roll = burst && c > 0.70;
  float T = roll ? 2.2 + pick * 7.0 : burst ? ${f(FALL_S)} + pick * pick * pick * 2.4 : -1.3 + 2.7 * pick;
  float s = (born - T * u_surfSlow) * u_surfWave.w;
  if (s < 0.0) return;
  float h = surfHeight(s);
  if (h < 0.6) return;
  T = surfTimeAt(s, a_drop.x, born);
  float tip = crestRough(s, a_drop.x, born);
  vec2 from;
  vec2 v;
  float tau;
  float much;
  float rise = 0.0;
  if (burst) {
    // It goes up in jets, not as a curtain.
    float cell = floor(s / (0.9 * big));
    float jet = rnd(vec2(cell, u_surfSeed)) * 0.75 + 0.25 * rnd(vec2(cell, floor(born * 3.0)));
    float fresh = roll ? 0.0 : exp(-(T - ${f(FALL_S)}) * 0.9);
    float hard = (0.45 + 0.55 * jet) * (roll ? 0.42 : 0.5 + 0.5 * fresh);
    from = roll ? vec2(1.0 - 1.5 * a, 0.16 + 0.16 * a) * h : vec2(u_surfReach + mix(0.15 + 0.75 * c, 0.30 * c - 0.05, u_surfSpill), mix(0.10, 0.36, u_surfSpill) + 0.16 * a) * h;
    v = vec2(1.2 + 6.5 * a, (cloud ? 4.5 : 4.5) + (cloud ? 9.0 : 9.5) * b * (1.0 - 0.35 * a)) * hard * big * vec2(mix(1.0, 0.8, u_surfSpill), mix(1.0, 0.55, u_surfSpill));
    tau = cloud ? 0.45 : 0.9;
    much = roll ? 0.7 : (0.35 + 0.65 * fresh) * (0.5 + 0.5 * jet);
  } else {
    // Off the crest, and once it throws, off the edge of the lip.
    float thrown = smoothstep(0.0, 0.3, T);
    from = surfPoint(${f(FROM[1])} + ${f(PART[1])} * thrown * (0.35 + 0.65 * c), s, a_drop.x, born) + vec2(0.0, 0.03 * h);
    v = vec2(0.5 - 1.5 * a, 0.8 + 2.6 * b) * big;
    tau = cloud ? 0.13 : 0.12 + 0.35 * a * a;
    // The wind climbs the face and leaves over the top.
    rise = (cloud ? 3.4 : 2.8) * (0.55 + 0.6 * b) * big;
    much = smoothstep(-1.3, -0.3, T) * (1.0 - 0.6 * smoothstep(0.6, 1.5, T))
      * smoothstep(-0.55, 0.45, tip + 0.4 * sin(born * 1.9 + s * 0.21));
  }
  // Everything a bigger wave throws flies longer and further.
  tau *= big;
  float flown = tau * (1.0 - exp(-age / tau));
  vec2 at = from + v * flown + vec2(-(u_surfWave.z + ${f(WIND)}) * (burst ? 0.12 : 1.0), -9.81 * tau) * (age - flown);
  at.y += rise * (1.0 - exp(-1.6 * age)) / 1.6;
  if (at.y < -0.1) return;
  vec3 m = surfWorld(a_drop.x, s, at.x, at.y);
  vec3 d = vec3(m.xy * u_ppm + u_surfPlace.xy, m.z * u_ppm - u_eyeZ);
  gl_Position = eyeSee(d);
  float vd = max(gl_Position.w, 1.0);
  float size = cloud ? (burst ? 0.44 : 0.52) * (0.5 + 0.9 * a) * (1.0 + 2.2 * age / big) * big * big : 0.04 + 0.085 * c * c * big;
  float px = size * u_ppm * u_px / vd;
  // A puff is flat and would cut into the foam behind it along a line, so it
  // counts as nearer than it is.
  if (cloud) {
    float nearer = max(vd - size * u_ppm * 1.7, 2.0);
    gl_Position.z = (nearer - 1.0) / nearer * vd;
  }
  // Mist is drawn out along the wind.
  vec4 there = eyeSee(d - vec3(u_surfPlace.zw * u_ppm * 0.5, -0.12 * u_ppm));
  vec2 way = (there.xy / max(there.w, 1.0) - gl_Position.xy / vd) * u_view;
  float len = length(way);
  if (cloud && !burst) {
    v_puff.xy = len > 0.01 ? way / len : vec2(1.0, 0.0);
    px *= 2.0;
  }
  v_puff.z = cloud ? (burst ? 0.5 : 1.0) : 0.0;
  v_puff.w = c + round_ * 0.37;
  gl_PointSize = clamp(px, 1.0, 130.0);
  float far = vd / u_ppm;
  // It thins out as the wave lies down at the beach.
  much *= smoothstep(0.25, 0.95, u_surfWave.y / u_surfFull);
  v_a = much * smoothstep(0.0, 0.08, age) * pow(1.0 - age / life, cloud ? 1.3 : 0.6)
    * (cloud ? (burst ? 0.80 : 0.62) : 0.9) * min(px, 1.0) * smoothstep(0.6, 1.5, h) * smoothstep(0.8, 3.0, far);
}
`;
export const DROP_FRAG = `
precision highp float;
uniform sampler2D u_foamTile;
varying float v_a;
varying vec4 v_puff;
float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float puff(vec2 p) {
  vec2 i = floor(p);
  vec2 w = fract(p);
  w = w * w * (3.0 - 2.0 * w);
  return mix(mix(rnd(i), rnd(i + vec2(1.0, 0.0)), w.x), mix(rnd(i + vec2(0.0, 1.0)), rnd(i + vec2(1.0, 1.0)), w.x), w.y);
}
void main() {
  vec2 g = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y) * 2.0 - 1.0;
  float a = v_a;
  float light = 0.97;
  if (v_puff.z > 0.75) {
    vec2 w = vec2(dot(g, v_puff.xy), dot(g, vec2(-v_puff.y, v_puff.x)) * 2.8);
    a *= (1.0 - smoothstep(0.0, 1.0, length(w))) * (0.35 + 1.1 * puff(vec2(w.x * 2.0, w.y * 3.5) + v_puff.w * 19.0));
  } else if (v_puff.z > 0.25) {
    vec4 n = texture2D(u_foamTile, g * 0.13 + v_puff.w * vec2(0.73, 0.41));
    a *= smoothstep(0.0, 0.5, 1.15 * n.r + 0.35 * n.g + 0.25 - 1.25 * dot(g, g)) * (1.0 - smoothstep(0.6, 1.0, length(g)));
    light = 0.72 + 0.20 * g.y + 0.24 * n.r;
  } else a *= 1.0 - smoothstep(0.35, 1.0, length(g));
  if (a < 0.01) discard;
  gl_FragColor = vec4(vec3(0.96, 0.985, 1.0) * min(light, 1.0), min(a, 1.0));
}
`;

const BROKEN = 104;
const AHEAD = 108;

/** The surf in the ground renderer's context. `link` builds a program. */
export function createSurfGpu(gl, link) {
  if (gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 5) return null;
  if (gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS) < 12) return null;
  const program = link(SURF_VERT, SURF_FRAG);
  const drops = link(DROP_VERT, DROP_FRAG);
  let inside = null;
  const warmUnder = () => { if (!inside) inside = link(SURF_UNDER_VERT, underSurfFrag({ root: FROM[3], flat: FROM[4] })); };
  const word = (v, [lo, hi]) => Math.max(0, Math.min(65535, Math.round((v - lo) / (hi - lo) * 65535)));
  const byte = v => Math.max(0, Math.min(255, Math.round(v * 255)));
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
  // Three textures for each shape, made when a spot first needs them.
  const made = {};
  const shapeOf = name => {
    if (made[name]) return made[name];
    const t = surfTable(name);
    const shape = new Uint8Array(SURF_T * SURF_Q * 4);
    const look = new Uint8Array(SURF_T * SURF_Q * 4);
    const face = new Uint8Array(SURF_T * SURF_Q * 4);
    for (let i = 0; i < SURF_T * SURF_Q; i++) {
      const u = word(t[i * 7], U_RANGE);
      const z = word(t[i * 7 + 1], Z_RANGE);
      shape.set([u >> 8, u & 255, z >> 8, z & 255], i * 4);
      const nu = word(t[i * 7 + 2], [-1, 1]);
      const nz = word(t[i * 7 + 3], [-1, 1]);
      face.set([nu >> 8, nu & 255, nz >> 8, nz & 255], i * 4);
      look.set([byte(t[i * 7 + 4]), byte(t[i * 7 + 5]), byte(t[i * 7 + 6]), 255], i * 4);
    }
    made[name] = { shape: texture(shape), look: texture(look), face: texture(face) };
    return made[name];
  };
  const foamTex = foamTexture(gl);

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
  // A phone gets half the spray.
  const flying = globalThis.matchMedia?.('(pointer: coarse)').matches ? DROPS / 2 : DROPS;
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
    warmUnder,
    /**
     * `surf`: { place (placeSurf), waves (surfWaves), time }. `view(p)` sets the
     * camera on a program and `surface(p)` the look of the sea round it
     * (chaseGround.js). Uses texture units from `unit`, four of them. With
     * `under` (p => sets its uniforms) the wave is seen from inside the water.
     */
    draw(surf, camera, air, view, surface, unit, under = null) {
      const { place, waves } = surf;
      gl.activeTexture(gl.TEXTURE0);
      const tex = shapeOf(place.shape);
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex.shape);
      gl.activeTexture(gl.TEXTURE0 + unit + 1);
      gl.bindTexture(gl.TEXTURE_2D, tex.look);
      gl.activeTexture(gl.TEXTURE0 + unit + 2);
      gl.bindTexture(gl.TEXTURE_2D, tex.face);
      gl.activeTexture(gl.TEXTURE0 + unit + 3);
      gl.bindTexture(gl.TEXTURE_2D, foamTex);
      gl.activeTexture(gl.TEXTURE0);
      const common = p => {
        view(p);
        const loc = name => uniformLoc(gl, p, name);
        gl.uniform1i(loc('u_surfShape'), unit);
        gl.uniform1i(loc('u_surfLook'), unit + 1);
        gl.uniform1i(loc('u_surfFace'), unit + 2);
        gl.uniform1i(loc('u_foamTile'), unit + 3);
        gl.uniform1f(loc('u_ppm'), place.ppm);
        gl.uniform1f(loc('u_surfSlow'), place.slow);
        gl.uniform1f(loc('u_surfWide'), place.wide);
        gl.uniform2f(loc('u_surfSide'), place.side[0], place.side[1]);
        gl.uniform1f(loc('u_surfReach'), place.reach);
        gl.uniform1f(loc('u_surfSpill'), place.spill);
        return loc;
      };
      const wave = (loc, w) => {
        const off = w.off * place.ppm;
        gl.uniform4f(loc('u_surfPlace'), place.x - place.dy * off - camera.eyeX, place.y + place.dx * off - camera.eyeY, place.dx, place.dy);
        gl.uniform4f(loc('u_surfWave'), w.t, w.h, place.speed, place.peel);
        gl.uniform1f(loc('u_surfFull'), w.full);
        gl.uniform1f(loc('u_surfSeed'), w.i * 1.37 % 6.2832);
      };
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      if (under) warmUnder();
      const mesh = under ? inside : program;
      let loc = common(mesh);
      surface(mesh);
      if (under) under(mesh);
      gl.uniform3f(loc('u_eyeM'), air.eyeM[0], air.eyeM[1], air.eyeM[2]);
      gl.uniform1f(loc('u_skyTime'), air.time);
      gl.uniform1f(loc('u_time'), surf.time % 1000);
      gl.bindBuffer(gl.ARRAY_BUFFER, gridBuf);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuf);
      const a = attribLoc(gl, mesh, 'a_surf');
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 0, 0);
      for (const w of waves) {
        wave(loc, w);
        gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0);
      }
      gl.disableVertexAttribArray(a);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
      if (under) {
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        return;
      }
      gl.depthMask(false);
      loc = common(drops);
      gl.uniform1f(loc('u_px'), camera.f);
      gl.bindBuffer(gl.ARRAY_BUFFER, dropBuf);
      const d = attribLoc(gl, drops, 'a_drop');
      gl.enableVertexAttribArray(d);
      gl.vertexAttribPointer(d, 4, gl.FLOAT, false, 0, 0);
      for (const w of waves) {
        if (w.t < -1.5 * place.slow) continue;
        wave(loc, w);
        gl.drawArrays(gl.POINTS, 0, flying);
      }
      gl.disableVertexAttribArray(d);
      gl.depthMask(true);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
    }
  };
}
