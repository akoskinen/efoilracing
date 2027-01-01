////////////////////////////////////////////////////////////
// bubbles.js — the air a foil drags down with it.
//
// At speed the water tears at the wing tips and the mast, and air fills the
// gap: a white string from each tip that opens into a cone, and a rough
// sheet behind the mast, just under the surface. They are only drawn with the
// eye under water, but a trail has to be there already when it gets there. So
// only the way each source went is kept (cheap), and every bubble's place is
// worked out from its number when it is needed: born at a fixed moment, it
// stays where the source was then, spreads, and rises slowly.
//
// The water back there is not still. The wake breaks up into eddies, small
// ones first and then larger, and they carry the air off its path: a straight
// string starts to waver, drifts into loops, tears open and is gone (stray).
//
// The propeller boils the water at its blade tips. Each leaves a string that
// winds round the propeller's way like a screw thread, and breaks up into the
// rough water it throws back.
//
// Leaned over, the high side of the wing cuts the surface. That opens a way for
// the air: it is drawn down the back of the wing, far more of it than the water
// gives up by itself, and trails off as a white sheet that breaks up and rises.
////////////////////////////////////////////////////////////

export const TRAIL_S = 13;
const STEP_S = 1 / 30;
const KEEP = Math.ceil(TRAIL_S / STEP_S) + 8;

/** Port tip, starboard tip, mast: bubbles drawn, how fat the start, how fast it opens (m/s), size (m). */
const SOURCES = [
  { name: 'left', count: 1500, wide: 0.004, open: 0.085, size: 0.016, grow: 0.075 },
  { name: 'right', count: 1500, wide: 0.004, open: 0.085, size: 0.016, grow: 0.075 },
  { name: 'mast', count: 1200, wide: 0.025, open: 0.13, size: 0.04, grow: 0.10 }
];
/** The propeller: bubbles in its two spirals, and in the rough water behind it. */
const SPIRAL = 1300;
const WASH = 1300;
const SPIRAL_S = 0.9;
const WASH_S = 10;
// How fast the water it throws runs back, at most (m/s).
const JET_MS = 3.5;
// How far the air comes up in the end, and how long that takes.
const RISE_M = 0.42;
const RISE_S = 3;
// The air a wing draws down where it cuts the surface (Antti, 1 January 2027: far
// more than the strings off the tips), how long it lasts, and how deep it is dragged.
const BREACH = 2200;
const BREACH_S = 6.5;
const BREACH_SINK_M = 0.09;
const PLUNGE = 240;
const PLUNGE_S = 1.5;
export const BUBBLES_MAX = SOURCES.reduce((n, s) => n + s.count, PLUNGE + SPIRAL + WASH + BREACH);

/** The milky bands (veils): each source's, the propeller's and the breach's, and places along each. */
export const VEILS = SOURCES.length + 2;
export const VEIL_N = 150;
/** How long each lasts, seconds. */
export const VEIL_S = [...SOURCES.map(() => TRAIL_S), WASH_S, BREACH_S];
// How wide the propeller's wash starts (half of it), and how it swells: turbulent water
// spreads fast at first and slower later, so the white is soon a wide, thin haze and no
// line (Antti, 1 January 2027).
const PROP_VEIL_M = 0.045;
export const washWide = age => PROP_VEIL_M + 0.34 * age ** 0.6;

const smooth = (lo, hi, v) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };
// Thousands of bubbles a frame, so chance and sines are looked up.
const CHANCE = Float32Array.from({ length: 4096 }, (_, n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); });
const noise = n => CHANCE[Math.floor(n * 977.13) & 4095];
const SINES = Float32Array.from({ length: 4096 }, (_, n) => Math.sin(n / 4096 * 2 * Math.PI));
const wave = v => SINES[Math.floor(v * 651.8986) & 4095];

// The eddies: waves a metre (as 2 pi over the length), how far they carry the
// air in the end (m), and how long they take to get going (s).
const EDDIES = [[1.9, 0.62, 3.6], [4.7, 0.26, 1.9], [11, 0.085, 0.9]];
const eddy = [0, 0, 0];
const CARRY_STEP_S = 0.05;
const CARRY = EDDIES.map(([, far, slow]) => Float32Array.from({ length: 512 }, (_, n) => {
  const g = (n * CARRY_STEP_S / slow) ** 1.6;
  return far * g / (1 + g);
}));
/**
 * How far the eddies have carried air left at a place (metres) `age` seconds
 * ago. Neighbours go nearly the same way, so a string bends and does not
 * fall apart at once.
 */
export function stray(x, y, z, age, out = eddy) {
  out[0] = out[1] = out[2] = 0;
  const n = Math.min(510.9, age / CARRY_STEP_S);
  const n0 = Math.floor(n);
  for (let i = 0; i < 3; i++) {
    const k = EDDIES[i][0];
    const c = CARRY[i];
    const a = c[n0] + (c[n0 + 1] - c[n0]) * (n - n0);
    if (a < 0.0005) continue;
    const w = i * 2.4 + age * 0.9 / EDDIES[i][2];
    out[0] += a * wave(k * (0.42 * x + 0.86 * y + 0.5 * z) + w);
    out[1] += a * wave(k * (0.88 * x - 0.37 * y + 0.6 * z) - w * 1.1 + 1.9);
    out[2] += a * 0.6 * wave(k * (0.71 * x + 0.66 * y) + w * 0.8 + 4.1);
  }
  return out;
}
/** How much is left of a trail there: it tears open in patches, more and more of them. */
function torn(x, y, old) {
  const v = 0.5 + 0.28 * wave(2.9 * x + 1.7 * wave(1.3 * y)) + 0.22 * wave(3.7 * y - 1.4 * wave(1.9 * x) + 2);
  return smooth(1.3 * old - 0.5, 1.3 * old + 0.2, v);
}

/**
 * How strongly a wing tip draws air, 0..1. `depthM` is how far it is under the
 * surface: near it, leaned over in a turn, it sucks air straight down.
 */
export function tipAir(ms, depthM) {
  if (!(depthM > 0.01)) return 0;
  const pace = smooth(3.5, 11, ms);
  return pace * (0.42 + 0.58 * smooth(0.42, 0.08, depthM));
}

/** How much air a wing draws down that stands `tipM` metres out of the water, 0..1. */
export const breachForce = (ms, tipM) => smooth(3.5, 9, ms) * (tipM > 0 ? 0.35 + 0.65 * smooth(0, 0.05, tipM) : 0);

/** The mast's, which always reaches up through the surface. */
export const mastAir = (ms, leanDeg) => smooth(3, 10, ms) * (0.6 + 0.4 * smooth(15, 50, Math.abs(leanDeg)));

/** `share` draws fewer of them, for a phone or one board among many. It can be changed later. */
export function createBubbles(share = 1) {
  // Rings of samples: per source x, y (metres on the map), z, strength, depth.
  const at = new Float64Array(KEEP);
  const way = [...SOURCES, 'breach'].map(() => new Float64Array(KEEP * 5));
  const CUT = SOURCES.length;
  // Down the wing from where it cuts the surface.
  const down = new Float32Array(KEEP * 3);
  const flow = new Float32Array(KEEP * 3);
  // The propeller: place, strength, depth, how far it has turned, and the
  // ways across it (to the side and up) and back.
  const PROP_N = 15;
  const turns = new Float64Array(KEEP * PROP_N);
  let head = -1;
  let held = 0;
  let plungeT = -9;
  let plunge = null;
  let blades = 2;

  function clear() { head = -1; held = 0; plungeT = -9; }

  /**
   * Where the sources are at `t` seconds: `points` [[x, y, z, strength, depth], ...]
   * in the order left, right, mast, all metres. `flowMs` is how the water there
   * moves (up a wave's wall). `prop` { at (as a point), angle, side, up, back, radiusM, blades } is the
   * propeller: a blade points to `up` at angle 0 and turns from there away from `side`.
   * `breach` { at (as a point), down } is where the wing cuts the surface, and the
   * way down along it.
   */
  function step(t, points, flowMs, prop, breach = null) {
    if (held && t < at[head]) clear();
    // After a pause or a jump to somewhere else a new trail starts, and what
    // is left of the old one stays where it is.
    if (held) {
      const o = head * 5;
      const w = way[2];
      if (t - at[head] > 0.5 || Math.hypot(points[2][0] - w[o], points[2][1] - w[o + 1]) > 3 + 30 * (t - at[head])) {
        for (const v of way) v[o + 3] = 0;
        turns[head * PROP_N + 3] = 0;
        points = points.map(p => [p[0], p[1], p[2], 0, p[4]]);
        prop = null;
        breach = null;
        head = (head + 1) % KEEP;
        held = Math.min(KEEP, held + 1);
        at[head] = t;
      }
    }
    // The newest one is always where the source is now, or the trail would
    // start behind the wing.
    if (held < 2 || t - at[(head + KEEP - 1) % KEEP] >= STEP_S) {
      head = (head + 1) % KEEP;
      held = Math.min(KEEP, held + 1);
    }
    at[head] = t;
    points.forEach((p, k) => way[k].set(p, head * 5));
    if (breach) {
      way[CUT].set(breach.at, head * 5);
      down.set(breach.down, head * 3);
    } else {
      // No air, but near where it was, so the sheet doesn't end in a leap.
      way[CUT].set(points[0], head * 5);
      way[CUT][head * 5 + 3] = 0;
      down.fill(0, head * 3, head * 3 + 3);
    }
    flow.set(flowMs || [0, 0, 0], head * 3);
    const o = head * PROP_N;
    if (prop) {
      blades = prop.blades || 2;
      turns.set(prop.at, o);
      turns[o + 5] = prop.angle;
      for (let c = 0; c < 3; c++) {
        turns[o + 6 + c] = prop.side[c] * prop.radiusM;
        turns[o + 9 + c] = prop.up[c] * prop.radiusM;
        turns[o + 12 + c] = prop.back[c];
      }
    } else turns[o + 3] = 0;
  }

  /** The eye goes in at x, y, z (metres), and takes a cloud of air along. */
  function dive(t, x, y, z) { plungeT = t; plunge = [x, y, z]; }

  const spot = [0, 0, 0, 0, 0];
  // The two samples round the moment `t`, and how far it is between them.
  const span = { i: 0, j: 0, f: 0 };
  function seek(t) {
    // How many samples back the last one before `t` is.
    let n = 0;
    let old = held - 1;
    while (n < old) {
      const mid = (n + old) >> 1;
      if (at[(head + KEEP - mid) % KEEP] > t) n = mid + 1;
      else old = mid;
    }
    const i = (head + KEEP - n) % KEEP;
    if (at[i] > t || t > at[head] + 0.1) return false;
    const j = n ? (i + 1) % KEEP : i;
    const long = at[j] - at[i];
    span.i = i;
    span.j = j;
    span.f = long > 0 ? Math.min(1, (t - at[i]) / long) : 0;
    return true;
  }
  function whereAt(k, t, now) {
    if (!seek(t)) return null;
    const { i, j, f } = span;
    const w = way[k];
    const age = now - t;
    // Water runs on a while after the board is by.
    const carried = 0.7 * (1 - Math.exp(-age / 0.7));
    for (let c = 0; c < 5; c++) spot[c] = w[i * 5 + c] + (w[j * 5 + c] - w[i * 5 + c]) * f;
    for (let c = 0; c < 3; c++) spot[c] += flow[i * 3 + c] * carried;
    return spot;
  }

  // Whether the propeller has torn the water at all in a while.
  function spins() {
    for (let k = 0; k < Math.min(held, KEEP); k += 2) if (turns[((head + KEEP - k) % KEEP) * PROP_N + 3] > 0.02) return true;
    return false;
  }

  // Where the eye is and looks, while `fill` runs, or null. The eddies carry no
  // air further than this, so what is that far behind the eye can't be seen.
  let eye = null;
  const BEHIND_M = 3.5;
  // Air older than this is not worked out, and it is gone by then.
  let mostS = Infinity;
  const lost = age => mostS === Infinity ? 1 : smooth(mostS, 0.35 * mostS, age);
  const hidden = (x, y) => eye !== null && (x - eye.x) * eye.fx + (y - eye.y) * eye.fy < -BEHIND_M;

  const q = new Float64Array(PROP_N);
  function fillProp(out, now, o, n) {
    for (let j = 0; j < SPIRAL + WASH; j++) {
      if ((j * 7) % 20 >= 20 * share) continue;
      const wash = j >= SPIRAL;
      const key = j * 2.3 + 500;
      // The spiral is dense right behind the blades, where it is still whole.
      const life = wash ? WASH_S * (0.06 + 0.94 * noise(key) ** 1.8) : SPIRAL_S * (0.05 + 0.95 * noise(key) ** 3.5);
      const phase = noise(key + 1);
      const turn = Math.floor(now / life + phase);
      const age = now - (turn - phase) * life;
      if (age >= mostS || !seek(now - age)) continue;
      const a = span.i * PROP_N;
      const b = span.j * PROP_N;
      if (!(turns[a + 3] > 0.02) || hidden(turns[a], turns[a + 1])) continue;
      for (let c = 0; c < PROP_N; c++) q[c] = turns[a + c] + (turns[b + c] - turns[a + c]) * span.f;
      const force = q[3];
      const id = key + turn * 13.9;
      let angle = q[5] + (j % blades) * 2 * Math.PI / blades;
      let far = 0.97 - 0.1 * Math.min(1, age / 0.12);
      if (wash) {
        angle = noise(id + 2) * 6.2832;
        far = Math.sqrt(noise(id + 3)) * (0.7 + (washWide(age) - PROP_VEIL_M) / 0.085);
      } else {
        // The thread wavers, and then comes apart.
        far += 0.55 * age * wave(angle * 0.37 + 5 * age);
      }
      const side = -wave(angle) * far;
      const up = wave(angle + 1.5708) * far;
      const loose = wash ? 0.015 + 0.03 * age : 0.0015 + 0.13 * age ** 1.3;
      const run = JET_MS * force * 0.45 * (1 - Math.exp(-age / 0.45));
      const fine = wash && noise(id + 8) < 0.6;
      const size = (fine ? 0.010 + 0.006 * age ** 0.5 : wash ? 0.012 + 0.09 * age ** 0.7 : 0.0085 + 0.045 * age) * (0.55 + 0.7 * noise(id + 4));
      const s = n * 3;
      // The propeller has already churned the water it throws back.
      stray(q[0], q[1], q[2], wash ? age * 1.35 : age);
      for (let c = 0; c < 3; c++) {
        const drift = c === 2 ? RISE_M * 0.8 * (1 - Math.exp(-age / RISE_S)) : 0;
        out.pos[s + c] = q[c] + q[6 + c] * side + q[9 + c] * up + q[12 + c] * run + loose * (noise(id + 5 + c) * 2 - 1) + eddy[c] + drift - o[c];
      }
      const top = q[2] + q[4] - size * 0.35 - o[2];
      const burst = Math.exp(-4 * Math.max(0, out.pos[s + 2] - top));
      out.pos[s + 2] = Math.min(out.pos[s + 2], top);
      const left = 1 - age / life;
      out.size[n] = size;
      out.alpha[n] = lost(age) * force * burst * (wash
        ? (fine ? 0.7 : 0.22) * left * Math.min(1, age / 0.08) * (0.35 + 0.65 * Math.exp(-age / 2.5)) * torn(q[0] + eddy[0], q[1] + eddy[1], age / WASH_S)
        : 0.75 * left ** 0.7);
      n++;
    }
    return n;
  }

  // Whether the wing has cut the surface lately.
  function cuts() {
    for (let k = 0; k < held; k += 2) {
      const i = (head + KEEP - k) % KEEP;
      if (at[head] - at[i] > BREACH_S) return false;
      if (way[CUT][i * 5 + 3] > 0.02) return true;
    }
    return false;
  }

  // How far the breach's air has opened, and how deep it goes before it rises.
  const breachWide = age => 0.012 + 0.11 * age ** 0.7;
  const breachSunk = age => -BREACH_SINK_M * Math.min(1, age / 0.35) * Math.exp(-age / 1.6);

  function fillBreach(out, now, o, n) {
    for (let j = 0; j < BREACH; j++) {
      if ((j * 7) % 20 >= 20 * share) continue;
      const key = j * 3.7 + 1700;
      // Two in five burst right behind the wing, where the sheet is torn open.
      const life = j % 5 < 2 ? 0.1 + 0.6 * noise(key) : BREACH_S * (0.03 + 0.97 * noise(key) ** 2.4);
      const phase = noise(key + 1);
      const turn = Math.floor(now / life + phase);
      const age = now - (turn - phase) * life;
      if (age >= mostS) continue;
      const p = whereAt(CUT, now - age, now);
      // Between a breach and none its place is no place.
      if (!p || p[3] < 0.02 || !(way[CUT][span.i * 5 + 3] > 0) || !(way[CUT][span.j * 5 + 3] > 0) || hidden(p[0], p[1])) continue;
      const id = key + turn * 13.9;
      // Most of it right under the surface, less and less down the wing.
      const deep = noise(id) ** 1.7 * (0.45 + 0.55 * p[3]);
      const r = breachWide(age) * Math.sqrt(noise(id + 1));
      const a = noise(id + 2) * 6.2832;
      const b = noise(id + 3) * 2 - 1;
      const c = Math.sqrt(1 - b * b);
      const d = span.i * 3;
      // Large bubbles come up soon, the finest hang there.
      const fine = noise(id + 5) < 0.72;
      const size = (fine ? 0.007 + 0.009 * age ** 0.5 : 0.010 + 0.055 * age ** 0.75) * (0.45 + 0.9 * noise(id + 4));
      stray(p[0], p[1], p[2], age * 1.2);
      const x = p[0] + down[d] * deep + r * c * wave(a + 1.5708) + eddy[0];
      const y = p[1] + down[d + 1] * deep + r * c * wave(a) + eddy[1];
      const top = p[2] + p[4] - size * 0.35;
      let z = p[2] + down[d + 2] * deep + r * b * 0.8 + breachSunk(age) + Math.min(0, eddy[2]) * 0.6 + (fine ? 0.05 : 0.14) * age;
      const burst = Math.exp(-5 * Math.max(0, z - top));
      z = Math.min(z, top);
      out.pos[n * 3] = x - o[0];
      out.pos[n * 3 + 1] = y - o[1];
      out.pos[n * 3 + 2] = z - o[2];
      out.size[n] = size;
      out.alpha[n] = lost(age) * Math.min(1, p[3] * 1.2) * burst * (1 - age / life) ** 0.7 * torn(x, y, age / BREACH_S)
        * (fine ? 0.85 : 0.26 + 0.55 * Math.exp(-age * 1.6));
      n++;
    }
    return n;
  }

  /**
   * Fill `out` { pos, size, alpha } (three, one, one numbers a bubble) with the
   * bubbles at `now`, relative to the point `o` in metres, and give their
   * number. None rises further than the surface was over it when it was born.
   * `from` { x, y, fx, fy } is the eye in metres and the way it looks, level: what
   * is well behind it is left out. With `forS` only air younger than that many seconds.
   */
  function fill(out, now, o, from = null, forS = Infinity) {
    let n = 0;
    eye = from;
    mostS = forS;
    if (held > 1) {
      // A frame is drawn a moment after the ride moved.
      if (now > at[head] && now - at[head] < 0.1) now = at[head];
      SOURCES.forEach((s, k) => {
        // Born evenly in time but for a jitter, more of them near the start.
        for (let j = 0; j < s.count * share; j++) {
          const life = TRAIL_S * (0.02 + 0.98 * noise(j * 1.7 + k * 31) ** 1.8);
          const turn = Math.floor(now / life + noise(j * 3.1 + k));
          const born = (turn - noise(j * 3.1 + k)) * life;
          const age = now - born;
          if (age >= mostS) continue;
          const p = whereAt(k, born, now);
          if (!p || p[3] < 0.02 || hidden(p[0], p[1])) continue;
          const id = j * 7.3 + turn * 13.9 + k * 101;
          const r = (s.wide + s.open * age ** 0.8) * p[3] * Math.sqrt(noise(id));
          const a = noise(id + 1) * 6.2832;
          const b = noise(id + 2) * 2 - 1;
          const c = Math.sqrt(1 - b * b);
          let x = p[0] + r * c * wave(a + 1.5708);
          let y = p[1] + r * c * wave(a);
          let z = p[2] + r * b * 0.8;
          // Each goes with the water where it is, so the string is drawn out
          // into wisps as it bends.
          stray(p[0] + 0.5 * (x - p[0]), p[1] + 0.5 * (y - p[1]), z, age);
          x += eddy[0];
          y += eddy[1];
          z += eddy[2] + RISE_M * (1 - Math.exp(-age / RISE_S));
          // Puffs of the finest air, and bubbles one can tell apart.
          const fine = age > 0.25 && noise(id + 5) < 0.55;
          const size = (fine ? 0.010 + 0.007 * age ** 0.5 : s.size + s.grow * age ** 0.65) * (0.45 + 0.8 * noise(id + 3)) * (0.55 + 0.45 * p[3]);
          if (k === 2) z -= 0.05 + 0.16 * noise(id + 4) * Math.min(1, 0.35 + age);
          const top = p[2] + p[4] - size * 0.35;
          const burst = Math.exp(-4 * Math.max(0, z - top));
          z = Math.min(z, top);
          out.pos[n * 3] = x - o[0];
          out.pos[n * 3 + 1] = y - o[1];
          out.pos[n * 3 + 2] = z - o[2];
          out.size[n] = size;
          out.alpha[n] = lost(age) * Math.min(1, p[3] * 1.2) * (1 - age / life) ** 0.8 * burst * torn(x, y, age / TRAIL_S)
            * (fine ? 0.5 + 0.4 * Math.exp(-age / 3) : 0.16 + 0.30 * Math.exp(-age / 1.8) + 0.46 * Math.exp(-age * 2.2)) * (k === 2 ? 0.8 : 1);
          n++;
        }
      });
    }
    if (held > 1 && spins()) n = fillProp(out, now > at[head] && now - at[head] < 0.1 ? at[head] : now, o, n);
    if (held > 1 && cuts()) n = fillBreach(out, now > at[head] && now - at[head] < 0.1 ? at[head] : now, o, n);
    const gone = now - plungeT;
    if (plunge && gone >= 0 && gone < PLUNGE_S) {
      for (let j = 0; j < PLUNGE; j++) {
        const id = j * 5.1 + 900;
        const life = PLUNGE_S * (0.35 + 0.65 * noise(id));
        if (gone > life) continue;
        const a = noise(id + 1) * 6.2832;
        const r = 0.5 + 2.2 * noise(id + 2);
        const x = plunge[0] + r * Math.cos(a);
        const y = plunge[1] + r * Math.sin(a);
        const size = 0.006 + 0.05 * noise(id + 3) ** 3;
        const z = Math.min(plunge[2] - 0.7 + 1.5 * noise(id + 4) + gone * (0.5 + 1.1 * noise(id + 5)), plunge[2] + 0.25);
        out.pos.set([x - o[0], y - o[1], z - o[2]], n * 3);
        out.size[n] = size;
        out.alpha[n] = 0.7 * (1 - gone / life);
        n++;
      }
    }
    return n;
  }

  /**
   * The finest air, too small to tell apart: a soft milky band along each
   * source's way, one along the propeller's and one along the breach's. Fills `out` { pos, tan, look }
   * with VEIL_N places a band (relative to `o`): place, the way on, and how
   * wide (m), how strong, how old (0..1) and where along it is (seconds).
   */
  function veils(out, now, o) {
    if (held < 2) return false;
    if (now > at[head] && now - at[head] < 0.1) now = at[head];
    let any = false;
    for (let k = 0; k < VEILS; k++) {
      const prop = k === SOURCES.length;
      const breach = k > SOURCES.length;
      const s = SOURCES[k];
      const long = VEIL_S[k];
      for (let i = 0; i < VEIL_N; i++) {
        const n = k * VEIL_N + i;
        const age = 0.96 * long * (i / (VEIL_N - 1)) ** 1.7;
        const p = prop ? propAt(now - age) : breach ? cutAt(now - age, now) : whereAt(k, now - age, now);
        const q3 = n * 3;
        const q4 = n * 4;
        if (!p) {
          // Past the end: stay at the last place, unseen.
          for (let c = 0; c < 3; c++) out.pos[q3 + c] = i ? out.pos[q3 + c - 3] : 0;
          out.look.set([0.01, 0, 1, 0], q4);
          continue;
        }
        stray(p[0], p[1], p[2], prop ? age * 1.35 : breach ? age * 1.2 : age);
        const up = breach ? breachSunk(age) + 0.04 * age
          : RISE_M * (prop ? 0.8 : 1) * (1 - Math.exp(-age / RISE_S)) - (k === 2 ? 0.05 + 0.08 * Math.min(1, 0.35 + age) : 0);
        const wide = breach ? 0.05 + breachWide(age) : prop ? washWide(age) : (s.wide + s.open * age ** 0.8) * (0.5 + 0.5 * p[3]);
        out.pos[q3] = p[0] + eddy[0] - o[0];
        out.pos[q3 + 1] = p[1] + eddy[1] - o[1];
        out.pos[q3 + 2] = Math.min(p[2] + eddy[2] + up, p[2] + p[4] - 0.4 * wide) - o[2];
        out.look[q4] = wide;
        // The same air in more water is a thinner white.
        out.look[q4 + 1] = Math.min(1, p[3] * 1.2) * Math.min(1, age / 0.15) * (prop ? (0.14 / Math.max(0.14, wide)) ** 0.7 : 1);
        out.look[q4 + 2] = age / long;
        out.look[q4 + 3] = (now - age) % 1000;
        if (p[3] > 0.02) any = true;
      }
      for (let i = 0; i < VEIL_N; i++) {
        const a = (k * VEIL_N + Math.max(0, i - 1)) * 3;
        const b = (k * VEIL_N + Math.min(VEIL_N - 1, i + 1)) * 3;
        for (let c = 0; c < 3; c++) out.tan[(k * VEIL_N + i) * 3 + c] = out.pos[b + c] - out.pos[a + c];
      }
    }
    return any;
  }
  // The middle of the breach's sheet.
  function cutAt(t, now) {
    const p = whereAt(CUT, t, now);
    if (!p) return null;
    for (let c = 0; c < 3; c++) p[c] += down[span.i * 3 + c] * 0.3;
    p[4] -= down[span.i * 3 + 2] * 0.3;
    if (!(way[CUT][span.i * 5 + 3] > 0) || !(way[CUT][span.j * 5 + 3] > 0)) p[3] = 0;
    return p;
  }
  function propAt(t) {
    if (!seek(t)) return null;
    const a = span.i * PROP_N;
    const b = span.j * PROP_N;
    for (let c = 0; c < 5; c++) spot[c] = turns[a + c] + (turns[b + c] - turns[a + c]) * span.f;
    // No propeller there, no place either: between two such the band is unseen.
    if (!(turns[a + 3] > 0) || !(turns[b + 3] > 0)) {
      const w = way[2];
      for (let c = 0; c < 3; c++) spot[c] = w[span.i * 5 + c];
      spot[3] = 0;
    }
    return spot;
  }

  /**
   * True when some of the trail is in front of an eye at x, y that looks along
   * fx, fy (level, not scaled), and within `m` metres of it.
   */
  function seenFrom(x, y, fx, fy, m) {
    const w = way[2];
    const now = at[head];
    for (let n = 0; n < held; n += 6) {
      const i = (head + KEEP - n) % KEEP;
      if (now - at[i] > TRAIL_S) return false;
      if (!(way[0][i * 5 + 3] > 0.02 || way[1][i * 5 + 3] > 0.02 || w[i * 5 + 3] > 0.02)) continue;
      const dx = w[i * 5] - x;
      const dy = w[i * 5 + 1] - y;
      if (dx * dx + dy * dy < m * m && dx * fx + dy * fy > -1) return true;
    }
    return false;
  }

  return { step, fill, veils, dive, clear, seenFrom, get empty() { return !held; }, get share() { return share; }, set share(v) { share = v; } };
}
