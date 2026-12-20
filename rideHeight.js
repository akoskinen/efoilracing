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
  // Throttle: a full squeeze lifts the board about 19 cm and a full release
  // drops it about 20 cm, then it settles back over a second or two. Pumping
  // it in time can build higher still, into the breach.
  kickUpMs: 1.0,           // m/s of climb per full throttle added
  kickDownMs: 1.1,         // m/s of drop per full throttle taken off
  springHz: 0.45,
  damping: 0.5,
  // Height and speed: the deck height where the mast is 85% and 15% in the
  // water, and the top speed there relative to the nominal.
  lowM: 0.15,
  highM: 0.72,
  lowSpeed: -0.033,
  highSpeed: 0.025,
  // The prop breaches above this and touches down below this.
  breachM: 0.74,
  touchM: 0.06,
  // Lift-off: just off the water the foil flies lower, up to the nominal
  // by this much over the lift-off speed.
  sagKmh: 8,
  sagM: 0.15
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
    heightM: RIDE_NOMINAL_M,
    wobbleM: 0,
    floorM: 0,
    breach: false,
    touch: false
  };

  /**
   * opts.throttle 0..1, opts.leanDeg, opts.kmh, opts.liftKmh, opts.foil 0..1,
   * opts.floorM: the rail floor at this lean (railFloorM).
   * opts.push: an extra climb rate this frame (m/s), for a breach or a touch.
   */
  function step(dt, opts) {
    if (!(dt > 0)) return state;
    state.clock += dt;
    const foil = Math.max(0, Math.min(1, opts.foil ?? 1));
    const throttle = Math.max(0, Math.min(1, opts.throttle ?? 0));
    if (state.lastThrottle != null && foil > 0.5) {
      const d = throttle - state.lastThrottle;
      state.biasVel += d * (d > 0 ? tune.kickUpMs : tune.kickDownMs);
    }
    state.lastThrottle = throttle;
    state.biasVel += opts.push || 0;

    // The damped spring back to the wobble's line, in small steps so a
    // long frame stays stable.
    const w = 2 * Math.PI * tune.springHz;
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const acc = -w * w * state.bias - 2 * tune.damping * w * state.biasVel;
      state.biasVel += acc * h;
      state.bias += state.biasVel * h;
    }
    if (foil < 0.5) {
      // On the water the spring rests, so lift-off starts calm.
      state.bias *= Math.pow(0.02, dt);
      state.biasVel *= Math.pow(0.02, dt);
    }

    const carve = Math.min(1, Math.abs(opts.leanDeg || 0) / tune.carveDeg);
    state.wobbleM = tune.wobbleAmpM * (1 - tune.carveCalm * carve) * wobble(state.clock);
    const over = Math.max(0, (opts.kmh ?? 99) - (opts.liftKmh ?? 15));
    const sag = tune.sagM * Math.max(0, 1 - over / tune.sagKmh);
    let height = RIDE_NOMINAL_M - sag + state.wobbleM + state.bias;

    // Keep the low rail clear: lift the spring itself, so the board eases up
    // into the carve and stays there until the lean comes off.
    state.floorM = opts.floorM ?? 0;
    if (height < state.floorM) {
      const lift = state.floorM - height;
      state.bias += lift;
      if (state.biasVel < 0) state.biasVel = 0;
      height = state.floorM;
    }
    state.heightM = height;
    state.breach = foil > 0.98 && height > tune.breachM;
    state.touch = foil > 0.98 && height < tune.touchM;
    return state;
  }

  function reset() {
    state.bias = 0;
    state.biasVel = 0;
    state.lastThrottle = null;
    state.heightM = RIDE_NOMINAL_M;
    state.breach = false;
    state.touch = false;
  }

  return { state, step, reset };
}
