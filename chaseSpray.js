////////////////////////////////////////////////////////////
// chaseSpray.js — the sheet of spray the mast throws up at speed.
//
// Water climbs the mast's leading edge and leaves along the trailing edge.
// The sheet leans with the mast. At full speed it reaches about halfway from
// the waterline to the board, and it is shorter below that. Droplets then
// fly ballistic arcs while the board runs away from them. The rail and the
// wing tip keep their own sheets. Everything is at real size, like the
// board. Positions are world pixels for x/y and metres for z.
////////////////////////////////////////////////////////////

export const SPRAY_MAX = 15000;
const GRAVITY = 9.81;
const DRAG = 1.1;
// The sheet starts with the rest of the spray and tops out at half the
// water-to-board mast once the rider is at a full foil speed.
const SHEET_ON_KMH = 14;
const SHEET_FULL_KMH = 50;
export const MAST_SHEET_FULL = 0.5;
// A mast droplet is not on a timer. It stays until it meets the water.
// This only stops a droplet that never falls.
const MAST_LIFE_S = 4;
// 25% longer than the first second: with the slim wake line off, the rings
// carry the board's track on the water.
export const SPLASH_LIFE_S = 1.25;
// Rail and wing-tip drops leave rings too. Only some of them do: the rail
// throws as many drops as the mast, and every ring is drawn each frame.
const SIDE_RING_ODDS = 0.12;
// The mast slips through clean water: a little feather of spray and hardly a
// ring. At 2,600 drops a second, a ring each, it left a white contrail
// (Antti, 23 December 2026).
const MAST_DROPS_PER_S = 420;
const MAST_RING_ODDS = 0.025;
const MARKS_MAX = 6000;
const MARKS_KEEP = 5000;

/** How far up the water-to-board mast the sheet reaches, 0 to 0.5. */
export function mastClimb(speedMs) {
  const kmh = Math.max(0, speedMs) * 3.6;
  const t = Math.max(0, Math.min(1, (kmh - SHEET_ON_KMH) / (SHEET_FULL_KMH - SHEET_ON_KMH)));
  return MAST_SHEET_FULL * t;
}

/** A point on the mast, `u` of the way from the waterline toward the board. */
export function mastSheetOffset(sideM, upM, u) {
  const t = Math.max(0, u);
  return { lateral: sideM * t, up: upM * t };
}

function makeCloud() {
  return {
    count: 0,
    x: new Float32Array(SPRAY_MAX),
    y: new Float32Array(SPRAY_MAX),
    z: new Float32Array(SPRAY_MAX),
    vx: new Float32Array(SPRAY_MAX),   // world px per second
    vy: new Float32Array(SPRAY_MAX),
    vz: new Float32Array(SPRAY_MAX),   // metres per second
    age: new Float32Array(SPRAY_MAX),
    life: new Float32Array(SPRAY_MAX),
    size: new Float32Array(SPRAY_MAX), // metres
    mist: new Uint8Array(SPRAY_MAX),
    // 1 for a mast-sheet droplet, which lasts until it hits the water.
    mast: new Uint8Array(SPRAY_MAX),
    // 1 for a rail or wing-tip droplet that leaves a ring where it lands.
    ring: new Uint8Array(SPRAY_MAX),
    // Rings where droplets meet the water. `{ x, y, age, mast }`, age in
    // seconds; `mast` is false for a rail or wing-tip drop.
    marks: [],
    // Board velocity in world px per second, for the streaks.
    boardVx: 0,
    boardVy: 0,
    ppm: 1,
    bounds: null,
    frozen: false,
    carry: 0,
    tipCarry: 0,
    railCarry: 0
  };
}

// The rider's sheet, and a second one for the magenta ghost.
export const spray = makeCloud();
export const ghostSpray = makeCloud();

// Launch `budget` droplets (keeping the fraction for next frame) from a
// cut in the water at `at`, spread along the heading over `span` metres
// from `from`. `leftOdds` is the chance a droplet goes off the left side.
function emit(cloud, budget, f, at) {
  while (budget >= 1 && cloud.count < SPRAY_MAX) {
    budget -= 1;
    const i = cloud.count++;
    const mist = Math.random() < 0.14;
    const along = at.from + Math.random() * at.span;
    const side = Math.random() < at.leftOdds ? -1 : 1;
    // Squaring biases towards a thin, low sheet with a few high flyers.
    const r = Math.random();
    const fwd = f.v * (0.08 + Math.random() * 0.3);
    const out = f.v * (0.03 + r * r * 0.17) * at.throwOut * side;
    const up = Math.min(3.6, f.v * (0.1 + Math.random() * 0.22)) * at.throwUp;
    cloud.x[i] = at.x + (f.fx * along + f.rx * side * 0.01) * f.ppm;
    cloud.y[i] = at.y + (f.fy * along + f.ry * side * 0.01) * f.ppm;
    cloud.z[i] = 0.01;
    cloud.vx[i] = (f.fx * fwd + f.rx * out) * f.ppm;
    cloud.vy[i] = (f.fy * fwd + f.ry * out) * f.ppm;
    cloud.vz[i] = mist ? up * 0.55 : up;
    cloud.age[i] = 0;
    const lifeK = at.life > 0 ? at.life : 1;
    const sizeK = at.size > 0 ? at.size : 1;
    cloud.life[i] = (mist ? 0.35 + Math.random() * 0.35 : 0.7 + Math.random() * 0.7) * lifeK;
    cloud.size[i] = (mist ? 0.04 + Math.random() * 0.06 : 0.007 + Math.random() * 0.015) * sizeK;
    cloud.mist[i] = mist ? 1 : 0;
    cloud.mast[i] = 0;
    cloud.ring[i] = !mist && Math.random() < (at.ringOdds || 0) ? 1 : 0;
  }
  return Math.min(budget, 1);
}

// Mast sheet: born on the trailing edge, from the waterline up `climb` of
// the way to the board, leaving along the mast rather than straight up.
function emitMast(cloud, budget, f, at) {
  const climb = Math.max(0, Math.min(MAST_SHEET_FULL, at.climb));
  const sideM = at.sideM;
  const upM = at.upM;
  const len = Math.hypot(sideM, upM) || 1;
  const ux = sideM / len;
  const uz = upM / len;
  while (budget >= 1 && cloud.count < SPRAY_MAX) {
    budget -= 1;
    const i = cloud.count++;
    const mist = Math.random() < 0.14;
    const along = mastSheetOffset(sideM, upM, Math.random() * climb);
    const thick = (Math.random() - 0.5) * 0.025;
    const aft = (at.aftM || 0) + Math.random() * 0.02;
    const fwd = f.v * (0.1 + Math.random() * 0.25);
    const climbV = 0.6 + Math.random() * 1.4;
    const out = (Math.random() < 0.5 ? -1 : 1) * f.v * (0.015 + Math.random() * 0.04);
    const lateral = along.lateral + thick;
    cloud.x[i] = at.x + (f.rx * lateral - f.fx * aft) * f.ppm;
    cloud.y[i] = at.y + (f.ry * lateral - f.fy * aft) * f.ppm;
    cloud.z[i] = Math.max(0.01, along.up);
    cloud.vx[i] = (f.fx * fwd + f.rx * (climbV * ux + out)) * f.ppm;
    cloud.vy[i] = (f.fy * fwd + f.ry * (climbV * ux + out)) * f.ppm;
    cloud.vz[i] = (mist ? climbV * 0.55 : climbV) * uz;
    cloud.age[i] = 0;
    cloud.life[i] = MAST_LIFE_S;
    cloud.size[i] = mist ? 0.04 + Math.random() * 0.06 : 0.01 + Math.random() * 0.014;
    cloud.mist[i] = mist ? 1 : 0;
    cloud.mast[i] = 1;
    cloud.ring[i] = Math.random() < MAST_RING_ODDS ? 1 : 0;
  }
  return Math.min(budget, 1);
}

function kill(cloud, i) {
  const last = --cloud.count;
  if (i === last) return;
  for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'age', 'life', 'size', 'mist', 'mast', 'ring']) {
    cloud[key][i] = cloud[key][last];
  }
}

function splash(cloud, i) {
  const marks = cloud.marks;
  if (marks.length >= MARKS_MAX) marks.splice(0, marks.length - MARKS_KEEP);
  marks.push({ x: cloud.x[i], y: cloud.y[i], age: 0, mast: cloud.mast[i] === 1 });
}

/** How bright a droplet is. Mast droplets stay bright until the water. */
export function sprayFade(age, life, mast) {
  const born = Math.min(1, age / 0.05);
  if (mast) return born;
  const t = life > 0 ? age / life : 1;
  return born * Math.pow(Math.max(0, 1 - t), 1.2);
}

/**
 * Advance the spray by `dt` seconds. `src` is where the mast cuts the water:
 * `{ x, y }` in world pixels, `heading` (radians, world), `speedMs`,
 * `foil` (0 on the water, 1 flying), `rollRad` and `ppm`. The mast chord
 * runs `chordM` either side of `src`.
 * `tip`, when set, is a wing tip out of the water: `{ x, y, side, strength }`
 * with `side` -1 for the left tip and `strength` 0–1 for how far it is out.
 * `rail`, when the board's low rail is in the water, is that edge:
 * `{ x, y, side, gain, spanM }`. `side` is -1 when the rail is to the left.
 * `gain` is how many mast-sheets it throws, and `spanM` is how far along
 * the rail the sheet runs. The mast sheet itself stays the same.
 */
function stepCloud(cloud, dt, src) {
  const step = Math.max(0, Number(dt) || 0);
  // A paused replay passes no time, so the droplets hang where they are.
  cloud.frozen = !(step > 0);
  const ppm = src.ppm;
  const fx = Math.cos(src.heading);
  const fy = Math.sin(src.heading);
  const rx = -fy;
  const ry = fx;
  const v = Math.max(0, src.speedMs);
  cloud.ppm = ppm;
  cloud.boardVx = fx * v * ppm;
  cloud.boardVy = fy * v * ppm;

  const drag = Math.exp(-DRAG * step);
  if (step > 0 && cloud.marks.length) {
    const marks = cloud.marks;
    let keep = 0;
    for (let i = 0; i < marks.length; i++) {
      marks[i].age += step;
      if (marks[i].age < SPLASH_LIFE_S) marks[keep++] = marks[i];
    }
    marks.length = keep;
  }
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = cloud.count - 1; i >= 0; i--) {
    cloud.age[i] += step;
    cloud.vz[i] -= GRAVITY * step;
    cloud.vx[i] *= drag;
    cloud.vy[i] *= drag;
    cloud.x[i] += cloud.vx[i] * step;
    cloud.y[i] += cloud.vy[i] * step;
    cloud.z[i] += cloud.vz[i] * step;
    const landed = cloud.z[i] < 0;
    if (landed && cloud.ring[i]) splash(cloud, i);
    if (landed || cloud.age[i] > cloud.life[i]) kill(cloud, i);
  }

  // Spray starts once the board is flying and fills in towards top speed.
  const kmh = v * 3.6;
  const speedUp = Math.max(0, Math.min(1, (kmh - 14) / 30));
  const frame = { fx, fy, rx, ry, v, ppm };
  const lean = src.rollRad || 0;
  const foil = Math.max(0, src.foil);
  // The rail goes first, so a full sheet is not crowded out by the mast.
  const rail = src.rail;
  if (rail && rail.gain > 0 && rail.spanM > 0) {
    const gain = rail.gain;
    cloud.railCarry = emit(cloud, cloud.railCarry + speedUp * foil * 2600 * gain * step, frame, {
      x: rail.x, y: rail.y,
      from: -rail.spanM / 2, span: rail.spanM,
      leftOdds: rail.side > 0 ? 0.14 : 0.86,
      throwOut: 0.5 * gain, throwUp: 0.7,
      ringOdds: SIDE_RING_ODDS
    });
  } else {
    cloud.railCarry = 0;
  }
  const mast = src.mast;
  if (mast && mast.upM > 0.02) {
    cloud.carry = emitMast(cloud, cloud.carry + speedUp * foil * MAST_DROPS_PER_S * step, frame, {
      x: src.x, y: src.y,
      sideM: mast.sideM || 0,
      upM: mast.upM,
      climb: mastClimb(v),
      aftM: mast.aftM || 0
    });
  } else {
    cloud.carry = emit(cloud, cloud.carry + speedUp * foil * MAST_DROPS_PER_S * step, frame, {
      x: src.x, y: src.y,
      from: -src.chordM, span: src.chordM * 1.4,
      leftOdds: 0.5 + Math.sin(lean) * 0.35,
      throwOut: 0.4, throwUp: 1
    });
  }
  // A wing tip out of the water cuts a smaller sheet, thrown mostly away
  // from the board.
  const tip = src.tip;
  if (tip && tip.strength > 0) {
    cloud.tipCarry = emit(cloud, cloud.tipCarry + speedUp * foil * Math.min(1, tip.strength) * 1400 * step, frame, {
      x: tip.x, y: tip.y,
      from: -0.025, span: 0.04,
      leftOdds: tip.side < 0 ? 0.88 : 0.12,
      throwOut: 0.55, throwUp: 0.8,
      ringOdds: SIDE_RING_ODDS
    });
  } else {
    cloud.tipCarry = 0;
  }
  for (let i = 0; i < cloud.count; i++) {
    const z = cloud.z[i] * ppm;
    if (cloud.x[i] < minX) minX = cloud.x[i];
    if (cloud.x[i] > maxX) maxX = cloud.x[i];
    if (cloud.y[i] < minY) minY = cloud.y[i];
    if (cloud.y[i] > maxY) maxY = cloud.y[i];
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  cloud.bounds = cloud.count
    ? { minX, minY, minZ: Math.max(0, minZ), maxX, maxY, maxZ: maxZ + 0.2 * ppm }
    : null;
}

export function stepSpray(dt, src) {
  stepCloud(spray, dt, src);
}

export function stepGhostSpray(dt, src) {
  stepCloud(ghostSpray, dt, src);
}

function clearCloud(cloud) {
  cloud.count = 0;
  cloud.bounds = null;
  cloud.carry = 0;
  cloud.tipCarry = 0;
  cloud.railCarry = 0;
  cloud.marks.length = 0;
}

export function clearSpray() {
  clearCloud(spray);
}

export function clearGhostSpray() {
  clearCloud(ghostSpray);
}
