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
// At full speed the mast throws a dense plume of very fine drops: narrow at
// the water, a haze near the mast, and it hangs in the air for metres behind
// (Antti's photo of Kai at full speed, 23 December 2026). The plume is only in
// the air. A ring for every drop drew a white contrail on the water, so
// hardly any of them leave one.
const MAST_DROPS_PER_S = 8000;
const MAST_RING_ODDS = 0.004;
const MAST_ON_KMH = 14;
const MAST_FULL_KMH = 52;
// With the rail down the mast is nearly all under water.
const SUNK_DROPS_PER_S = 420;
// `mist` 2 is that haze: soft puffs that slow down fast and sink slowly.
const HAZE = 2;
const HAZE_DRAG = 2.6;
const HAZE_GRAVITY = 2.2;
// A slap throws this many while it lasts, at its hardest.
const SPLASH_DROPS_PER_S = 5000;
// How close to the drops the eye has to be to hear them.
const HEAR_M = 6;
const MARKS_MAX = 6000;
const MARKS_KEEP = 5000;

/** How far up the water-to-board mast the sheet reaches, 0 to 0.5. */
export function mastClimb(speedMs) {
  const kmh = Math.max(0, speedMs) * 3.6;
  const t = Math.max(0, Math.min(1, (kmh - SHEET_ON_KMH) / (SHEET_FULL_KMH - SHEET_ON_KMH)));
  return MAST_SHEET_FULL * t;
}

/** Drops a second off the mast. Slow, it only dribbles. */
export function mastDrops(speedMs) {
  const t = (Math.max(0, speedMs) * 3.6 - MAST_ON_KMH) / (MAST_FULL_KMH - MAST_ON_KMH);
  return MAST_DROPS_PER_S * Math.max(0, Math.min(1, t)) ** 1.4;
}

// Phones and tablets throw fewer drops.
let density = 1;
export function setSprayDensity(k) {
  density = k;
}

/** A point on the mast, `u` of the way from the waterline toward the board. */
export function mastSheetOffset(sideM, upM, u) {
  const t = Math.max(0, u);
  return { lateral: sideM * t, up: upM * t };
}

/** A sheet of spray. `share` of the usual drops, for a board among many. */
export function createSpray(share = 1) {
  return {
    count: 0,
    share,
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
    boardVz: 0,
    // On a breaking wave: the last level the drops were measured from, metres,
    // and how far that is from the water the camera stands by. Null elsewhere.
    level: null,
    lift: 0,
    ppm: 1,
    bounds: null,
    frozen: false,
    carry: 0,
    tipCarry: 0,
    railCarry: 0,
    slapCarry: 0
  };
}

// The rider's sheet, and a second one for the magenta ghost.
export const spray = createSpray();
export const ghostSpray = createSpray();

// Start droplet `i` some way back in this frame, where the board was then.
// Born all at once at the board, a frame's drops fly as one puff, and at speed
// the plume breaks into a row of them.
function backdate(cloud, i, f) {
  const t = Math.random() * f.dt;
  cloud.x[i] += (cloud.vx[i] - f.fx * f.v * f.ppm) * t;
  cloud.y[i] += (cloud.vy[i] - f.fy * f.v * f.ppm) * t;
  cloud.z[i] = Math.max(0.001, cloud.z[i] + cloud.vz[i] * t);
  cloud.age[i] = t;
}

// The drops were thrown over level water. On a wave that water is a wall that
// leans and runs up its own face, so turn them to it and send them along.
function ontoWave(cloud, from, f, wave, x, y) {
  const { f: a, r: b, n: c, flowMs: w } = wave;
  for (let i = from; i < cloud.count; i++) {
    const turn = (px, py, z) => {
      const ahead = px * f.fx + py * f.fy;
      const side = px * f.rx + py * f.ry;
      return [0, 1, 2].map(k => a[k] * ahead + b[k] * side + c[k] * z);
    };
    const at = turn((cloud.x[i] - x) / f.ppm, (cloud.y[i] - y) / f.ppm, cloud.z[i]);
    const v = turn(cloud.vx[i] / f.ppm, cloud.vy[i] / f.ppm, cloud.vz[i]);
    cloud.x[i] = x + at[0] * f.ppm;
    cloud.y[i] = y + at[1] * f.ppm;
    cloud.z[i] = at[2];
    cloud.vx[i] = (v[0] + w[0]) * f.ppm;
    cloud.vy[i] = (v[1] + w[1]) * f.ppm;
    cloud.vz[i] = v[2] + w[2];
  }
}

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
    backdate(cloud, i, f);
  }
  return Math.min(budget, 1);
}

// Mast plume. Most drops leave the cut in the water, low and to either side,
// and trail off in two thin ribbons. The rest climb the mast and leave its
// trailing edge, up to `climb` of the way to the board, along the mast rather
// than straight up. A tenth is haze.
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
    const kind = Math.random();
    const mist = kind < 0.1;
    const low = kind > 0.4;
    const along = mastSheetOffset(sideM, upM, Math.random() * (low ? Math.min(0.06, climb) : climb));
    const thick = (Math.random() - 0.5) * 0.025;
    const aft = (at.aftM || 0) + Math.random() * 0.02;
    const fwd = f.v * (0.03 + Math.random() * 0.27);
    // Most stay low and a few fly high.
    const push = Math.min(1, 0.35 + f.v / 18);
    const climbV = (0.5 + 2.1 * Math.random() ** (low ? 1.8 : 1)) * push;
    const out = (Math.random() < 0.5 ? -1 : 1) * f.v * (0.008 + Math.random() * 0.036);
    const lateral = along.lateral + thick;
    cloud.x[i] = at.x + (f.rx * lateral - f.fx * aft) * f.ppm;
    cloud.y[i] = at.y + (f.ry * lateral - f.fy * aft) * f.ppm;
    cloud.z[i] = Math.max(0.01, along.up);
    cloud.vx[i] = (f.fx * fwd + f.rx * (climbV * ux + out)) * f.ppm;
    cloud.vy[i] = (f.fy * fwd + f.ry * (climbV * ux + out)) * f.ppm;
    cloud.vz[i] = (mist ? climbV * 0.55 : climbV) * uz;
    cloud.age[i] = 0;
    cloud.life[i] = mist ? 0.45 + Math.random() * 0.6 : MAST_LIFE_S;
    cloud.size[i] = mist ? 0.06 + Math.random() * 0.12 : 0.004 + 0.013 * Math.random() ** 3;
    cloud.mist[i] = mist ? HAZE : 0;
    cloud.mast[i] = mist ? 0 : 1;
    cloud.ring[i] = !mist && Math.random() < MAST_RING_ODDS ? 1 : 0;
    backdate(cloud, i, f);
  }
  return Math.min(budget, 1);
}

// The board slapping the water: a sheet thrown out sideways from the low rail,
// as wide as the slap is hard, whatever the speed.
function emitSplash(cloud, budget, f, at) {
  while (budget >= 1 && cloud.count < SPRAY_MAX) {
    budget -= 1;
    const i = cloud.count++;
    const mist = Math.random() < 0.12;
    const along = (Math.random() - 0.5) * at.spanM;
    const side = Math.random() < 0.85 ? at.side : -at.side;
    const hard = 0.5 + 0.5 * at.strength;
    const out = (0.6 + 3 * Math.random()) * hard * side;
    const up = (0.4 + 2.2 * Math.random() ** 1.4) * hard;
    const fwd = f.v * (0.15 + Math.random() * 0.45);
    cloud.x[i] = at.x + f.fx * along * f.ppm;
    cloud.y[i] = at.y + f.fy * along * f.ppm;
    cloud.z[i] = 0.01;
    cloud.vx[i] = (f.fx * fwd + f.rx * out) * f.ppm;
    cloud.vy[i] = (f.fy * fwd + f.ry * out) * f.ppm;
    cloud.vz[i] = up;
    cloud.age[i] = 0;
    cloud.life[i] = mist ? 0.4 + Math.random() * 0.4 : 0.8 + Math.random() * 0.7;
    cloud.size[i] = mist ? 0.05 + Math.random() * 0.1 : 0.006 + 0.016 * Math.random() ** 2;
    cloud.mist[i] = mist ? HAZE : 0;
    cloud.mast[i] = 0;
    cloud.ring[i] = !mist && Math.random() < SIDE_RING_ODDS ? 1 : 0;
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
 * `tip`, when set, is where a wing cuts the surface: `{ x, y, side, strength, fromM, spanM }`
 * with `side` -1 for the left tip and `strength` 0–1 for how far it is out.
 * `rail`, when the board's low rail is in the water, is that edge:
 * `{ x, y, side, gain, spanM }`. `side` is -1 when the rail is to the left.
 * `gain` is how many mast-sheets it throws, and `spanM` is how far along
 * the rail the sheet runs. The mast sheet itself stays the same.
 * `splash`, when the board slaps the water: `{ x, y, side, strength, spanM }`.
 * `level`, near a breaking wave: the height of the water at the board, metres,
 * and `lift`, how far that is over the water the camera stands by. The drops
 * then keep their own place in the air while the board climbs or falls away.
 * `wave`, with the board on its face: the way ahead `f`, to the right `r` and
 * out of the water `n`; `up`, the way up the face; `bend`, how it curves (1/m);
 * `flowMs`, the water's own speed over the ground; `x, y` the board.
 */
export function stepCloud(cloud, dt, src) {
  const step = Math.max(0, Number(dt) || 0);
  // A paused replay passes no time: every droplet hangs where it is, streak and all.
  cloud.frozen = !(step > 0);
  if (cloud.frozen) return;
  const ppm = src.ppm;
  const fx = Math.cos(src.heading);
  const fy = Math.sin(src.heading);
  const rx = -fy;
  const ry = fx;
  const v = Math.max(0, src.speedMs);
  cloud.ppm = ppm;
  const wave = src.wave || null;
  cloud.boardVx = (wave ? wave.f[0] * v + wave.flowMs[0] : fx * v) * ppm;
  cloud.boardVy = (wave ? wave.f[1] * v + wave.flowMs[1] : fy * v) * ppm;
  cloud.boardVz = wave ? wave.f[2] * v + wave.flowMs[2] : 0;
  const level = Number.isFinite(src.level) ? src.level : null;
  const rose = level != null && cloud.level != null ? level - cloud.level : 0;
  cloud.level = level;
  cloud.lift = level != null ? src.lift || 0 : 0;

  const drag = Math.exp(-DRAG * step);
  const hazeDrag = Math.exp(-HAZE_DRAG * step);
  if (cloud.marks.length) {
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
    const haze = cloud.mist[i] === HAZE;
    cloud.vz[i] -= (haze ? HAZE_GRAVITY : GRAVITY) * step;
    cloud.vx[i] *= haze ? hazeDrag : drag;
    cloud.vy[i] *= haze ? hazeDrag : drag;
    cloud.x[i] += cloud.vx[i] * step;
    cloud.y[i] += cloud.vy[i] * step;
    cloud.z[i] += cloud.vz[i] * step;
    cloud.z[i] -= rose;
    let landed = cloud.z[i] < 0;
    if (wave) {
      // The face the board is on, curving away behind it.
      const dx = (cloud.x[i] - wave.x) / ppm;
      const dy = (cloud.y[i] - wave.y) / ppm;
      const dz = cloud.z[i];
      const up = dx * wave.up[0] + dy * wave.up[1] + dz * wave.up[2];
      landed = dx * wave.n[0] + dy * wave.n[1] + dz * wave.n[2] < 0.5 * wave.bend * up * up;
    }
    if (landed && cloud.ring[i] && !(wave && wave.n[2] < 0.8)) splash(cloud, i);
    if (landed || cloud.age[i] > cloud.life[i]) kill(cloud, i);
  }

  // Spray starts once the board is flying and fills in towards top speed.
  const kmh = v * 3.6;
  const speedUp = Math.max(0, Math.min(1, (kmh - 14) / 30));
  const frame = { fx, fy, rx, ry, v, ppm, dt: step };
  const lean = src.rollRad || 0;
  const foil = Math.max(0, src.foil);
  const fresh = cloud.count;
  // The rail goes first, so a full sheet is not crowded out by the mast.
  const rail = src.rail;
  if (rail && rail.gain > 0 && rail.spanM > 0) {
    const gain = rail.gain;
    cloud.railCarry = emit(cloud, cloud.railCarry + speedUp * foil * 2600 * gain * cloud.share * step, frame, {
      x: rail.x, y: rail.y,
      from: -rail.spanM / 2, span: rail.spanM,
      leftOdds: rail.side > 0 ? 0.14 : 0.86,
      throwOut: 0.5 * gain, throwUp: 0.7,
      ringOdds: SIDE_RING_ODDS
    });
  } else {
    cloud.railCarry = 0;
  }
  const slap = src.splash;
  cloud.slapCarry = slap && slap.strength > 0
    ? emitSplash(cloud, cloud.slapCarry + SPLASH_DROPS_PER_S * slap.strength * density * cloud.share * step, frame, slap)
    : 0;
  const mast = src.mast;
  if (mast && mast.upM > 0.02) {
    cloud.carry = emitMast(cloud, cloud.carry + mastDrops(v) * density * cloud.share * foil * step, frame, {
      x: src.x, y: src.y,
      sideM: mast.sideM || 0,
      upM: mast.upM,
      climb: mastClimb(v),
      aftM: mast.aftM || 0
    });
  } else {
    cloud.carry = emit(cloud, cloud.carry + speedUp * foil * SUNK_DROPS_PER_S * cloud.share * step, frame, {
      x: src.x, y: src.y,
      from: -src.chordM, span: src.chordM * 1.4,
      leftOdds: 0.5 + Math.sin(lean) * 0.35,
      throwOut: 0.4, throwUp: 1
    });
  }
  // A wing out of the water cuts a smaller sheet, thrown mostly away from
  // the board.
  const tip = src.tip;
  if (tip && tip.strength > 0) {
    cloud.tipCarry = emit(cloud, cloud.tipCarry + speedUp * foil * Math.min(1, tip.strength) * 1400 * cloud.share * step, frame, {
      x: tip.x, y: tip.y,
      // All along the cut, from the trailing edge to the leading one.
      from: tip.fromM ?? -0.025, span: tip.spanM ?? 0.04,
      leftOdds: tip.side < 0 ? 0.88 : 0.12,
      throwOut: 0.55, throwUp: 0.8,
      ringOdds: SIDE_RING_ODDS
    });
  } else {
    cloud.tipCarry = 0;
  }
  if (wave) ontoWave(cloud, fresh, frame, wave, wave.x, wave.y);
  for (let i = 0; i < cloud.count; i++) {
    const z = (cloud.z[i] + cloud.lift) * ppm;
    if (cloud.x[i] < minX) minX = cloud.x[i];
    if (cloud.x[i] > maxX) maxX = cloud.x[i];
    if (cloud.y[i] < minY) minY = cloud.y[i];
    if (cloud.y[i] > maxY) maxY = cloud.y[i];
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  cloud.bounds = cloud.count
    ? { minX, minY, minZ: level != null ? minZ : Math.max(0, minZ), maxX, maxY, maxZ: maxZ + 0.2 * ppm }
    : null;
}

export function stepSpray(dt, src) {
  stepCloud(spray, dt, src);
}

export function stepGhostSpray(dt, src) {
  stepCloud(ghostSpray, dt, src);
}

/**
 * How deep an eye is in the flying water, 0 to 1: near 1 right in the plume,
 * 0 from HEAR_M away. x and y in world pixels, `z` in metres.
 */
export function sprayAround(x, y, z, clouds = [spray, ghostSpray]) {
  let sum = 0;
  const far = HEAR_M * HEAR_M;
  for (const cloud of clouds) {
    const { ppm, bounds: b } = cloud;
    if (!b || cloud.frozen) continue;
    const reach = HEAR_M * ppm;
    if (x < b.minX - reach || x > b.maxX + reach || y < b.minY - reach || y > b.maxY + reach) continue;
    // Every fourth drop is plenty.
    for (let i = 0; i < cloud.count; i += 4) {
      const dx = (cloud.x[i] - x) / ppm;
      const dy = (cloud.y[i] - y) / ppm;
      const dz = cloud.z[i] - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < far) sum += 1 / (1 + d2) - 1 / (1 + far);
    }
  }
  return 1 - Math.exp(-sum * 4 / (600 * density));
}

export function clearCloud(cloud) {
  cloud.count = 0;
  cloud.bounds = null;
  cloud.level = null;
  cloud.carry = 0;
  cloud.tipCarry = 0;
  cloud.railCarry = 0;
  cloud.slapCarry = 0;
  cloud.marks.length = 0;
}

export function clearSpray() {
  clearCloud(spray);
}

export function clearGhostSpray() {
  clearCloud(ghostSpray);
}
