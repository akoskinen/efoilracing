////////////////////////////////////////////////////////////
// chaseSpray.js — the sheet of spray the mast throws up at speed.
//
// Droplets leave the mast at the waterline in two thin fans, one off each
// side, and fly ballistic arcs while the board runs away from them. Only
// the forward speed is true to the world; height and sideways throw use the
// craft's draw scale so the spray sits in proportion to the 2× board.
// Positions are world pixels for x/y and draw-scale metres for z.
////////////////////////////////////////////////////////////

export const SPRAY_MAX = 15000;
const GRAVITY = 9.81;
const DRAG = 1.1;

function makeCloud() {
  return {
    count: 0,
    x: new Float32Array(SPRAY_MAX),
    y: new Float32Array(SPRAY_MAX),
    z: new Float32Array(SPRAY_MAX),
    vx: new Float32Array(SPRAY_MAX),   // world px per second
    vy: new Float32Array(SPRAY_MAX),
    vz: new Float32Array(SPRAY_MAX),   // metres per second, draw scale
    age: new Float32Array(SPRAY_MAX),
    life: new Float32Array(SPRAY_MAX),
    size: new Float32Array(SPRAY_MAX), // metres, draw scale
    mist: new Uint8Array(SPRAY_MAX),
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
    const out = f.v * (0.03 + r * r * 0.17) * f.k * at.throwOut * side;
    const up = Math.min(3.6, f.v * (0.1 + Math.random() * 0.22)) * f.k * at.throwUp;
    cloud.x[i] = at.x + (f.fx * along + f.rx * side * 0.02) * f.ppm;
    cloud.y[i] = at.y + (f.fy * along + f.ry * side * 0.02) * f.ppm;
    cloud.z[i] = 0.01;
    cloud.vx[i] = (f.fx * fwd + f.rx * out) * f.ppm;
    cloud.vy[i] = (f.fy * fwd + f.ry * out) * f.ppm;
    cloud.vz[i] = mist ? up * 0.55 : up;
    cloud.age[i] = 0;
    const lifeK = at.life > 0 ? at.life : 1;
    const sizeK = at.size > 0 ? at.size : 1;
    cloud.life[i] = (mist ? 0.35 + Math.random() * 0.35 : 0.7 + Math.random() * 0.7) * lifeK;
    cloud.size[i] = (mist ? 0.08 + Math.random() * 0.12 : 0.014 + Math.random() * 0.03) * sizeK;
    cloud.mist[i] = mist ? 1 : 0;
  }
  return Math.min(budget, 1);
}

function kill(cloud, i) {
  const last = --cloud.count;
  if (i === last) return;
  for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'age', 'life', 'size', 'mist']) {
    cloud[key][i] = cloud[key][last];
  }
}

/**
 * Advance the spray by `dt` seconds. `src` is where the mast cuts the water:
 * `{ x, y }` in world pixels, `heading` (radians, world), `speedMs`,
 * `foil` (0 on the water, 1 flying), `rollRad`, `ppm` and `scale` (the
 * craft's draw scale). The mast chord runs `chordM` either side of `src`.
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
  const k = src.scale;
  const fx = Math.cos(src.heading);
  const fy = Math.sin(src.heading);
  const rx = -fy;
  const ry = fx;
  const v = Math.max(0, src.speedMs);
  cloud.ppm = ppm;
  cloud.boardVx = fx * v * ppm;
  cloud.boardVy = fy * v * ppm;

  const drag = Math.exp(-DRAG * step);
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = cloud.count - 1; i >= 0; i--) {
    cloud.age[i] += step;
    cloud.vz[i] -= GRAVITY * k * step;
    cloud.vx[i] *= drag;
    cloud.vy[i] *= drag;
    cloud.x[i] += cloud.vx[i] * step;
    cloud.y[i] += cloud.vy[i] * step;
    cloud.z[i] += cloud.vz[i] * step;
    if (cloud.z[i] < 0 || cloud.age[i] > cloud.life[i]) kill(cloud, i);
  }

  // Spray starts once the board is flying and fills in towards top speed.
  const kmh = v * 3.6;
  const speedUp = Math.max(0, Math.min(1, (kmh - 14) / 30));
  const frame = { fx, fy, rx, ry, v, k, ppm };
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
      throwOut: 0.5 * gain, throwUp: 0.7
    });
  } else {
    cloud.railCarry = 0;
  }
  cloud.carry = emit(cloud, cloud.carry + speedUp * foil * 2600 * step, frame, {
    x: src.x, y: src.y,
    from: -src.chordM, span: src.chordM * 1.4,
    leftOdds: 0.5 + Math.sin(lean) * 0.35,
    throwOut: 0.4, throwUp: 1
  });
  // A wing tip out of the water cuts a smaller sheet, thrown mostly away
  // from the board.
  const tip = src.tip;
  if (tip && tip.strength > 0) {
    cloud.tipCarry = emit(cloud, cloud.tipCarry + speedUp * foil * Math.min(1, tip.strength) * 1400 * step, frame, {
      x: tip.x, y: tip.y,
      from: -0.05, span: 0.08,
      leftOdds: tip.side < 0 ? 0.88 : 0.12,
      throwOut: 0.55, throwUp: 0.8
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
}

export function clearSpray() {
  clearCloud(spray);
}

export function clearGhostSpray() {
  clearCloud(ghostSpray);
}
