import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RIDE_NOMINAL_M, RIDE_TUNING, makeWobble, railFloorM, speedScaleAt,
  mastEquivalentM, createRideHeight, createSplash, hullDip
} from './rideHeight.js';

const MAST = 0.85, BEAM = 0.30, CLEAR = 0.07;
const DT = 1 / 60;

function ride(seconds, opts, rh = createRideHeight(7)) {
  const out = [];
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const o = typeof opts === 'function' ? opts(i * DT) : opts;
    out.push(rh.step(DT, { kmh: 40, liftKmh: 15, foil: 1, ...o }).heightM);
  }
  return { out, rh };
}

test('the wobble is smooth, seeded and small', () => {
  const a = makeWobble(3), b = makeWobble(3), c = makeWobble(4);
  let maxStep = 0, maxAbs = 0, differs = false;
  for (let t = 0; t < 60; t += DT) {
    assert.equal(a(t), b(t));
    if (Math.abs(a(t) - c(t)) > 0.05) differs = true;
    maxAbs = Math.max(maxAbs, Math.abs(a(t)));
    maxStep = Math.max(maxStep, Math.abs(a(t + DT) - a(t)));
  }
  assert.ok(differs, 'another seed drifts another way');
  assert.ok(maxAbs <= 1 && maxAbs > 0.5);
  assert.ok(maxStep < 0.03, 'no per-frame jitter');
});

test('steady throttle flies near the nominal height', () => {
  const { out } = ride(30, t => ({ throttle: 0.8, leanDeg: 20 * Math.sin(t) }));
  const lo = Math.min(...out), hi = Math.max(...out);
  assert.ok(lo > RIDE_NOMINAL_M - 0.06 && hi < RIDE_NOMINAL_M + 0.06, `${lo}..${hi}`);
});

test('adding throttle lifts the board, then it settles; easing off dips it', () => {
  const up = ride(4, t => ({ throttle: t < 1 ? 0 : 1 })).out;
  const before = up[59];
  const peak = Math.max(...up.slice(60, 150));
  assert.ok(peak - before > 0.12, `lift ${peak - before}`);
  assert.ok(Math.abs(up[up.length - 1] - before) < 0.07, 'settles back');
  const down = ride(4, t => ({ throttle: t < 1 ? 1 : 0 })).out;
  const dip = Math.min(...down.slice(60, 150));
  assert.ok(down[59] - dip > 0.12, `dip ${down[59] - dip}`);
});

test('the rail floor lifts a low board into the carve', () => {
  const floor55 = railFloorM(55, MAST, BEAM, CLEAR);
  assert.ok(floor55 > 0.6 && floor55 < RIDE_TUNING.breachM);
  assert.ok(railFloorM(0, MAST, BEAM, CLEAR) < 0.1);
  // Dipping at speed and then leaning to 55°, the rail stays out of the water.
  const rh = createRideHeight(7);
  const out = [];
  for (let i = 0; i < 180; i++) {
    const t = i * DT;
    const lean = Math.min(55, t * 60);
    const st = rh.step(DT, {
      throttle: t < 0.5 ? 1 : 0, kmh: 40, liftKmh: 15, foil: 1,
      leanDeg: lean, floorM: railFloorM(lean, MAST, BEAM, CLEAR), clearM: CLEAR
    });
    assert.equal(st.dipM, 0);
    out.push(st.heightM);
  }
  assert.ok(out.at(-1) > floor55 - 0.04 && out.at(-1) < floor55 + 0.08);
  for (let i = 1; i < out.length; i++) assert.ok(Math.abs(out[i] - out[i - 1]) < 0.03, 'no snap');
});

// From a full lean one way to a full lean the other, as hard as the board rolls.
function flick(kmh) {
  const rh = createRideHeight(3);
  let lean = 55;
  let vel = null;
  let last = null;
  let dip = 0;
  let hardest = 0;
  for (let i = 0; i < 420; i++) {
    if (i > 180) lean = Math.max(-55, lean - (lean > 0 ? 110 : lean > -30 ? 60 : 28) * DT);
    const floorM = railFloorM(lean, MAST, BEAM, CLEAR);
    const st = rh.step(DT, { throttle: 0.6, kmh, liftKmh: 15, foil: 1, leanDeg: lean, floorM, clearM: CLEAR });
    if (last != null) {
      const v = (st.heightM - last) / DT;
      if (vel != null && i > 60) hardest = Math.max(hardest, Math.abs(v - vel) / DT);
      vel = v;
    }
    last = st.heightM;
    if (i > 60) dip = Math.max(dip, st.dipM);
  }
  return { dip, hardest };
}

test('a slow, hard switch dips the rail in the water, a fast one stays dry, and neither stops hard', () => {
  const slow = flick(17);
  const fast = flick(35);
  assert.ok(slow.dip > 0.02 && slow.dip < 0.12, slow.dip);
  assert.equal(fast.dip, 0);
  assert.ok(slow.hardest < 25, `${slow.hardest} m/s²`);
  assert.ok(fast.hardest < 25, `${fast.hardest} m/s²`);
});

test('a slap splashes once, where the rail first touched, as hard as it went in', () => {
  const s = createSplash();
  let x = 0;
  const go = dip => s.step(DT, dip, () => ({ x: ++x, y: 0, heading: 0, side: -1 }));
  go(0);
  assert.equal(s.strength, 0);
  for (const d of [0.01, 0.02, 0.04, 0.02, 0.01]) go(d);
  assert.equal(s.x, 1);
  assert.equal(s.strength, 1);
  assert.ok(s.t < 0.1);
  for (let i = 0; i < 20; i++) go(0);
  assert.equal(s.wet, false);
  go(0.01);
  assert.equal(s.x, 2);
  assert.ok(s.strength < 0.5);
});

test('higher is faster: 58, 60 and 61.5 at low, nominal and high on a 60 board', () => {
  assert.equal(speedScaleAt(RIDE_NOMINAL_M), 1);
  assert.ok(Math.abs(60 * speedScaleAt(RIDE_TUNING.lowM) - 58) < 0.05);
  assert.ok(Math.abs(60 * speedScaleAt(RIDE_TUNING.highM) - 61.5) < 0.05);
  assert.ok(speedScaleAt(0.6) > 1 && speedScaleAt(0.3) < 1);
});

test('a carve held up by the floor does not count as riding high', () => {
  assert.equal(mastEquivalentM(0.5, 0, MAST), 0.5);
  const h = railFloorM(55, MAST, BEAM, CLEAR);
  assert.ok(mastEquivalentM(h, 55, MAST) < h);
  assert.ok(Math.abs(mastEquivalentM(h, 55, MAST) - 0.55) < 0.05);
});

test('breach and touchdown flag the extremes only on the foil', () => {
  const rh = createRideHeight(1);
  rh.step(DT, { throttle: 0, foil: 1, kmh: 40 });
  rh.step(DT, { throttle: 0, foil: 1, kmh: 40, push: 3 });
  let breached = false;
  for (let i = 0; i < 60; i++) breached ||= rh.step(DT, { throttle: 0, foil: 1, kmh: 40 }).breach;
  assert.ok(breached);
  const low = createRideHeight(1);
  low.step(DT, { throttle: 0, foil: 1, kmh: 40, push: -4 });
  let touched = false;
  for (let i = 0; i < 60; i++) touched ||= low.step(DT, { throttle: 0, foil: 1, kmh: 40 }).touch;
  assert.ok(touched);
  const water = createRideHeight(1);
  water.step(DT, { throttle: 0, foil: 0, kmh: 5, push: -4 });
  assert.equal(water.step(DT, { foil: 0, kmh: 5 }).touch, false);
});

test('just off the water the foil flies lower', () => {
  const slow = ride(5, { throttle: 0.5, kmh: 16 }).out;
  const fast = ride(5, { throttle: 0.5, kmh: 40 }).out;
  assert.ok(slow.reduce((a, b) => a + b) / slow.length < fast.reduce((a, b) => a + b) / fast.length - 0.1);
});

import { boardPitchDeg, createPitch } from './rideHeight.js';

test('pitch: level at 50 km/h, nose up when slow on the foil, bow up at the hump', () => {
  assert.ok(Math.abs(boardPitchDeg({ kmh: 50, foil: 1 })) < 1e-9);
  assert.ok(boardPitchDeg({ kmh: 60, foil: 1 }) < 0, 'a touch nose down past it');
  const slow = boardPitchDeg({ kmh: 18, foil: 1 });
  assert.ok(slow > 3 && slow <= 4.5, `slow ${slow}`);
  assert.ok(boardPitchDeg({ kmh: 10, foil: 0 }) > 3.5);
  assert.ok(Math.abs(boardPitchDeg({ kmh: 0, foil: 0 })) < 0.01);
});

test('pitch follows the climb, calmer the faster the board goes', () => {
  const up = boardPitchDeg({ kmh: 50, vz: 1, foil: 1 });
  const down = boardPitchDeg({ kmh: 50, vz: -1, foil: 1 });
  assert.ok(up > 2 && up < 2.8, `up ${up}`);
  const slowUp = boardPitchDeg({ kmh: 25, vz: 1, foil: 1 }) - boardPitchDeg({ kmh: 25, foil: 1 });
  assert.ok(slowUp > 7, `slow ${slowUp}`);
  assert.ok(Math.abs(up + down) < 1e-9);
  assert.ok(boardPitchDeg({ kmh: 50, az: 3, foil: 1 }) > 0, 'leads the climb');
});

test('takeoff noses up; settling off the foil stays near flat', () => {
  const takeoff = boardPitchDeg({ kmh: 18, vz: 0.5, foil: 0.5 });
  assert.ok(takeoff > 6 && takeoff < 12, `takeoff ${takeoff}`);
  const settle = boardPitchDeg({ kmh: 13, vz: -0.6, foil: 0.4 });
  assert.ok(settle > -3 && settle < 4, `settle ${settle}`);
});

test('the pitch eases and does not jump on a sudden climb', () => {
  const p = createPitch();
  let z = -0.35, last = 0, maxStep = 0, peak = 0;
  for (let i = 0; i < 180; i++) {
    if (i >= 30 && i < 60) z += 1 / 60; // climb at 1 m/s for half a second
    const d = p.step(1 / 60, z, 50, 1);
    maxStep = Math.max(maxStep, Math.abs(d - last));
    peak = Math.max(peak, d);
    last = d;
  }
  assert.ok(peak > 1.5 && peak < 3, `peak ${peak}`);
  assert.ok(maxStep < 0.2, `step ${maxStep}`);
  assert.ok(Math.abs(last) < 0.5, 'level again');
});

test('riding straight creeps higher; carving or flicking side to side gives it back twice as fast', () => {
  const tune = { ...RIDE_TUNING, wobbleAmpM: 0 };
  const rh = createRideHeight(1, tune);
  const go = (s, lean) => { let st; for (let i = 0; i < s * 60; i++) st = rh.step(DT, { throttle: 0.8, kmh: 40, foil: 1, leanDeg: typeof lean === 'function' ? lean(i * DT) : lean }); return st; };
  go(1, 0);
  const start = rh.state.steadyM;
  go(10, 3);
  assert.ok(Math.abs(rh.state.steadyM - start - 0.1) < 0.005, `climbed ${rh.state.steadyM}`);
  go(30, -2);
  assert.equal(rh.state.steadyM, RIDE_TUNING.steadyMaxM, 'capped');
  go(2.5, 12);
  assert.ok(Math.abs(rh.state.steadyM - (RIDE_TUNING.steadyMaxM - 0.05)) < 0.005, 'a carve gives back 2 cm/s');
  // Small but quick side to side: three switches inside 1.25 s.
  const before = rh.state.steadyM;
  go(2, t => (Math.floor(t / 0.35) % 2 ? 3 : -3));
  assert.ok(rh.state.steadyM < before, 'wiggling gives it back');
  // Slow, small side to side keeps climbing.
  const slow = rh.state.steadyM;
  go(4, t => (Math.floor(t / 1.0) % 2 ? 3 : -3));
  assert.ok(rh.state.steadyM > slow, 'slow weaving still climbs');
});

// A dive at a small lean: the deck comes down to `lowM` and back up.
function dive(kmh, water, dt = DT) {
  const p = createPitch();
  const out = [];
  for (let t = 0; t < 2.4; t += dt) {
    const u = Math.max(0, Math.min(1, (t - 0.6) / 1.1));
    const deckM = 0.5 - 0.48 * Math.sin(Math.PI * u) ** 2;
    p.step(dt, deckM - MAST, kmh, 1, water ? { deckM, leanDeg: 10, halfBeamM: BEAM } : null);
    const d = hullDip(deckM, 10, p.state.deg, BEAM);
    out.push({ t, deg: p.state.deg, climb: p.state.climbMs2, ...d });
  }
  return out;
}

test('a dive puts the nose in first, and the water turns it back up', () => {
  const dry = dive(18, false);
  const wet = dive(18, true);
  const first = wet.find(f => f.dipM > 0);
  assert.ok(first && first.aheadM > 0.8, 'the nose touches first');
  assert.ok(first.deg < 0, 'diving nose down');
  const deepest = a => Math.max(...a.map(f => f.dipM));
  assert.ok(deepest(wet) < deepest(dry) * 0.8, `${deepest(wet)} m against ${deepest(dry)}`);
  const later = wet.find(f => f.t > first.t + 0.3);
  assert.ok(later.deg > first.deg + 4, 'nose up again within 0.3 s');
  assert.ok(Math.max(...wet.map(f => f.climb)) > 0.5, 'and the board is lifted');
  // It settles back instead of ringing, and no frame jumps.
  assert.ok(Math.abs(wet.at(-1).deg - dry.at(-1).deg) < 1.5);
  for (let i = 1; i < wet.length; i++) assert.ok(Math.abs(wet[i].deg - wet[i - 1].deg) < 1.6);
});

test('the nose rocks the same at 30 and 120 frames a second', () => {
  const peak = dt => Math.max(...dive(18, true, dt).map(f => f.deg));
  assert.ok(Math.abs(peak(1 / 30) - peak(1 / 120)) < 1.2, `${peak(1 / 30)} and ${peak(1 / 120)}`);
});

test('a hull clear of the water is not pushed', () => {
  const p = createPitch();
  const q = createPitch();
  for (let i = 0; i < 120; i++) {
    const deckM = 0.5 + 0.05 * Math.sin(i / 15);
    p.step(DT, deckM - MAST, 30, 1, { deckM, leanDeg: 0, halfBeamM: BEAM });
    q.step(DT, deckM - MAST, 30, 1);
  }
  assert.equal(p.state.deg, q.state.deg);
  assert.equal(p.state.climbMs2, 0);
});
