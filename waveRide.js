////////////////////////////////////////////////////////////
// waveRide.js — a foil on a breaking wave, in the air, and in a crash.
//
// Antti, 23 December 2026: on a vertical or overhanging wall the board had
// no place to be, and it stuck to the water like glue. Three states now:
//
// 'face'  The board runs along the wave's own surface. Its place is a
//         distance along the section (surf.js), so a wall, a ceiling and the
//         flat are all the same road. Unrolled, that road is the flat sea the
//         game always had: `heading` and the turning are unchanged.
// 'air'   What holds a board to a road that curves is the foil's lift. Where
//         the road falls away faster than gravity pulls, or the board is
//         upside down and too slow, the lift it needs turns negative. A rider
//         has no straps, so it leaves, and flies as anything thrown does.
// 'down'  A landing too hard or too crooked, or a tube that shut on the
//         rider. The board tumbles, floats up and is ready again.
//
// World axes: x and y on the map in metres, z up. A board is three unit
// vectors: f its nose, u its top, r its right (u x f).
////////////////////////////////////////////////////////////

import { SURF_CREST_Q, SURF_OFF, SURF_SHUT_S, SURF_TIP_Q, roadAt, roadFrom, surfCut, surfFrame, surfSlice } from './surf.js';

const G = 9.81;

export const WAVE_TUNING = {
  // Water runs up the face at the wave's speed at its foot and slower the
  // higher it gets, as it must to climb (c² - 2gz). This much is left on top.
  flowLeft: 0.12,
  feelM: 0.6,            // the wing and the rider's legs round off this much
  holdMs2: 2.5,          // the foil can pull down this hard, no more
  // And push up this hard at 40 km/h, less when slower. A bend sharper than
  // that ploughs the board through the water and costs speed.
  liftMs2: 42,
  liftAtMs: 11,
  ploughS: 0.35,
  slackM: 0.32,          // the mast slides this far out before the wing is free
  slipS: 0.35,           // a hull on a slope slides down it
  // The mast and the rider's legs are a spring. A wave no higher than the mast
  // passes under the hull, and white water is half air: it gives way.
  firmM: [0.5, 2.4],     // how high a wave must stand to carry the board as it is
  springS: 6,            // how fast the spring answers, 1/s
  roomM: [0.2, 0.25, 0.35], // how far it gives: a hull, more on the foil, more in foam
  tiltS: 0.28,
  carryS: 0.45,          // white water takes hold of the board over this long
  rockRad: [0.34, 0.2],  // and rolls and pitches it this much, once it is over the deck
  deckM: 0.5,
  // In the air.
  airDrag: 0.012,
  alignPerS: 3.2,        // how the rider brings the board level again
  spinShare: 0.4,        // how much of its turning it keeps as it leaves
  spinMost: 3.2,
  spinLossS: 0.7,
  yawRadS: 1.5,          // steering in the air, more the longer it lasts
  yawMoreRadS2: 1.5,
  // Landing.
  softMs: 4,
  hardMs: 9.5,           // a drop of 4.6 m onto flat water
  tiltDeg: 55,
  yawDeg: 65,
  shutS: 0.8,            // this long after the tube starts to close it lands on the rider
  // A crash.
  downS: 3.2,
  rightS: 1.3
};

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const RAD = Math.PI / 180;

/** Turn `v` by the turn vector `w` (axis times angle). */
function turned(v, w) {
  const a = Math.hypot(w[0], w[1], w[2]);
  if (a < 1e-9) return v;
  const k = [w[0] / a, w[1] / a, w[2] / a];
  const c = Math.cos(a);
  const kv = cross(k, v);
  const d = dot(k, v) * (1 - c);
  return [0, 1, 2].map(i => v[i] * c + kv[i] * Math.sin(a) + k[i] * d);
}

/** A board's three vectors from its nose and roughly its top. */
export function boardAxes(f, u) {
  const nose = unit(f);
  const top = unit(add(u, nose, -dot(u, nose)));
  return { f: nose, u: top, r: cross(top, nose) };
}

/** Lean to the right by `rad`, then nose up by `pitch`. */
export function leanAxes(ax, rad, pitch = 0) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const u = add([ax.u[0] * c, ax.u[1] * c, ax.u[2] * c], ax.r, s);
  const r = add([ax.r[0] * c, ax.r[1] * c, ax.r[2] * c], ax.u, -s);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  return {
    f: add([ax.f[0] * cp, ax.f[1] * cp, ax.f[2] * cp], u, sp),
    u: add([u[0] * cp, u[1] * cp, u[2] * cp], ax.f, -sp),
    r
  };
}

/**
 * Where the wing is, metres from the board's spot on the water. `ax` are the
 * board's leaned axes, `hang` the water's normal, `alongM` how far the wing is
 * along it (down is negative) and `sideM` how far to the right along the
 * water. To the right of the water, not of the leaned board: that lifted a
 * board leaning at a standstill clean off the water.
 */
export function craftWing(ax, hang, alongM, sideM) {
  return add(hang.map(v => v * alongM), boardAxes(ax.f, hang).r, sideM);
}

/** How fast the water runs up the section at height `z` (in wave heights). */
export function waterFlow(speed, z, tune = WAVE_TUNING) {
  return speed * Math.sqrt(clamp(1 - z / 1.1, tune.flowLeft, 1.2));
}

/** Whether the lip stands out from the wave at `T`, with an edge to go off. */
const thrown = T => T >= 0 && T < SURF_SHUT_S[1] - 0.5;

const smooth = (lo, hi, v) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

/** How much of the water at a spot is the rolling white water of a broken wave, 0..1. */
const frothAt = at => smooth(0.25, 0.75, at.foam) * smooth(SURF_SHUT_S[0], SURF_SHUT_S[1], at.T);
/** How high the wave stands there, metres: a broken one is a lower heap. */
const reliefAt = at => at.h * (1 - 0.45 * smooth(SURF_SHUT_S[0], SURF_SHUT_S[1], at.T));

const pt = {};
/** A point on the wave in its own axes (ahead, along the crest, up), metres. */
function onWave(p, w, across, road, back) {
  const sl = surfSlice(p, w, across);
  if (!sl || sl.h < 0.05) return null;
  const cut = surfCut(sl.T, p.shape);
  let a = back ? roadFrom(cut, road / sl.h, true).a : road / sl.h;
  if (!back && thrown(sl.T)) a = Math.max(a, cut.a[SURF_TIP_Q]);
  const g = roadAt(cut, a, pt);
  return [g.u * sl.h + sl.crest, across, g.z * sl.h, g.foam];
}

/**
 * The surface under a board on a wave. `road` is its distance along the
 * section in metres (or u on the back). Everything is in map axes.
 * Null where the wave has run out.
 */
export function waveSurface(p, w, across, road, back, heading, tune = WAVE_TUNING) {
  const sl = surfSlice(p, w, across);
  if (!sl || sl.h < 0.3) return null;
  const cut = surfCut(sl.T, p.shape);
  const h = sl.h;
  const a = back ? roadFrom(cut, road / h, true).a : road / h;
  const e = Math.max(0.06, tune.feelM / h);
  // The lip's two sides meet at its tip, and neither feels the other.
  const tip = thrown(sl.T) ? cut.a[SURF_TIP_Q] : null;
  const from = tip != null && !back ? Math.max(a - e, tip) : a - e;
  const to = tip != null && back ? Math.min(a + e, tip) : a + e;
  const [m, m1, m2] = [roadAt(cut, a, {}), roadAt(cut, from, {}), roadAt(cut, to, {})];
  const whole = a - from > e / 2 && to - a > e / 2;
  // The way ahead along the section, and how it bends, rounded off.
  const t1 = [m.u - m1.u, m.z - m1.z];
  const t2 = [m2.u - m.u, m2.z - m.z];
  const l1 = Math.hypot(...t1) || 1;
  const l2 = Math.hypot(...t2) || 1;
  const span = Math.max(e, (to - from) / 2) * h;
  const bend = whole ? [(t2[0] / l2 - t1[0] / l1) / span, (t2[1] / l2 - t1[1] / l1) / span] : [0, 0];
  let ta = unit([m2.u - m1.u, 0, m2.z - m1.z]);
  const es = 0.5;
  const p1 = onWave(p, w, across - es, road, back);
  const p2 = onWave(p, w, across + es, road, back);
  const E = p1 && p2 ? [p2[0] - p1[0], 2 * es, p2[2] - p1[2]].map(v => v / (2 * es)) : [-sl.lean, 1, 0];
  // Never let the peel tilt it past what a wing can feel.
  E[0] = clamp(E[0], -1.5, 1.5);
  E[2] = clamp(E[2], -1.5, 1.5);
  const n = unit(cross(ta, E));
  const cos = Math.cos(heading) * p.dx + Math.sin(heading) * p.dy;
  const sin = -Math.cos(heading) * p.dy + Math.sin(heading) * p.dx;
  const ahead = cos + sl.lean * sin;
  let f = add([ta[0] * ahead, 0, ta[2] * ahead], E, sin);
  const long = Math.hypot(...f) || 1;
  f = f.map(v => v / long);
  const map = v => [v[0] * p.dx - v[1] * p.dy, v[0] * p.dy + v[1] * p.dx, v[2]];
  const along = m.u * h + sl.crest;
  return {
    h, T: sl.T, a, z: m.z * h, u: m.u * h, foam: m.foam,
    x: p.x + (p.dx * along - p.dy * across) * p.ppm,
    y: p.y + (p.dy * along + p.dx * across) * p.ppm,
    n: map(n), f: map(f), up: map([-ta[0], 0, -ta[2]]), down: ta[2],
    // How the road bends toward the board's side of the water, 1/m.
    bend: bend[0] * n[0] + bend[1] * n[2],
    ahead: ahead / long, sin: sin / long,
    flow: waterFlow(p.speed, m.z, tune), z01: m.z
  };
}

/**
 * The rhythm of a jump: squeeze the throttle three times in time, then pull
 * it all the way. step() gives the jump's strength, 0..1, on that pull.
 */
export function createPump() {
  const s = { clock: 0, count: 0, last: -9, low: true, armed: false };
  s.step = (dt, throttle, ready) => {
    s.clock += dt;
    if (!ready || s.clock - s.last > 1.3) s.count = 0;
    if (throttle < 0.35) s.low = true;
    let go = 0;
    if (s.low && throttle > 0.55) {
      const gap = s.clock - s.last;
      s.low = false;
      s.count = ready && gap > 0.28 && gap < 1.3 ? s.count + 1 : ready ? 1 : 0;
      s.last = s.clock;
      s.armed = s.count > 3;
    }
    // A trigger takes a moment to reach the stop.
    if (s.armed && s.clock - s.last > 0.2) s.armed = false;
    if (s.armed && throttle > 0.96) {
      go = Math.min(1, 0.6 + 0.2 * (s.count - 4));
      s.count = 0;
      s.armed = false;
    }
    return go;
  };
  s.reset = () => { s.count = 0; s.low = true; s.armed = false; };
  return s;
}

/**
 * One rider's board. `sea` in each call: { place, waves, ppm, heightAt(x, y),
 * swellAt(x, y) }, heights in metres; place and waves are left out where no
 * wave breaks.
 */
export function createWaveRide(tune = WAVE_TUNING, random = Math.random) {
  const s = {
    mode: 'off',
    wave: 0, across: 0, road: 0, back: false,
    at: null,               // the last waveSurface
    gap: 0, gapV: 0, z: 0,
    v: [0, 0, 0], ax: boardAxes([1, 0, 0], [0, 0, 1]), spin: [0, 0, 0],
    t: 0, pop: 0, topM: 0, why: '', wetS: 0,
    last: null, climb: 0,   // the plain sea's height a frame ago, and how fast it rises
    fresh: true,            // `climb` is not known yet
    inside: 0,
    drift: 0,               // m/s the board gained on the water this frame, see ride()
    over: null,             // the way it goes over the ground, m/s
    flow: null,
    scrub: 0,               // m/s² the board loses ploughing round a sharp bend
    soft: null,             // the board on its spring, see cushion()
    carry: 0,               // how much of a hold white water has on it
    clock: 0,
    // What just happened: { kind: 'leave' | 'land' | 'crash' | 'up', hit }.
    event: null
  };
  const busy = () => s.mode === 'air' || s.mode === 'down';

  function reset() {
    Object.assign(s, { mode: 'off', gap: 0, gapV: 0, last: null, climb: 0, event: null, inside: 0, at: null, flow: null, over: null, drift: 0, soft: null, carry: 0 });
  }

  /** Off the water at `v`, turning with `spin`, from where the board is drawn. */
  function leave(v, spin, z, why) {
    Object.assign(s, { mode: 'air', soft: null, carry: 0, v: [...v], spin: [...spin], z, t: 0, topM: 0, why, gap: 0, gapV: 0, inside: 0, event: { kind: 'leave' } });
  }

  function crash(why, v, hit = 1) {
    const k = 4 + 4 * hit;
    Object.assign(s, {
      mode: 'down', soft: null, carry: 0, t: 0, wetS: 0, why, v: [...v], gap: 0, gapV: 0, inside: 0,
      spin: add(s.spin, [k * (random() - 0.5) * 2, k * (random() - 0.5) * 2, k * (random() - 0.5)], 1),
      event: { kind: 'crash', hit }
    });
  }

  /**
   * Take the board onto the wave under it, if there is one. `lateM` is how far
   * the wave ran since the board was put there: without it, the first step on
   * the wave threw the board that much forward.
   */
  function board(sea, x, y, lateM = 0) {
    const fr = sea.place ? surfFrame(sea.place, sea.waves, x, y) : null;
    if (!fr) return false;
    const u = fr.u + lateM;
    const from = roadFrom(surfCut(fr.T, sea.place.shape), u / fr.h);
    Object.assign(s, { mode: 'face', px: null, flow: null, wave: fr.w.i, across: fr.across, back: from.back, road: from.back ? u : from.a * fr.h });
    return true;
  }

  /**
   * The board does not take every shape of the water. `at` is the surface
   * under it; what comes back is the same with the height and the way it faces
   * as the board feels them. A high wall is felt as it is.
   */
  function cushion(dt, at, foil) {
    const froth = frothAt(at);
    const tall = reliefAt(at);
    if (!s.soft) s.soft = { z: at.z, v: 0, was: at.z, n: at.n, froth: 0, firm: smooth(...tune.firmM, tall) };
    const c = s.soft;
    s.clock += dt;
    c.froth += (froth - c.froth) * (1 - Math.exp(-dt / 0.2));
    const firm = smooth(...tune.firmM, tall) * (1 - 0.85 * c.froth);
    c.firm += (firm - c.firm) * (1 - Math.exp(-dt / 0.2));
    const room = tune.roomM[0] + tune.roomM[1] * foil + tune.roomM[2] * c.froth;
    const rate = dt > 0 ? clamp((at.z - c.was) / dt, -12, 12) : 0;
    c.was = at.z;
    const w = tune.springS;
    for (let i = 0; i < 2; i++) {
      const off = at.z - c.z;
      const past = Math.max(0, Math.abs(off) - room);
      const stop = Math.min(1, past / 0.25);
      c.v += (w * w * off - 1.8 * w * c.v + stop * (70 * past * Math.sign(off) + 14 * (rate - c.v))) * dt / 2;
      c.z += c.v * dt / 2;
    }
    const k = c.firm;
    const near = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    c.n = unit(near(c.n, at.n, 1 - Math.exp(-dt / tune.tiltS)));
    let n = unit(near(c.n, at.n, k));
    // White water higher than the deck has the hull in it, and throws it about.
    const rock = c.froth * smooth(tune.deckM * foil * 0.8, tune.deckM * foil + 1.1, tall);
    if (rock > 0) {
      const t = s.clock;
      const side = unit(cross(at.f, n));
      n = unit(add(add(n, side, rock * tune.rockRad[0] * (0.6 * Math.sin(2.3 * t) + 0.4 * Math.sin(3.9 * t + 1.3))),
        at.f, rock * tune.rockRad[1] * (0.6 * Math.sin(1.9 * t + 0.7) + 0.4 * Math.sin(4.3 * t))));
    }
    return {
      ...at, n, f: unit(add(at.f, n, -dot(at.f, n))), bend: at.bend * k,
      z: c.z + (at.z - c.z) * k + rock * 0.09 * Math.sin(3.1 * s.clock + 2)
    };
  }

  /**
   * One frame on the water, wave or not. `o`: x, y (map px), heading, ms
   * (speed), foil 0..1, ax (the axes the board is drawn in). Gives the new
   * place { x, y } on a wave, or null where the plain sea is under the board.
   */
  function ride(dt, sea, o) {
    s.event = null;
    s.scrub = 0;
    s.drift = 0;
    s.over = null;
    // Put somewhere else since the last frame: start afresh there.
    if (s.mode === 'face' && s.px != null && Math.hypot(o.x - s.px, o.y - s.py) > 3 * sea.ppm) reset();
    if (s.mode !== 'face' && !board(sea, o.x, o.y, sea.place ? sea.place.speed * dt : 0)) return level(dt, sea, o);
    const p = sea.place;
    const w = p && sea.waves.find(v => v.i === s.wave);
    let at = w && waveSurface(p, w, s.across, s.road, s.back, o.heading, tune);
    if (!at) { Object.assign(s, { mode: 'off', at: null, last: null, soft: null, carry: 0 }); return null; }

    // Along the road: the board's own way, less the water running up it.
    let go = o.ms * at.ahead - at.flow;
    // Broken water takes the board with it.
    // It takes hold bit by bit, and of a foil only what reaches the hull.
    const held = at.T > 2.6 && Math.abs(at.u) < 1.4 * at.h ? 1 - 0.85 * o.foil * (1 - smooth(tune.deckM, tune.deckM + 1.3, reliefAt(at))) : 0;
    s.carry += (held - s.carry) * (1 - Math.exp(-dt / tune.carryS));
    if (s.carry > 0.001) go += Math.max(0, 0.9 * at.foam * p.speed - at.flow - go) * s.carry;
    // A hull slides down a slope that a foil holds on to.
    go += -G * at.down * tune.slipS * (1 - 0.9 * o.foil) * (1 - at.ahead ** 2);
    // Asked for again: there is only one, and the slopes beside it used it.
    const cut = surfCut(at.T, p.shape);
    const h = at.h;
    if (s.back) {
      const a = at.a + go * dt / h;
      s.road = roadAt(cut, a, pt).u * h;
      if (a >= cut.a[SURF_CREST_Q] && at.T < 0) Object.assign(s, { back: false, road: a * h });
      else if (a >= cut.a[SURF_TIP_Q] - 0.04 && at.T >= 0) s.gap = Infinity;
    } else {
      s.road += go * dt;
      const lip = thrown(at.T);
      const end = cut.a[lip ? SURF_TIP_Q : SURF_CREST_Q];
      if (s.road / h < end + (lip ? 0.04 : 0)) {
        if (lip) s.gap = Infinity;
        else Object.assign(s, { back: true, road: roadAt(cut, s.road / h, pt).u * h });
      }
    }
    s.across += o.ms * at.sin * dt;
    at = waveSurface(p, w, s.across, s.road, s.back, o.heading, tune);
    if (!at || at.u > SURF_OFF[1] * at.h || at.u < SURF_OFF[0] * at.h) {
      // The section's shape ends just past here, and a fast board can be over
      // the end within the frame: it goes the whole way all the same.
      const past = at && s.back ? (s.road - at.u) * sea.ppm : 0;
      const out = at ? { x: at.x + p.dx * past, y: at.y + p.dy * past } : null;
      Object.assign(s, { mode: 'off', at: null, last: null, gap: 0, gapV: 0, soft: null, carry: 0 });
      return out;
    }
    at = cushion(dt, at, o.foil);
    s.at = at;
    // The water runs slower high on the wave, but the board has a weight of its
    // own and does not slow or speed up with it: what changes is how fast it
    // goes through the water. A hull lies in the water and goes along.
    if (s.flow != null) s.drift = clamp(at.ahead * (at.flow - s.flow), -0.4, 0.4) * o.foil;
    s.flow = at.flow;
    s.over = add(add(at.f.map(c => c * o.ms), at.up, at.flow), [p.dx, p.dy, 0], p.speed);

    // What the foil must hold: gravity across the road, and the road's bend.
    const lift = go * go * at.bend + G * at.n[2];
    const most = tune.liftMs2 * Math.min(1, (o.ms / tune.liftAtMs) ** 2) + G * 1.3;
    s.scrub = Math.min(o.ms * 3, Math.max(0, lift - most) * tune.ploughS);
    // Rolling white water pushes a slow board, it does not throw it.
    const heap = at.T > SURF_SHUT_S[0] + 0.3 && (o.ms < 8 || s.soft.froth > 0.3);
    const pull = heap ? -G : -(lift + tune.holdMs2);
    if (heap && s.gap === Infinity) s.gap = 0;
    if (s.gap < Infinity) {
      s.gapV = Math.max(s.gapV + pull * dt, pull > 0 ? 0 : -1.5);
      s.gap = Math.max(0, s.gap + s.gapV * dt);
      if (s.gap === 0) s.gapV = Math.max(0, s.gapV);
    }
    const free = Number.isFinite(s.gap) ? s.gap : 0;
    s.z = at.z + sea.swellAt(at.x, at.y) + free * at.n[2];
    s.px = at.x;
    s.py = at.y;
    const place = { x: at.x + at.n[0] * free * sea.ppm, y: at.y + at.n[1] * free * sea.ppm };
    if (s.gap > tune.slackM) {
      // The way it was going over the ground: its own, the water's up the
      // face, and the wave's.
      let v = [0, 0, 0];
      v = add(v, at.f, o.ms);
      v = add(v, at.up, at.flow);
      v = add(v, [p.dx, p.dy, 0], p.speed);
      // It was coming away from the water too. Only the level part of that is
      // kept: without it the speed drops as it leaves, with all of it every jump
      // goes higher.
      if (s.gap < Infinity) v = add(v, [at.n[0], at.n[1], 0], s.gapV);
      const e = cross(at.n, at.up);
      leave(v, e.map(c => c * clamp(go * at.bend * tune.spinShare, -tune.spinMost, tune.spinMost)), s.z, 'wave');
      return place;
    }
    // The tube shuts on whoever is still in it.
    s.inside = at.T > 0.5 && at.T < SURF_SHUT_S[1] && at.u < 1.05 * at.h && !s.back ? s.inside + dt : 0;
    if (s.inside > 0.4 && at.T > SURF_SHUT_S[0] + tune.shutS && at.u < 0.9 * at.h) {
      crash('shut', [p.dx * p.speed * 0.8, p.dy * p.speed * 0.8, 1.5], 1);
    }
    return place;
  }

  // How fast the sea rises under the board, eased, in `climb`. Gives what it
  // was a frame ago, or null where the board has only just been put there.
  function rise(dt, z) {
    s.at = null;
    if (s.last == null || !(dt > 0) || Math.abs(z - s.last) > 1.5) {
      s.gap = s.gapV = s.climb = 0;
      s.z = s.last = z;
      s.fresh = true;
      return null;
    }
    const climb = (z - s.last) / dt;
    if (s.fresh) s.climb = climb;
    s.fresh = false;
    const was = s.climb;
    s.climb += (climb - s.climb) * (1 - Math.exp(-dt / 0.12));
    s.last = z;
    return was;
  }

  /**
   * One frame of a timed lap: the sea carries the board and it can't leave it.
   * It still has to know how the water moves, or after the finish it takes
   * all that changed during the lap for one steep wave, and flies.
   */
  function follow(dt, sea, o) {
    s.event = null;
    s.scrub = s.drift = 0;
    const z = sea.heightAt(o.x, o.y);
    if (rise(dt, z) == null) return;
    s.gapV = 0;
    s.gap *= Math.exp(-dt / 0.15);
    s.z = z + s.gap;
  }

  // The plain sea: the board leaves it only where the swell drops away.
  function level(dt, sea, o) {
    const z = sea.heightAt(o.x, o.y);
    const was = rise(dt, z);
    if (was == null) return null;
    const pull = -((s.climb - was) / dt + G + tune.holdMs2);
    s.gapV = Math.max(s.gapV + pull * dt, pull > 0 ? 0 : -1.5);
    s.gap = Math.max(0, s.gap + s.gapV * dt);
    s.z = z + s.gap;
    if (s.gap > tune.slackM) leave([Math.cos(o.heading) * o.ms, Math.sin(o.heading) * o.ms, s.climb + s.gapV], [0, 0, 0], s.z, 'sea');
    return null;
  }

  /** The pumped jump: shoot up off the water at `up` m/s. */
  function jump(up, o) {
    const n = s.at ? s.at.n : [0, 0, 1];
    let v = add([0, 0, 0], s.at ? s.at.f : [Math.cos(o.heading), Math.sin(o.heading), 0], o.ms);
    if (s.at && o.place) v = add(add(v, s.at.up, s.at.flow), [o.place.dx, o.place.dy, 0], o.place.speed);
    leave(v, [0, 0, 0], s.z, 'jump');
    s.pop = up;
    s.popN = n;
  }

  /**
   * One frame in the air or in a crash. `o`: x, y, lean (radians, the
   * rider's steering), deckM (how high the deck stands over the ride point).
   * Gives the new place { x, y }.
   */
  function fly(dt, sea, o) {
    s.event = null;
    if (!(dt > 0)) return { x: o.x, y: o.y };
    s.t += dt;
    const ppm = sea.ppm;
    if (s.mode === 'down') return tumble(dt, sea, o);
    // The motor and the legs drive the jump for its first moment.
    if (s.pop > 0) {
      const d = Math.min(s.pop, 24 * dt);
      s.v = add(s.v, s.popN, d);
      s.pop -= d;
      if (s.pop < 1e-3) s.pop = 0;
    }
    const ms = Math.hypot(...s.v);
    s.v = add(s.v, s.v, -tune.airDrag * ms * dt);
    if (!(s.pop > 0)) s.v[2] -= G * dt;
    const x = o.x + s.v[0] * dt * ppm;
    const y = o.y + s.v[1] * dt * ppm;
    s.z += s.v[2] * dt;

    // It keeps turning as it left, and the rider brings it level.
    const water = sea.heightAt(x, y);
    s.topM = Math.max(s.topM, s.z - water);
    const flat = Math.hypot(s.v[0], s.v[1]);
    const way = flat > 0.5 ? [s.v[0] / flat, s.v[1] / flat, 0] : unit([s.ax.f[0], s.ax.f[1], 0]);
    const yaw = o.lean / 0.96 * (tune.yawRadS + tune.yawMoreRadS2 * s.t);
    s.spin = s.spin.map(c => c * Math.exp(-dt / tune.spinLossS));
    let ax = s.ax;
    const step = add(s.spin.map(c => c * dt), ax.u, yaw * dt);
    ax = boardAxes(turned(ax.f, step), turned(ax.u, step));
    const want = leanAxes(boardAxes(add(way, [0, 0, 1], clamp(s.v[2] / Math.max(6, flat), -0.5, 0.5) * 0.6), [0, 0, 1]), o.lean * 0.4);
    const k = tune.alignPerS * dt * Math.min(1, s.t / 0.25);
    const right = cross(ax.u, want.u);
    // Upside down there is no way to choose, so it goes on round.
    ax = boardAxes(turned(ax.f, right.map(c => c * k * (dot(ax.u, want.u) < 0 ? 1.6 : 1))), turned(ax.u, right.map(c => c * k)));
    const nose = add(want.f, ax.u, -dot(want.f, ax.u));
    const off = Math.asin(clamp(dot(cross(ax.f, unit(nose)), ax.u), -1, 1));
    if (Math.abs(o.lean) < 0.12) ax = boardAxes(turned(ax.f, ax.u.map(c => c * off * k)), ax.u);
    s.ax = ax;

    if (s.t > 0.12 && s.v[2] < 4 && s.z + Math.min(0, ax.u[2]) * o.deckM <= water) return touch(sea, x, y, ms);
    if (s.t > 0.12 && s.z < water - 0.25) return touch(sea, x, y, ms);
    return { x, y };
  }

  // Back on the water. How hard it hits is what counts, and how it lies.
  function touch(sea, x, y) {
    const e = 0.5;
    const hx = (sea.heightAt(x + e * sea.ppm, y) - sea.heightAt(x - e * sea.ppm, y)) / (2 * e);
    const hy = (sea.heightAt(x, y + e * sea.ppm) - sea.heightAt(x, y - e * sea.ppm)) / (2 * e);
    let n = unit([-clamp(hx, -3, 3), -clamp(hy, -3, 3), 1]);
    s.last = null;
    s.climb = 0;
    // The water there moves too: up the face and on with the wave.
    let water = [0, 0, 0];
    const p = sea.place;
    s.z = sea.heightAt(x, y);
    const on = board(sea, x, y);
    if (on) {
      const w = sea.waves.find(v => v.i === s.wave);
      const at = waveSurface(p, w, s.across, s.road, s.back, Math.atan2(s.v[1], s.v[0]), tune);
      if (at) {
        n = at.n;
        water = add(at.up.map(c => c * at.flow), [p.dx, p.dy, 0], p.speed);
        s.at = at;
      }
    }
    const v = add(s.v, water, -1);
    // Foam is a softer landing than water.
    const hit = Math.max(0, -dot(v, n)) * (on && s.at ? 1 - 0.4 * frothAt(s.at) : 1);
    const flat = add(v, n, dot(v, n) * -1);
    const ms = Math.hypot(...flat);
    const tilt = Math.acos(clamp(dot(s.ax.u, n), -1, 1)) / RAD;
    const nose = add(s.ax.f, n, -dot(s.ax.f, n));
    const yaw = ms > 2.5 ? Math.acos(clamp(dot(unit(nose), unit(flat)), -1, 1)) / RAD : 0;
    s.landed = { hit, tilt, yaw, ms, airS: s.t, topM: s.topM };
    if (hit > tune.hardMs || tilt > tune.tiltDeg || yaw > tune.yawDeg) {
      crash(hit > tune.hardMs ? 'hard' : 'crooked', s.v, clamp(hit / tune.hardMs, 0.3, 1.5));
      return { x, y };
    }
    s.mode = on ? 'face' : 'off';
    s.gap = s.gapV = 0;
    // A hard one costs speed.
    // The way it goes on, on the unrolled sea.
    let way = Math.atan2(flat[1], flat[0]);
    if (on && s.at) {
      const c = -dot(flat, s.at.up);
      const q = -flat[0] * p.dy + flat[1] * p.dx;
      way = Math.atan2(p.dy * c + p.dx * q, p.dx * c - p.dy * q);
    }
    s.event = { kind: 'land', hit, heading: way, ms: ms * (1 - 0.45 * clamp((hit - tune.softMs) / (tune.hardMs - tune.softMs), 0, 1)) };
    return { x, y };
  }

  // In the water, thrown about, then floating, then right way up again.
  function tumble(dt, sea, o) {
    const x = o.x + s.v[0] * dt * sea.ppm;
    const y = o.y + s.v[1] * dt * sea.ppm;
    const water = sea.heightAt(x, y);
    const deep = clamp((water - s.z) / 0.3, 0, 1);
    if (deep > 0 || s.wetS > 0) s.wetS += dt;
    const fr = sea.place ? surfFrame(sea.place, sea.waves, x, y) : null;
    // White water drags it along.
    let carry = 0;
    if (fr) {
      const cut = surfCut(fr.T, sea.place.shape);
      const m = roadAt(cut, roadFrom(cut, fr.u / fr.h).a, pt);
      carry = sea.place.speed * m.foam * 0.75;
    }
    const to = fr ? [sea.place.dx * carry, sea.place.dy * carry] : [0, 0];
    const wet = 1 - Math.exp(-dt * 2.6 * deep);
    s.v[0] += (to[0] - s.v[0]) * wet;
    s.v[1] += (to[1] - s.v[1]) * wet;
    s.v[2] += (-G + deep * (G + 26 * clamp(water - s.z, 0, 1.2)) - deep * 5 * s.v[2]) * dt;
    s.z = Math.max(s.z + s.v[2] * dt, water - 1.6);
    if (fr && s.z < water - 0.4 && carry < 1) s.z = Math.max(s.z, water - 0.8);
    s.spin = s.spin.map(c => c * Math.exp(-dt * (0.25 + 1.3 * deep)));
    let ax = boardAxes(turned(s.ax.f, s.spin.map(c => c * dt)), turned(s.ax.u, s.spin.map(c => c * dt)));
    const left = tune.downS - s.wetS;
    if (left < tune.rightS) {
      const k = Math.min(1, dt * 4.5);
      let axis = cross(ax.u, [0, 0, 1]);
      if (Math.hypot(...axis) < 0.2 && ax.u[2] < 0) axis = ax.f;
      const angle = Math.acos(clamp(ax.u[2], -1, 1));
      ax = boardAxes(turned(ax.f, unit(axis).map(c => c * angle * k)), turned(ax.u, unit(axis).map(c => c * angle * k)));
      s.spin = s.spin.map(c => c * Math.exp(-dt * 5));
    }
    s.ax = ax;
    if ((left <= 0 && Math.abs(s.z - water) < 0.35 && ax.u[2] > 0.95) || s.t > 9) {
      Object.assign(s, { mode: 'off', last: null, gap: 0, gapV: 0, climb: 0, event: { kind: 'up' } });
      s.z = water;
    }
    return { x, y };
  }

  return { state: s, busy, reset, ride, follow, jump, fly, crash };
}
