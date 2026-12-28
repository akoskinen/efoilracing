////////////////////////////////////////////////////////////
// foilSetup.js — the wings and propellers a board can have, and what each does to the ride.
//
// The standard setup is Antti's race setup: 105 Havoc, 33 Carve and the fixed
// propeller. It rides as every board did before there was a choice, but for its
// glide without power, which Antti gave (`glideDecel`).
// The others are set against it. Their numbers are estimates (26 December
// 2026) from the wings' size and shape: the drag of each at 48 km/h, the lift
// it has at take-off, and for pitch the back wing's area times how far back it
// sits. Antti corrects them from riding: change them here and nowhere else,
// and "How it rides" follows, because it shows what the ride really uses.
////////////////////////////////////////////////////////////

import { BOARD_LIFT_KMH, clampTune, STANDARD_TUNE } from './riders.js';
import { RIDE_TUNING } from './rideHeight.js';

/**
 * `top` km/h and `arc` metres are added to the standard's, `accel` and `roll` (how
 * quickly it leans) are times it, `lift` is added to the speed it flies from.
 * `steady` is how calmly it holds its height and pitch, 1 as the standard, and
 * `drag` how hard it slows the board, against the standard's.
 */
export const FRONT_WINGS = [
  { id: 'havoc105', name: '105 Havoc', note: 'race, all round', top: 0, accel: 1, arc: 0, roll: 1, lift: 0, steady: 1, drag: 1 },
  { id: 'surf100', name: '100 Surf V2', note: 'tight turns, early lift', top: -1, accel: 0.99, arc: -8, roll: 1.12, lift: -0.5, steady: 0.95, drag: 1.06 },
  { id: 'lcx72', name: '72 LCX', note: 'fastest, lifts late', top: 2.4, accel: 1.03, arc: 3, roll: 1.1, lift: 3.5, steady: 0.88, drag: 0.95 },
  { id: 'vario90', name: '90 Vario', note: 'long glide, wide turns', top: 0.9, accel: 1.05, arc: 10, roll: 0.8, lift: 0.5, steady: 1.05, drag: 0.85 },
  { id: 'high120', name: '120 High Aspect', note: 'downwind, longest glide', top: -1.2, accel: 1.02, arc: 12, roll: 0.76, lift: -1.5, steady: 1.08, drag: 0.8 }
];

/** `calm`: how much of the wobble is gone in a full carve. The Carve's winglets hold it there. */
export const BACK_WINGS = [
  { id: 'flo21x', name: '21 X', note: 'least drag, twitchiest', top: 0.8, arc: -4, lift: 0.5, steady: 0.72, calm: 0.35 },
  { id: 'glide25', name: '25 Glide', note: 'fast, twitchy', top: 0.5, arc: -3, lift: 0.5, steady: 0.78, calm: 0.35 },
  { id: 'flow31', name: '31 Flow', note: 'small but settled', top: 0.2, arc: -1, lift: 0, steady: 1.05, calm: 0.4 },
  { id: 'carve33', name: '33 Carve', note: 'holds its line in turns', top: 0, arc: 0, lift: 0, steady: 1, calm: 0.5 },
  { id: 'glide36', name: '36 Glide', note: 'steadier', top: -0.2, arc: 1, lift: 0, steady: 1.2, calm: 0.35 },
  { id: 'surf38', name: '38 Surf V2', note: 'steadiest, more drag', top: -0.6, arc: 2, lift: -0.5, steady: 1.25, calm: 0.4 }
];

/**
 * The folding one closes without power, and then hardly holds the board back.
 * `brake` is how hard the other one does, in m/s². `drag` is for a wave, where
 * the board rides with the motor off (engine.js).
 */
export const PROPELLERS = [
  { id: 'fixed', name: 'Fixed', note: 'race, more push', top: 0, accel: 1, drag: 1, brake: 1.331 },
  { id: 'folding', name: 'Folding', note: 'closes to glide', top: -0.8, accel: 0.94, drag: 0.7, brake: 0 }
];

export const STANDARD_SETUP = { front: 'havoc105', back: 'carve33', prop: 'fixed' };
export const PARTS = { front: FRONT_WINGS, back: BACK_WINGS, prop: PROPELLERS };

/** The part of a kind by its id, or the standard one. */
export function partById(kind, id) {
  return PARTS[kind].find(p => p.id === id) || PARTS[kind].find(p => p.id === STANDARD_SETUP[kind]);
}

/** The part `dir` steps on from `id`, round and round. */
export function partAfter(kind, id, dir) {
  const list = PARTS[kind];
  const i = list.indexOf(partById(kind, id));
  return list[(((i + dir) % list.length) + list.length) % list.length];
}

/** Only ids that exist, the standard's where one is missing. */
export function cleanSetup(setup) {
  return Object.fromEntries(Object.keys(PARTS).map(kind => [kind, partById(kind, setup?.[kind]).id]));
}

/** A setup in one word, as laps carry it: 'havoc105/carve33/fixed'. */
export const setupCode = setup => (setup ? Object.keys(PARTS).map(kind => setup[kind]).join('/') : '');

/**
 * The setup a lap says it was ridden on, from its code or as an object. Null when it
 * doesn't say, or names a part this version doesn't know: never a guess.
 */
export function setupFrom(value) {
  const kinds = Object.keys(PARTS);
  const ids = typeof value === 'string' ? value.split('/') : kinds.map(kind => value?.[kind]);
  if (ids.length !== kinds.length || !kinds.every((kind, i) => PARTS[kind].some(p => p.id === ids[i]))) return null;
  return Object.fromEntries(kinds.map((kind, i) => [kind, ids[i]]));
}

/** Its parts' names, front wing first. */
export const setupNames = setup => Object.keys(PARTS).map(kind => partById(kind, setup[kind]).name);

/** Everything the ride needs to know about a setup. */
export function setupRide(setup) {
  const front = partById('front', setup?.front);
  const back = partById('back', setup?.back);
  const prop = partById('prop', setup?.prop);
  const steady = front.steady * back.steady;
  // How much livelier the height is than the standard's.
  const lively = steady ** -0.7;
  return {
    tune: clampTune({
      ...STANDARD_TUNE,
      topKmh: STANDARD_TUNE.topKmh + front.top + back.top + prop.top,
      accelKmhS: STANDARD_TUNE.accelKmhS * front.accel * prop.accel,
      lean0: STANDARD_TUNE.lean0 * front.roll,
      lean30: STANDARD_TUNE.lean30 * front.roll,
      arc60: STANDARD_TUNE.arc60 + front.arc + back.arc
    }),
    liftKmh: BOARD_LIFT_KMH + front.lift + back.lift,
    steady,
    coast: front.drag * prop.drag,
    wingDrag: front.drag,
    brake: prop.brake,
    height: {
      ...RIDE_TUNING,
      wobbleAmpM: RIDE_TUNING.wobbleAmpM * lively,
      kickUpMs: RIDE_TUNING.kickUpMs * lively,
      kickDownMs: RIDE_TUNING.kickDownMs * lively,
      carveCalm: back.calm
    }
  };
}

/**
 * How hard the board slows without power, in m/s², at `ms` metres a second. `foil`
 * is 1 in the air and 0 on the water. Antti (26 December 2026): from 30 km/h the
 * folding propeller lets it glide some 50 m, the fixed one some 14. Read as the
 * way until the board comes down on the water.
 */
export function glideDecel(ms, foil, { wingDrag, brake }) {
  const hull = 0.35 + 0.09 * ms * ms;
  const wing = (0.298 + 0.0054 * ms * ms) * wingDrag;
  return (1 - foil) * hull + foil * wing + brake * Math.min(1, ms / 3);
}

export const GLIDE_FROM_KMH = 30;
/** How far it flies on from there with the power off, in metres. */
export function glideM(ride) {
  const DT = 0.01;
  let ms = GLIDE_FROM_KMH / 3.6;
  let m = 0;
  while (ms * 3.6 > ride.liftKmh) {
    m += ms * DT;
    ms -= glideDecel(ms, 1, ride) * DT;
  }
  return m;
}

const share = (v, none, full) => Math.max(0.04, Math.min(1, (v - none) / (full - none)));

/** "How it rides": six lines, each with its number and how full its bar is. */
export function rideBars(setup) {
  const r = setupRide(setup);
  const t = r.tune;
  return [
    { name: 'Top speed', value: `${t.topKmh.toFixed(1).replace('.0', '')} km/h`, share: share(t.topKmh, 44, 52) },
    { name: 'Acceleration', value: `${t.accelKmhS.toFixed(1)} km/h/s`, share: share(t.accelKmhS, 2.7, 3.7) },
    { name: `Glide from ${GLIDE_FROM_KMH} km/h`, value: `${Math.round(glideM(r))} m`, share: share(glideM(r), 0, 80) },
    { name: 'Turning', value: `${t.arc60} m`, share: share(t.arc60, 92, 56) },
    { name: 'Steady pitch', value: '', share: share(r.steady, 0.5, 1.45) },
    { name: 'Lift at low speed', value: `${r.liftKmh} km/h`, share: share(r.liftKmh, 21, 12) }
  ];
}
