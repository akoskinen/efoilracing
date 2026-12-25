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
////////////////////////////////////////////////////////////

export const TRAIL_S = 2.6;
const STEP_S = 1 / 40;
const KEEP = Math.ceil(TRAIL_S / STEP_S) + 8;

/** Port tip, starboard tip, mast: bubbles drawn, how fat the start, how fast it opens (m/s), size (m). */
const SOURCES = [
  { name: 'left', count: 900, wide: 0.004, open: 0.12, size: 0.016, grow: 0.075 },
  { name: 'right', count: 900, wide: 0.004, open: 0.12, size: 0.016, grow: 0.075 },
  { name: 'mast', count: 800, wide: 0.025, open: 0.16, size: 0.04, grow: 0.12 }
];
const PLUNGE = 240;
const PLUNGE_S = 1.5;
export const BUBBLES_MAX = SOURCES.reduce((n, s) => n + s.count, PLUNGE);

const smooth = (lo, hi, v) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };
const noise = n => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };

/**
 * How strongly a wing tip draws air, 0..1. `depthM` is how far it is under the
 * surface: near it, leaned over in a turn, it sucks air straight down.
 */
export function tipAir(ms, depthM) {
  if (!(depthM > 0.01)) return 0;
  const pace = smooth(3.5, 11, ms);
  return pace * (0.42 + 0.58 * smooth(0.42, 0.08, depthM));
}

/** The mast's, which always reaches up through the surface. */
export const mastAir = (ms, leanDeg) => smooth(3, 10, ms) * (0.6 + 0.4 * smooth(15, 50, Math.abs(leanDeg)));

export function createBubbles() {
  // Rings of samples: per source x, y (metres on the map), z, strength, depth.
  const at = new Float64Array(KEEP);
  const way = SOURCES.map(() => new Float64Array(KEEP * 5));
  const flow = new Float32Array(KEEP * 3);
  let head = -1;
  let held = 0;
  let plungeT = -9;
  let plunge = null;

  function clear() { head = -1; held = 0; plungeT = -9; }

  /**
   * Where the sources are at `t` seconds: `points` [[x, y, z, strength, depth], ...]
   * in the order left, right, mast, all metres. `flowMs` is how the water there
   * moves (up a wave's wall).
   */
  function step(t, points, flowMs) {
    if (held && (t < at[head] || t - at[head] > 0.5)) clear();
    // A jump to somewhere else starts a new trail.
    if (held) {
      const o = head * 5;
      const w = way[2];
      if (Math.hypot(points[2][0] - w[o], points[2][1] - w[o + 1]) > 3 + 30 * (t - at[head])) clear();
    }
    // The newest one is always where the source is now, or the trail would
    // start behind the wing.
    if (held < 2 || t - at[(head + KEEP - 1) % KEEP] >= STEP_S) {
      head = (head + 1) % KEEP;
      held = Math.min(KEEP, held + 1);
    }
    at[head] = t;
    points.forEach((p, k) => way[k].set(p, head * 5));
    flow.set(flowMs || [0, 0, 0], head * 3);
  }

  /** The eye goes in at x, y, z (metres), and takes a cloud of air along. */
  function dive(t, x, y, z) { plungeT = t; plunge = [x, y, z]; }

  const spot = [0, 0, 0, 0, 0];
  function whereAt(k, t, now) {
    // How many samples back the last one before `t` is.
    let n = 0;
    let old = held - 1;
    while (n < old) {
      const mid = (n + old) >> 1;
      if (at[(head + KEEP - mid) % KEEP] > t) n = mid + 1;
      else old = mid;
    }
    const i = (head + KEEP - n) % KEEP;
    if (at[i] > t) return null;
    const j = n ? (i + 1) % KEEP : i;
    const span = at[j] - at[i];
    const f = span > 0 ? Math.min(1, (t - at[i]) / span) : 0;
    const w = way[k];
    const age = now - t;
    // Water runs on a while after the board is by.
    const carried = 0.7 * (1 - Math.exp(-age / 0.7));
    for (let c = 0; c < 5; c++) spot[c] = w[i * 5 + c] + (w[j * 5 + c] - w[i * 5 + c]) * f;
    for (let c = 0; c < 3; c++) spot[c] += flow[i * 3 + c] * carried;
    return spot;
  }

  /**
   * Fill `out` { pos, size, alpha } (three, one, one numbers a bubble) with the
   * bubbles at `now`, relative to the point `o` in metres, and give their
   * number. None rises further than the surface was over it when it was born.
   */
  function fill(out, now, o) {
    let n = 0;
    if (held > 1) {
      // A frame is drawn a moment after the ride moved.
      if (now > at[head] && now - at[head] < 0.1) now = at[head];
      SOURCES.forEach((s, k) => {
        // Born evenly in time but for a jitter, more of them near the start.
        for (let j = 0; j < s.count; j++) {
          const life = TRAIL_S * (0.05 + 0.95 * noise(j * 1.7 + k * 31) ** 2);
          const turn = Math.floor(now / life + noise(j * 3.1 + k));
          const born = (turn - noise(j * 3.1 + k)) * life;
          const age = now - born;
          const p = whereAt(k, born, now);
          if (!p || p[3] < 0.02) continue;
          const id = j * 7.3 + turn * 13.9 + k * 101;
          const r = (s.wide + s.open * age ** 0.85) * p[3] * Math.sqrt(noise(id));
          const a = noise(id + 1) * 6.2832;
          const b = noise(id + 2) * 2 - 1;
          const c = Math.sqrt(1 - b * b);
          const x = p[0] + r * c * Math.cos(a);
          const y = p[1] + r * c * Math.sin(a);
          const size = (s.size + s.grow * age ** 0.8) * (0.45 + 0.8 * noise(id + 3)) * (0.55 + 0.45 * p[3]);
          let z = p[2] + r * b * 0.8 + 0.16 * age;
          if (k === 2) z -= 0.05 + 0.16 * noise(id + 4) * Math.min(1, 0.35 + age);
          z = Math.min(z, p[2] + p[4] - size * 0.35);
          out.pos[n * 3] = x - o[0];
          out.pos[n * 3 + 1] = y - o[1];
          out.pos[n * 3 + 2] = z - o[2];
          out.size[n] = size;
          out.alpha[n] = Math.min(1, p[3] * 1.2) * (1 - age / life) ** 0.8 * (0.30 + 0.62 * Math.exp(-age * 2.2)) * (k === 2 ? 0.8 : 1);
          n++;
        }
      });
    }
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

  return { step, fill, dive, clear };
}
