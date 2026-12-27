// Ride height on the foil: how high the deck flies above the water once the
// board is up. A real rider never holds it exactly. The height drifts with
// small corrections (a seeded, smooth wobble), jumps up when the throttle is
// added and dips when it is eased off (a damped spring kicked by the
// throttle's change, not its level), and is pushed up to keep the low rail
// clear in a carve. Higher on the mast is a little faster; too high and the
// prop breaches and loses thrust, too low and the board touches down.
//
// Heights are the deck above the water with the board level, in real metres.
// The mast is 0.85 m, so 0.5 m (the nominal) has about 41% of it in the water.

export const RIDE_NOMINAL_M = 0.5;

export const RIDE_TUNING = {
  // Wobble: a few slow sines, about ±5 cm, calmer in a carve.
  wobbleAmpM: 0.05,
  wobbleHz: 0.22,          // the middle of the three sines
  carveCalm: 0.5,          // wobble left at full carve is 1 - carveCalm
  carveDeg: 40,            // lean counted as a full carve
  // Throttle: a full squeeze lifts the board about 20 cm, highest after
  // about 0.9 s, and a full release drops it about 21 cm; then it settles
  // back over a second or two. Pumping it in time can build higher still,
  // into the breach.
  kickUpMs: 1.15,          // m/s of climb per full throttle added
  kickDownMs: 1.25,        // m/s of drop per full throttle taken off
  springHz: 0.4,
  damping: 0.5,
  // The foil answers the trigger late and soft: the change starts to tell
  // after throttleDelayS and builds over throttleLagS, as the motor spins up
  // and the board pitches before it climbs.
  throttleDelayS: 0.12,
  throttleLagS: 0.3,
  // Height and speed: the deck height where the mast is 85% and 15% in the
  // water, and the top speed there relative to the nominal.
  lowM: 0.15,
  highM: 0.72,
  lowSpeed: -0.033,
  highSpeed: 0.025,
  // The prop breaches above this.
  breachM: 0.74,
  // The low rail near the water in a carve. The rider brings the board up as
  // the lean comes on, and the foil answers softer the slower it goes, so a
  // hard, slow switch sinks into it and the rail dips in. The water then
  // carries the rail like a cushion. Nothing here is a hard stop.
  carveSlowHz: 0.7,        // how firmly the board is held clear at 15 km/h
  carveFastHz: 2,          // and from 40 km/h
  carveSoftM: 0.06,        // it starts to push this far before the limit
  carveDamping: 0.75,
  carveLead: 0.75,         // how much of the rising limit the rider sees coming
  waterHz: 2.2,            // the rail or the hull in the water
  waterDrag: 9,
  // Rolling fast drops lift, more the slower the board goes.
  rollSinkMs2: 4.5,        // at rollSinkDps and 15 km/h
  rollSinkDps: 110,
  // Lift-off: just off the water the foil flies lower, up to the nominal
  // by this much over the lift-off speed.
  sagKmh: 8,
  sagM: 0.15,
  // Riding steady is easier to fly, so the board creeps higher: while the
  // lean stays within steadyDeg and the rider has not switched sides more
  // than steadySwitches times in steadyWindowS, it climbs steadyRateMs up to
  // steadyMaxM; otherwise it gives that back steadyBackFactor times faster.
  steadyDeg: 5,
  steadySwitches: 2,
  steadyWindowS: 1.25,
  steadySideDeg: 1,        // a lean past this counts as a side
  steadyRateMs: 0.01,
  steadyMaxM: 0.15,
  steadyBackFactor: 2
};

// A seeded random generator, so a wobble can be replayed.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A smooth wobble in -1..1: three sines at unrelated rates near `hz`, with
 * phases from the seed. No two seeds drift the same way.
 */
export function makeWobble(seed, hz = RIDE_TUNING.wobbleHz) {
  const rnd = mulberry32(seed);
  const parts = [0.53, 1, 1.71].map((k, i) => ({
    w: 2 * Math.PI * hz * k * (0.9 + 0.2 * rnd()),
    phase: 2 * Math.PI * rnd(),
    amp: [0.5, 0.35, 0.15][i]
  }));
  return t => parts.reduce((s, p) => s + p.amp * Math.sin(p.w * t + p.phase), 0);
}

/**
 * The height that keeps the low rail clear at a lean: the rail drops
 * halfBeam · sin(lean) below the deck's middle, plus a little clearance.
 * In the deck height the rider would fly level, so it compares with the
 * ride height directly.
 */
export function railFloorM(leanDeg, mastM, halfBeamM, clearanceM) {
  const a = Math.min(Math.abs(leanDeg), 89) * Math.PI / 180;
  // Wing depth at which the low rail just keeps its clearance, turned into
  // the level-flying deck height with the same wing depth.
  const railDepth = mastM * Math.cos(a) - halfBeamM * Math.sin(a) - clearanceM;
  return mastM - railDepth;
}

/** How deep the low rail is in the water in a dip, metres. `floorM` is railFloorM. */
export function railDipM(heightM, floorM, clearanceM) {
  return Math.max(0, floorM - clearanceM - heightM);
}

/**
 * A board slapping the water: where it first touched, how hard, and how long
 * ago. Fed the dip every frame, so a ghost splashes like the rider.
 */
export function createSplash() {
  const s = { wet: false, strength: 0, t: Infinity, x: 0, y: 0, heading: 0, side: 1 };
  s.step = (dt, dipM, at) => {
    s.t += Math.max(0, dt);
    if (dipM > 0.004) {
      if (!s.wet && s.t > 0.15) Object.assign(s, { t: 0, strength: 0 }, at());
      s.wet = true;
      s.strength = Math.max(s.strength, Math.min(1, dipM / 0.035));
    } else if (!(dipM > 0)) {
      s.wet = false;
    }
    return s;
  };
  s.reset = () => { s.wet = false; s.strength = 0; s.t = Infinity; };
  return s;
}

/**
 * The level-flying height with as much mast in the water as this board has
 * at a lean. Leaning puts more mast in the water for the same wing depth, so
 * a carve held up by the rail floor is not counted as riding high.
 */
export function mastEquivalentM(heightM, leanDeg, mastM) {
  const c = Math.max(0.2, Math.cos(Math.min(Math.abs(leanDeg), 89) * Math.PI / 180));
  const inWater = Math.max(0, Math.min(mastM, (mastM - heightM) / c));
  return mastM - inWater;
}

/** Top speed scale at a ride height: 1 at the nominal. */
export function speedScaleAt(heightM, tune = RIDE_TUNING) {
  if (heightM >= RIDE_NOMINAL_M) {
    const u = Math.min(1, (heightM - RIDE_NOMINAL_M) / (tune.highM - RIDE_NOMINAL_M));
    return 1 + tune.highSpeed * u;
  }
  const u = Math.min(1, (RIDE_NOMINAL_M - heightM) / (RIDE_NOMINAL_M - tune.lowM));
  return 1 + tune.lowSpeed * u;
}

/**
 * One board's ride height over time. Call step() every frame while it rides.
 * `foil` is 0 on the water and 1 fully up; the height only moves on the foil.
 */
export function createRideHeight(seed = 1, tune = RIDE_TUNING) {
  const wobble = makeWobble(seed, tune.wobbleHz);
  const state = {
    clock: 0,
    bias: 0,           // the throttle spring, metres
    biasVel: 0,
    lastThrottle: null,
    felt: null,           // the throttle the foil has answered so far
    queue: [],            // recent throttle, for the delay
    heightM: RIDE_NOMINAL_M,
    wobbleM: 0,
    steadyM: 0,
    side: 0,
    switches: [],
    floorM: 0,
    lastFloor: null,
    floorVel: 0,
    lastLean: null,
    dipM: 0,              // how deep the low rail is under water in a dip
    breach: false,
    touch: false
  };

  /**
   * opts.throttle 0..1, opts.leanDeg, opts.kmh, opts.liftKmh, opts.foil 0..1,
   * opts.floorM: the height that keeps the low rail clear at this lean
   * (railFloorM), opts.clearM how far above the water that is, and opts.pin
   * 0..1 how much the rail is the pivot (a rail turn past 55°), which also
   * holds the board down to it.
   * opts.push: an extra climb rate this frame (m/s), for a breach or a touch.
   */
  function step(dt, opts) {
    if (!(dt > 0)) return state;
    state.clock += dt;
    const foil = Math.max(0, Math.min(1, opts.foil ?? 1));
    const asked = Math.max(0, Math.min(1, opts.throttle ?? 0));
    // Delay the trigger, then let the foil follow it over throttleLagS.
    state.queue.push({ t: state.clock, v: asked });
    let delayed = state.queue[0].v;
    while (state.queue.length > 1 && state.clock - state.queue[1].t >= tune.throttleDelayS) state.queue.shift();
    if (state.clock - state.queue[0].t >= tune.throttleDelayS) delayed = state.queue[0].v;
    else delayed = state.felt ?? asked;
    if (state.felt == null) state.felt = asked;
    state.felt += (delayed - state.felt) * (1 - Math.exp(-dt / tune.throttleLagS));
    const throttle = state.felt;
    if (state.lastThrottle != null && foil > 0.5) {
      const d = throttle - state.lastThrottle;
      state.biasVel += d * (d > 0 ? tune.kickUpMs : tune.kickDownMs);
    }
    state.lastThrottle = throttle;
    state.biasVel += opts.push || 0;

    // Steady riding: count side switches in the last steadyWindowS.
    const lean = opts.leanDeg || 0;
    if (Math.abs(lean) > tune.steadySideDeg) {
      const side = Math.sign(lean);
      if (state.side && side !== state.side) state.switches.push(state.clock);
      state.side = side;
    }
    while (state.switches.length && state.clock - state.switches[0] > tune.steadyWindowS) state.switches.shift();
    const steady = Math.abs(lean) <= tune.steadyDeg && state.switches.length <= tune.steadySwitches;
    if (foil < 0.98) state.steadyM = Math.max(0, state.steadyM - tune.steadyRateMs * tune.steadyBackFactor * dt * 4);
    else if (steady) state.steadyM = Math.min(tune.steadyMaxM, state.steadyM + tune.steadyRateMs * dt);
    else state.steadyM = Math.max(0, state.steadyM - tune.steadyRateMs * tune.steadyBackFactor * dt);

    const carve = Math.min(1, Math.abs(lean) / tune.carveDeg);
    state.wobbleM = tune.wobbleAmpM * (1 - tune.carveCalm * carve) * wobble(state.clock);
    const over = Math.max(0, (opts.kmh ?? 99) - (opts.liftKmh ?? 15));
    const sag = tune.sagM * Math.max(0, 1 - over / tune.sagKmh);
    const line = RIDE_NOMINAL_M - sag + state.steadyM + state.wobbleM;

    // The limit the lean sets, and how fast it is coming up.
    const floor = opts.floorM ?? 0;
    const clear = opts.clearM ?? 0;
    const pin = opts.pin ?? 0;
    const seen = state.lastFloor == null ? 0 : Math.max(-2, Math.min(2, (floor - state.lastFloor) / dt));
    state.floorVel += (seen - state.floorVel) * (1 - Math.exp(-dt / 0.08));
    state.lastFloor = floor;
    state.floorM = floor;
    const rollDps = state.lastLean == null ? 0 : Math.abs(lean - state.lastLean) / dt;
    state.lastLean = lean;
    const fast = Math.max(0, Math.min(1, ((opts.kmh ?? 99) - 15) / 25));
    const sink = foil * tune.rollSinkMs2 * (1 - fast) * Math.min(1, rollDps / tune.rollSinkDps) ** 2;

    // Springs and dampers only, in small steps so a long frame stays stable:
    // back to the line, up off the limit, and off the water itself.
    const w = 2 * Math.PI * tune.springHz;
    const wc = 2 * Math.PI * (tune.carveSlowHz + (tune.carveFastHz - tune.carveSlowHz) * fast);
    const ww = 2 * Math.PI * tune.waterHz;
    const soft = tune.carveSoftM;
    const n = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const vel = state.biasVel;
      let acc = -w * w * state.bias - 2 * tune.damping * w * vel - sink;
      const gap = floor - (line + state.bias);
      const near = gap <= -soft ? 0 : gap >= soft ? gap : (gap + soft) ** 2 / (4 * soft);
      const hold = Math.max(Math.min(1, near / soft), pin);
      acc += wc * wc * (pin * gap + (1 - pin) * near)
        - 2 * tune.carveDamping * wc * hold * (vel - tune.carveLead * state.floorVel);
      const deep = gap - clear;
      if (deep > 0) acc += ww * ww * deep - tune.waterDrag * Math.min(1, deep / 0.05) * Math.min(0, vel);
      state.biasVel += acc * h;
      state.bias += state.biasVel * h;
    }
    if (foil < 0.5) {
      // On the water the spring rests, so lift-off starts calm.
      state.bias *= Math.pow(0.02, dt);
      state.biasVel *= Math.pow(0.02, dt);
    }
    const height = line + state.bias;
    state.dipM = foil > 0.98 && pin === 0 ? railDipM(height, floor, clear) : 0;
    state.heightM = height;
    state.breach = foil > 0.98 && height > tune.breachM;
    state.touch = state.dipM > 0.004;
    return state;
  }

  function reset() {
    state.bias = 0;
    state.biasVel = 0;
    state.lastThrottle = null;
    state.felt = null;
    state.queue.length = 0;
    state.steadyM = 0;
    state.side = 0;
    state.switches.length = 0;
    state.heightM = RIDE_NOMINAL_M;
    state.lastFloor = null;
    state.floorVel = 0;
    state.lastLean = null;
    state.dipM = 0;
    state.breach = false;
    state.touch = false;
  }

  return { state, step, reset };
}

// Board pitch. A foil climbs when its angle of attack rises and sinks when it
// falls, so the board's pitch is the wing's flight path (climb over speed)
// plus the angle of attack it needs: more at low speed, since lift grows with
// speed squared, and more for a moment while the climb speeds up. On the
// water the hull's bow rises as it pushes through the hump before planing.
export const PITCH_TUNING = {
  alphaRefDeg: 1.5,        // angle of attack at the reference speed
  refKmh: 50,              // the board flies level here
  alphaMaxDeg: 6,          // near the stall, just off the water
  liftAlphaMaxDeg: 3,      // most extra angle a climb or a dip asks for
  hullPeakDeg: 4,          // bow up on the water, at the hump
  hullPeakKmh: 10,
  hullWidthKmh: 6,
  minKmh: 7,               // below this the flight path is not counted
  maxDeg: 12,
  // Fast, a small pitch is already a hard climb, so the rider's pitch
  // moves less: the climb and dip part shrinks from calmFromKmh, to half
  // by calmFromKmh + calmSpanKmh.
  calmFromKmh: 25,
  calmSpanKmh: 30,
  // How quickly the board follows: the wing's climb is smoothed over
  // motionTauS, and the pitch eases toward its target over tauS.
  motionTauS: 0.15,
  tauS: 0.28
};

const G = 9.81;
const DEG = 180 / Math.PI;

/**
 * Nose-up pitch in degrees from how the wing moves.
 * kmh: speed over the water; vz: the wing's climb (m/s, up positive);
 * az: its vertical acceleration (m/s²); foil: 0 on the water, 1 flying.
 */
export function boardPitchDeg({ kmh = 0, vz = 0, az = 0, foil = 1 }, tune = PITCH_TUNING) {
  const v = Math.max(tune.minKmh, kmh) / 3.6;
  const refV = tune.refKmh / 3.6;
  const alpha = Math.min(tune.alphaMaxDeg, tune.alphaRefDeg * (refV / v) ** 2);
  const trim = alpha - tune.alphaRefDeg;
  const lean = Math.max(-tune.liftAlphaMaxDeg, Math.min(tune.liftAlphaMaxDeg, alpha * az / G));
  let gamma = Math.atan2(vz, v) * DEG;
  // A foil losing its lift as it slows mushes down nose-up, it does not dive.
  if (vz < 0) gamma *= foil;
  const ramp = Math.min(1, Math.max(0, kmh / 3));
  const hull = tune.hullPeakDeg * ramp * Math.exp(-(((kmh - tune.hullPeakKmh) / tune.hullWidthKmh) ** 2));
  const calm = 1 / (1 + Math.max(0, kmh - tune.calmFromKmh) / tune.calmSpanKmh);
  const pitch = foil * (trim + lean * calm) + (1 - foil) * hull + gamma * calm;
  return Math.max(-tune.maxDeg, Math.min(tune.maxDeg, pitch));
}

// The board floats. When it dives, its nose is the first thing in the water,
// more than a metre ahead of the mast, and the water pushes it back up: a
// little by buoyancy, more by the speed it meets the water with. That turns
// the board nose-up about the wing while the tail goes on sinking, and the
// steeper wing then flies it out. Forces are newtons on the hull, a slice at
// a time, so how hard it rocks follows from the dive, the lean and the speed.
export const HULL_TUNING = {
  thickM: 0.1,
  planeLift: 0.12,         // lift coefficient of the wet nose running forward
  entryDrag: 2600,         // N per m² wetted and m/s of sinking
  inertia: 26,             // kg m², the board and the share of the rider that turns with it
  returnHz: 0.75,          // the foil and the rider bring the pitch back
  returnDamping: 0.6,
  waterDamping: 5,         // extra calm while the hull is wet, 1/s
  massKg: 110,
  heaveShare: 0.5,         // how much of the push also lifts the whole board
  foilShare: 0.12,         // how much of the steeper wing's lift the rider lets through
  maxDeg: 14
};

// Slices of the hull: metres ahead of the wing, and the half beam there as a
// share of the widest. The Laird 5'2 is 1.575 m, its middle 0.384 m ahead.
const HULL_SLICE_M = 0.225;
const HULL_SLICES = [
  [1.06, 0.59], [0.835, 0.875], [0.61, 0.98], [0.385, 1], [0.16, 0.945], [-0.065, 0.82], [-0.29, 0.555]
];

/**
 * How deep the lowest edge of the hull is in the water and how far ahead of
 * the wing that is. deckM: the underside's height over the water at the mast.
 */
export function hullDip(deckM, leanDeg, pitchDeg, halfBeamM) {
  const roll = Math.abs(leanDeg) / DEG;
  const rise = Math.sin(pitchDeg / DEG) * Math.cos(roll);
  let dipM = 0;
  let aheadM = 0;
  for (const [x, beam] of HULL_SLICES) {
    const d = halfBeamM * beam * Math.sin(roll) - deckM - x * rise;
    if (d > dipM) { dipM = d; aheadM = x; }
  }
  return { dipM, aheadM };
}

// The water's push on the hull: total lift and its turning moment, nose up.
function hullPush(out, deckM, sinkMs, leanDeg, pitchRad, pitchVel, ms, halfBeamM, tune) {
  const roll = Math.abs(leanDeg) / DEG;
  const c = Math.cos(roll);
  const sn = Math.max(0.05, Math.sin(roll));
  const rise = Math.sin(pitchRad) * c;
  out.lift = 0;
  out.moment = 0;
  out.wet = 0;
  for (const [x, beam] of HULL_SLICES) {
    const b = halfBeamM * beam;
    const d = b * sn - deckM - x * rise;
    if (d <= 0) continue;
    const area = Math.min(2 * b * d, d * d / (2 * sn * Math.max(0.2, c)), 2 * b * tune.thickM);
    const wetted = Math.min(2 * b, d / sn) * HULL_SLICE_M;
    const down = Math.max(0, sinkMs - x * c * pitchVel);
    // Only the bow is curved up to meet the water; the flat aft runs along it.
    const bow = Math.max(0, Math.min(1, (x - 0.2) / 0.6));
    const f = 1000 * G * area * HULL_SLICE_M
      + 500 * ms * ms * tune.planeLift * bow * wetted
      + tune.entryDrag * wetted * down;
    out.lift += f * c;
    out.moment += f * x * c;
    out.wet += 1 / HULL_SLICES.length;
  }
  return out;
}

/**
 * Follows one board's wing height every frame and eases the pitch toward
 * boardPitchDeg, as a board with weight on it does (PITCH_TUNING.tauS).
 */
export function createPitch(tune = PITCH_TUNING, hull = HULL_TUNING) {
  const s = { lastZ: null, vz: 0, az: 0, rideDeg: 0, rock: 0, rockVel: 0, lastDeck: null, climbMs2: 0, deg: 0 };
  const push = { lift: 0, moment: 0, wet: 0 };
  /**
   * `at`, on the foil: { deckM, leanDeg, halfBeamM }, where the hull is over
   * the water. Leave it out off the foil and in a rail turn.
   * Afterwards s.climbMs2 is how hard the water's push lifts the board.
   */
  function step(dt, wingZ, kmh, foil, at = null) {
    if (!(dt > 0)) return s.deg;
    if (s.lastZ == null) s.lastZ = wingZ;
    const k = 1 - Math.exp(-dt / tune.motionTauS);
    const vz = s.vz + ((wingZ - s.lastZ) / dt - s.vz) * k;
    s.az += ((vz - s.vz) / dt - s.az) * k;
    s.vz = vz;
    s.lastZ = wingZ;
    const target = boardPitchDeg({ kmh, vz: s.vz, az: s.az, foil }, tune);
    s.rideDeg += (target - s.rideDeg) * (1 - Math.exp(-dt / tune.tauS));

    // The water rocks the board on top of that, in small steps.
    const sink = at && s.lastDeck != null ? Math.max(-3, Math.min(3, (s.lastDeck - at.deckM) / dt)) : 0;
    s.lastDeck = at ? at.deckM : null;
    const w = 2 * Math.PI * hull.returnHz;
    const n = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / n;
    let lift = 0;
    for (let i = 0; i < n; i++) {
      push.lift = push.moment = push.wet = 0;
      if (at) hullPush(push, at.deckM, sink, at.leanDeg, s.rideDeg / DEG + s.rock, s.rockVel, kmh / 3.6, at.halfBeamM, hull);
      s.rockVel += (push.moment / hull.inertia - w * w * s.rock
        - (2 * hull.returnDamping * w + hull.waterDamping * push.wet) * s.rockVel) * h;
      s.rock += s.rockVel * h;
      lift += push.lift / n;
    }
    const most = hull.maxDeg / DEG;
    if (s.rock > most) { s.rock = most; s.rockVel = Math.min(0, s.rockVel); }
    const v = Math.max(tune.minKmh, kmh) / tune.refKmh;
    const alpha = Math.min(tune.alphaMaxDeg, tune.alphaRefDeg / (v * v));
    s.climbMs2 = at
      ? hull.heaveShare * lift / hull.massKg + hull.foilShare * G * Math.max(0, s.rock) * DEG / alpha
      : 0;
    s.deg = s.rideDeg + s.rock * DEG;
    return s.deg;
  }
  function reset() {
    Object.assign(s, { lastZ: null, vz: 0, az: 0, rideDeg: 0, rock: 0, rockVel: 0, lastDeck: null, climbMs2: 0, deg: 0 });
  }
  return { state: s, step, reset };
}
