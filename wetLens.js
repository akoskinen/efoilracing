////////////////////////////////////////////////////////////
// wetLens.js — water on the lens as the camera goes through the surface.
//
// Coming up, each part of the lens gets its water as it leaves the sea, the top
// first (Antti, 1 January 2027): a sheet hangs between the waterline and its own
// upper edge, which runs down after the line and bends the picture. Behind it
// stay streaks and drops. Each drop shows the scene small and upside down, as a
// real one does. At speed the wind drives them out to the edges. Going down,
// the part that goes under drags air along: foam and bubbles rush up past it.
//
// It needs a copy of the picture to bend. That one is small: water on a lens
// is out of focus anyway, and a full copy is slow on an iPad. Dry, it costs
// nothing. All of it goes by the time it is given, so a pause freezes it.
////////////////////////////////////////////////////////////

import { LUMP_GLSL, lumpTexture } from './lumps.js';
import { attribLoc, uniformLoc } from './glLocations.js';

/** How long water stays on a part of the lens at most, once out of the sea, and air once in it (seconds). */
export const OUT_S = 3.2;
export const IN_S = 0.7;
// What only dips in or out for a moment takes no new water.
const STAY_S = 0.25;
// Streaks are gone this long after the sheet has left them.
const STREAK_S = 1.4;
// Faster than this the eye did not move there, the picture was cut, m/s over its own speed.
const CUT_MS = 40;
const DROPS = 54;
const BUBBLES = 70;
const DROPS_MAX = 110;
// The lens in rows along the waterline, each with its own story.
const ROWS = 40;
const LONG_AGO = 9;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (lo, hi, v) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

/**
 * `share` draws fewer drops, for a phone or tablet. Places are in heights of
 * the picture from its top left, and `o` is how far below its middle something
 * is, square to the waterline.
 */
export function createWetLens(share = 1, rnd = Math.random) {
  const row = () => new Float32Array(ROWS + 1);
  const lens = {
    /** True while water runs off the part that is out, and while air goes by the part that is in. */
    wet: false, airy: false,
    /** The waterline, and the upper edge of the sheet that hangs over it. */
    edge: 0, front: 0, reach: 1, down: [0, 1],
    clock: 0, finger: 0, amount: 0, air: 0, calm: 0, seed: 0, drops: [], bubbles: [],
    /** By row: seconds since the sheet left it, and since it went under. */
    dryS: row(), foamS: row(),
    clear, step
  };
  const outS = row();
  const underS = row();
  let eye = null;
  let fall = 0;
  let pace = 0;
  let owed = 0;
  let soaked = false;

  function clear() {
    lens.wet = lens.airy = false;
    lens.drops = [];
    lens.bubbles = [];
    eye = null;
  }

  const rowAt = i => (i / ROWS * 2 - 1) * lens.reach;

  // A lens that has always been where it is: nothing runs.
  function settle(edge) {
    lens.edge = lens.front = edge;
    lens.clock = lens.finger = lens.amount = lens.air = 0;
    lens.seed = rnd();
    fall = pace = owed = 0;
    soaked = false;
    lens.dryS.fill(LONG_AGO);
    lens.foamS.fill(LONG_AGO);
    outS.fill(0);
    underS.fill(0);
  }

  // Time stands still and only the eye moves: what is on the lens stays as it
  // is and thins out towards the line. No part takes new water, which would hang
  // there until the play goes on.
  function carry(edge) {
    if (edge === lens.edge) return;
    lens.front = Math.max(-lens.reach, edge - (lens.edge - lens.front));
    lens.edge = edge;
    for (let i = 0; i <= ROWS; i++) {
      if (rowAt(i) >= edge || !(underS[i] > 0)) continue;
      underS[i] = 0;
      lens.dryS[i] = i ? Math.min(LONG_AGO, Math.max(0, lens.dryS[i - 1]) + 0.1) : LONG_AGO;
    }
    for (let i = ROWS; i >= 0; i--) {
      if (rowAt(i) < edge || !(outS[i] > 0)) continue;
      outS[i] = 0;
      lens.foamS[i] = i < ROWS ? Math.min(LONG_AGO, lens.foamS[i + 1] + 0.06) : LONG_AGO;
    }
  }

  // Some places between two heights, `density` of them to a picture one high and one wide.
  function strew(from, to, density, aspect, make) {
    const wide = 2 * lens.reach;
    for (owed += density * (to - from) * wide; owed >= 1; owed--) {
      const o = from + (to - from) * rnd();
      const a = (rnd() - 0.5) * wide;
      const [dx, dy] = lens.down;
      const x = 0.5 * aspect + dx * o + dy * a;
      const y = 0.5 + dy * o - dx * a;
      if (x > 0 && x < aspect && y > 0 && y < 1) make(x, y);
    }
  }

  const below = d => (d.x - 0.5 * lens.aspect) * lens.down[0] + (d.y - 0.5) * lens.down[1];

  // What the sheet leaves behind as its edge goes by.
  function addDrop(x, y) {
    // In a timed lap the way ahead stays clear.
    if (lens.drops.length >= DROPS_MAX || (lens.calm && Math.hypot(x / lens.aspect - 0.5, y - 0.5) < 0.36)) return;
    const big = rnd() < 0.3;
    lens.drops.push({
      x, y, vx: 0, vy: 0, r: big ? 0.016 + 0.018 * rnd() : 0.004 + 0.009 * rnd(),
      age: -0.1 * rnd(), life: (big ? 0.9 : 0.6) + 1.3 * rnd(), grip: rnd(), left: 0, id: rnd()
    });
  }

  // Bubbles that rush up past the glass, large ones faster.
  function addBubble(x, y) {
    if (lens.bubbles.length >= DROPS_MAX) return;
    const r = 0.005 + 0.035 * rnd() ** 3;
    const up = 0.7 + 1.1 * rnd() + 14 * r;
    const side = (rnd() - 0.5) * 0.3;
    const [dx, dy] = lens.down;
    lens.bubbles.push({
      x, y, vx: -dx * up + dy * side, vy: -dy * up - dx * side, r, age: 0, life: IN_S * (0.35 + 0.65 * rnd()), id: rnd()
    });
  }

  function runDrops(dt, ms) {
    const wind = (ms / 14) ** 2;
    const fresh = [];
    const [dx, dy] = lens.down;
    for (const d of lens.drops) {
      d.age += dt;
      if (d.age < 0) continue;
      // Large ones run, small ones cling, and the wind tears at both.
      const heavy = (d.r / 0.022) ** 2;
      const slip = smooth(0.25, 1.1, heavy + 0.55 * wind * (d.r / 0.012)) * (0.45 + 0.55 * Math.sin(d.age * (5 + 6 * d.grip) + d.id * 40) ** 2);
      const ox = d.x - 0.5 * lens.aspect;
      const oy = d.y - 0.46;
      const far = Math.max(0.12, Math.hypot(ox, oy));
      const ax = 1.3 * heavy ** 0.5 * dx + ox / far * wind * 1.5;
      const ay = 1.3 * heavy ** 0.5 * dy + oy / far * wind * 1.5;
      const k = Math.exp(-dt * 5);
      d.vx = d.vx * k + ax * slip * dt * 3;
      d.vy = d.vy * k + ay * slip * dt * 3;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.left += Math.hypot(d.vx, d.vy) * dt;
      // A running drop leaves small ones behind and grows thin.
      if (d.r > 0.01 && d.left > d.r * 2.2 && lens.drops.length + fresh.length < DROPS_MAX) {
        d.left = 0;
        d.r *= 0.955;
        fresh.push({
          x: d.x - d.vx * 0.03 - dx * d.r * 0.9 + (rnd() - 0.5) * d.r * 0.5, y: d.y - d.vy * 0.03 - dy * d.r * 0.9, vx: 0, vy: 0, r: d.r * (0.16 + 0.2 * rnd()),
          age: 0, life: 0.35 + 0.6 * rnd(), grip: rnd(), left: 0, id: rnd()
        });
      }
    }
    lens.drops.push(...fresh);
    // The sea takes back what comes down to it, or what it rises over.
    lens.drops = lens.drops.filter(d => d.age < d.life && d.y < 1.08 && d.y > -0.08 && d.x > -0.08 && d.x < lens.aspect + 0.08 && below(d) < lens.edge + d.r);
  }

  function runBubbles(dt) {
    for (const d of lens.bubbles) {
      d.age += dt;
      d.x += (d.vx + 0.12 * Math.sin(lens.clock * 22 + d.id * 40)) * dt;
      d.y += d.vy * dt;
    }
    lens.bubbles = lens.bubbles.filter(d => d.age < d.life && below(d) > lens.edge - d.r);
  }

  /**
   * One frame, `dt` seconds on. `at` is the eye in metres. `line` is how far
   * below the middle of the picture the waterline lies (below 0 with more than
   * half of the lens under), and `down` the way into the water there. Null where
   * there is no going through it. `ms` is how fast the eye travels, `aspect` the
   * picture's width over its height, and `calm` keeps the middle clear. Returns
   * true while there is something to draw.
   */
  function step(dt, { at, line, down = [0, 1], ms = 0, aspect = 1.5, calm = false }) {
    if (line == null || !at) { clear(); return false; }
    const moved = eye ? Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]) : 0;
    if (eye && moved > 0.5 + (ms + CUT_MS) * dt) clear();
    const first = !eye;
    eye = [...at];
    lens.aspect = aspect;
    lens.reach = Math.hypot(aspect, 1) / 2;
    lens.down = down;
    const edge = clamp(line, -lens.reach, lens.reach);
    if (first) { settle(edge); return false; }
    if (!(dt > 0)) { carry(edge); return lens.wet || lens.airy; }
    lens.calm = calm ? 1 : 0;
    const was = lens.edge;
    lens.edge = edge;
    const rise = (edge - was) / dt;
    pace += (Math.max(0, rise) - pace) * (1 - Math.exp(-dt / 0.08));
    // Only what has been under for a while comes out wet.
    if (rise < 0) soaked = false;
    for (let i = 0; i <= ROWS; i++) if (underS[i] > 0 && rowAt(i) < edge) soaked = underS[i] >= STAY_S;

    // The sheet. Its edge falls ever faster, and while the lens still rises it
    // hangs over the line by what the rise draws up.
    const top = lens.front;
    if (edge <= top) {
      lens.front = edge;
      fall = 0;
    } else {
      if (edge > was && top >= was - 1e-6 && !soaked) lens.front = edge;
      // Nothing of it is seen above the picture.
      lens.front = clamp(-(Math.abs(down[0]) * aspect + Math.abs(down[1])) / 2, lens.front, edge);
      const gap = edge - lens.front;
      const all = edge >= lens.reach;
      const hangs = 0.015 + 0.16 * Math.min(pace, 1.5);
      fall = Math.min(fall + 8 * dt, all ? 9 : Math.max(0, (gap - hangs) * 7));
      const from = lens.front;
      lens.front = Math.min(edge, from + fall * dt);
      if (!all && pace < 0.05 && edge - lens.front < 0.025) lens.front = edge;
      const thick = gap > 0 ? 0.65 + 0.35 * smooth(1, 6, pace) : 0;
      lens.amount = Math.max(lens.amount * Math.exp(-dt), thick);
      lens.finger += ((all ? 1 : smooth(0, 0.6, gap)) - lens.finger) * (1 - Math.exp(-dt / 0.15));
      if (gap > 0) strew(from, lens.front, DROPS * share * lens.amount * (lens.calm ? 0.6 : 1) / aspect, aspect, addDrop);
    }
    if (lens.front >= edge) lens.finger = 0;

    let streaks = false;
    let foam = false;
    for (let i = 0; i <= ROWS; i++) {
      const o = rowAt(i);
      if (o < edge) {
        if (underS[i] > 0) {
          if (underS[i] >= STAY_S) lens.dryS[i] = -1;
          underS[i] = outS[i] = 0;
        }
        outS[i] += dt;
        if (lens.dryS[i] >= 0) lens.dryS[i] = Math.min(LONG_AGO, lens.dryS[i] + dt);
        else if (o < lens.front) lens.dryS[i] = 0;
        if (lens.dryS[i] < STREAK_S) streaks = true;
        // So the foam begins at the waterline itself, between two rows.
        lens.foamS[i] = outS[i] >= STAY_S ? 0 : LONG_AGO;
      } else {
        if (outS[i] > 0) {
          lens.foamS[i] = outS[i] >= STAY_S ? 0 : LONG_AGO;
          // The sea washes the streaks off.
          lens.dryS[i] = LONG_AGO;
          underS[i] = outS[i] = 0;
        }
        underS[i] += dt;
        lens.foamS[i] = Math.min(LONG_AGO, lens.foamS[i] + dt);
        if (lens.foamS[i] < IN_S) foam = true;
      }
    }
    // A fast way in takes more air along.
    lens.air = foam ? Math.max(lens.air, 0.35 + 0.65 * smooth(0.3, 4, -rise)) : 0;
    if (foam && edge < was) {
      strew(edge, Math.min(lens.reach, edge + 0.6), BUBBLES * share * lens.air * (lens.calm ? 0.5 : 1) / aspect * (was - edge) / 0.6, aspect, addBubble);
    }

    runDrops(dt, ms);
    runBubbles(dt);
    lens.wet = lens.front < edge || streaks || lens.drops.length > 0;
    lens.airy = foam || lens.bubbles.length > 0;
    lens.clock = lens.wet || lens.airy ? lens.clock + dt : 0;
    return lens.wet || lens.airy;
  }

  return lens;
}

const SCENE_GLSL = `
uniform sampler2D u_scene;
uniform float u_aspect;
uniform vec2 u_down;
uniform vec2 u_line; // where this side of the lens ends, and 1 over the water, -1 under it
// The picture is turned back at the waterline, or a drop would show what lies
// on its other side, and at its own edges, or a streak would smear.
vec3 scene(vec2 p) {
  vec2 q = (p - 0.5) * vec2(u_aspect, 1.0);
  q -= 2.0 * max((dot(q, u_down) - u_line.x) * u_line.y, 0.0) * u_line.y * u_down;
  p = q / vec2(u_aspect, 1.0) + 0.5;
  return texture2D(u_scene, 1.0 - abs(1.0 - abs(p))).rgb;
}
`;

const SHEET_VERT = `
attribute vec4 a_row; // along the waterline, and below the middle, in heights; seconds dry and under
uniform float u_aspect;
uniform vec2 u_down;
varying vec2 v_at;
varying vec2 v_q;
varying vec2 v_age;
void main() {
  vec2 p = u_down * a_row.y + vec2(u_down.y, -u_down.x) * a_row.x;
  v_at = p / vec2(u_aspect, 1.0) + 0.5;
  v_q = a_row.xy;
  v_age = a_row.zw;
  gl_Position = vec4(v_at.x * 2.0 - 1.0, 1.0 - v_at.y * 2.0, 0.0, 1.0);
}
`;

const SHEET_FRAG = `
precision highp float;
varying vec2 v_at;
varying vec2 v_q;
varying vec2 v_age;
uniform float u_clock;
uniform float u_front;
uniform float u_finger;
uniform float u_sheet;
uniform float u_amount;
uniform float u_calm;
uniform float u_seed;
uniform float u_in;
${LUMP_GLSL}${SCENE_GLSL}
// From the waterline's own directions to the picture's.
vec2 turned(vec2 v) { return u_down * v.y + vec2(u_down.y, -u_down.x) * v.x; }
// What water that bends the picture by \`bend\` shows. It never looks past the
// waterline, or that line would be seen a second time.
vec3 through(vec2 bend) {
  float room = max((u_line.x - v_q.y) * u_line.y, 0.0);
  bend *= smoothstep(0.0, 0.10, room);
  bend.y = u_line.y * min(bend.y * u_line.y, room);
  vec2 p = v_at + turned(bend) / vec2(u_aspect, 1.0);
  return texture2D(u_scene, 1.0 - abs(1.0 - abs(p))).rgb;
}
// How thick the water is there. \`age\` is how long ago the sheet left.
float film(vec2 q, float age) {
  float x = q.x + u_seed * 90.0;
  // The wide bends are sines: looked up, they come in steps that show as dots.
  float wob = 0.030 * sin(x * 4.6 + 2.1 * sin(q.y * 5.0 + x)) + 0.014 * sin(q.y * 9.0 + x * 7.0);
  // The upper edge of the sheet, on its way down, in long fingers.
  float u = x + wob;
  float finger = 0.13 * sin(u * 6.1 + 1.3 * sin(u * 2.3)) + 0.07 * sin(u * 13.7 + 2.0 * sin(u * 5.1)) + 0.03 * sin(u * 31.0);
  float below = q.y - u_front - (finger - 0.1) * u_finger;
  float sheet = smoothstep(0.0, 0.13, below);
  float rim = exp(-pow((below - 0.035) / 0.03, 2.0)) * 0.55;
  float flow = lump(vec2(x * 5.0, q.y * 2.2 - u_clock * 4.5)) * 0.9 + lump(vec2(x * 13.0, q.y * 4.0 - u_clock * 7.0)) * 0.4;
  // What the fingers leave: streaks that run on for a while, and break up.
  float bed = lump(vec2((x + wob * 1.9) * 11.0, 40.0 + q.y * 1.5)) + (lump(vec2(x * 23.0, q.y * 9.0)) - 0.5) * 0.16;
  float dry = 0.64 + 0.30 * smoothstep(0.0, 1.0, age);
  float beads = smoothstep(0.30, 0.75, lump(vec2(x * 6.0, q.y * 7.0 - u_clock * 2.6)) + 0.38 - 0.55 * age);
  float streak = smoothstep(dry, dry + 0.30, bed) * beads;
  return (sheet * (0.45 + flow) + rim) * u_sheet + streak * 0.55 * (1.0 - sheet * u_sheet) * (1.0 - smoothstep(0.6, ${STREAK_S.toFixed(2)}, age));
}
void main() {
  vec2 q = v_q;
  vec2 mid = v_at - 0.5;
  if (u_in > 0.5) {
    // Air dragged down: it rushes up past the lens and clears from below.
    float gone = v_age.y / ${IN_S.toFixed(2)};
    if (gone >= 1.0) discard;
    vec2 r = q + vec2((lump(q * 3.0 + u_seed * 50.0) - 0.5) * 0.25, u_clock * 1.9);
    // Each size of lump is turned against the others, and torn by the next, or the squares show.
    vec2 t = mat2(0.8, 0.6, -0.6, 0.8) * r + 0.10 * vec2(lump(r * 9.0), lump(r * 9.0 + 40.0));
    float foam = lump(t * 6.0 + u_seed * 70.0) * 0.34 + lump(mat2(0.6, 0.8, -0.8, 0.6) * t * 15.0) * 0.28 + lump(r * 34.0) * 0.22 + lump(t * 75.0) * 0.16;
    float less = gone * 0.55 + 0.22 * (q.y + 0.5) * smoothstep(0.0, 0.4, gone);
    float cover = smoothstep(0.34 + less, 0.62 + less, foam);
    vec2 bend = (vec2(lump(r * 7.0 + 11.0), lump(r * 7.0 + 31.0)) - 0.5) * 0.10 * (1.0 - gone);
    vec3 c = mix(through(bend), vec3(0.66, 0.86, 0.88) * (0.45 + 0.95 * foam), cover * 0.72);
    float a = max(cover, 0.85 * (1.0 - smoothstep(0.15, 0.75, gone))) * (1.0 - smoothstep(0.7, 1.0, gone)) * u_amount;
    a *= mix(1.0, 0.55, u_calm);
    gl_FragColor = vec4(c * a, a);
    return;
  }
  float age = max(v_age.x, 0.0);
  float h = film(q, age);
  if (h < 0.02) discard;
  // The lumps come in 256 steps: measured any closer, the slope shows them as dots.
  const float E = 0.014;
  vec2 g = vec2(film(q + vec2(E, 0.0), age) - h, film(q + vec2(0.0, E), age) - h) / E;
  vec2 bend = g / (1.0 + 0.12 * length(g)) * 0.017;
  vec3 c = through(bend);
  // Edges of the water catch the sky, and darken on their other side.
  float light = clamp(dot(g, vec2(-0.35, -0.94)) * 0.045, -0.35, 0.5);
  c = c * (1.0 + min(light, 0.0)) + vec3(0.75, 0.88, 1.0) * max(light, 0.0) * 0.5;
  float a = smoothstep(0.02, 0.22, h);
  a *= mix(1.0, smoothstep(0.16, 0.45, length(mid)), u_calm);
  gl_FragColor = vec4(c * a, a);
}
`;

const DROP_VERT = `
attribute vec4 a_drop;  // place, and half its width and height, in heights of the picture
attribute vec4 a_more;  // corner (-1..1), how much of it is left, its own number
uniform float u_aspect;
varying vec2 v_in;
varying vec2 v_mid;
varying vec2 v_more;
void main() {
  vec2 p = a_drop.xy + a_more.xy * a_drop.zw;
  v_in = a_more.xy;
  v_mid = vec2(a_drop.x / u_aspect, a_drop.y);
  v_more = a_more.zw;
  gl_Position = vec4(p.x / u_aspect * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
}
`;

const DROP_FRAG = `
precision highp float;
varying vec2 v_in;
varying vec2 v_mid;
varying vec2 v_more;
uniform float u_air;
${LUMP_GLSL}${SCENE_GLSL}
void main() {
  if (u_air > 0.5) {
    // A bubble: clear in the middle, a silver rim that mirrors the light from above.
    float s = length(v_in);
    if (s > 1.0) discard;
    vec3 b = scene(v_mid + v_in * 0.06 * s * s * vec2(1.0 / u_aspect, 1.0));
    float rim = smoothstep(0.55, 0.92, s);
    b = mix(b * 1.08, vec3(0.74, 0.93, 0.95) * (0.62 - 0.38 * v_in.y), rim * 0.85);
    b += vec3(0.9) * smoothstep(0.22, 0.0, length(v_in - vec2(-0.3, -0.5)));
    float k = (1.0 - smoothstep(0.88, 1.0, s)) * v_more.x;
    gl_FragColor = vec4(b * k, k);
    return;
  }
  // No drop is quite round: fuller below, and a little crooked.
  vec2 l = v_in * 1.12;
  l.x *= 1.0 - 0.20 * l.y;
  l += (vec2(lump(v_in * 1.3 + v_more.y * 60.0), lump(v_in * 1.3 + v_more.y * 90.0 + 7.0)) - 0.5) * 0.34;
  float r = length(l);
  if (r > 1.0) discard;
  // A ball of water turns the picture over and takes in a wide piece of it.
  vec2 look = l * (0.16 + 0.20 * r * r * r);
  vec3 c = scene(v_mid - look * vec2(1.0 / u_aspect, 1.0));
  c *= 1.06 - 0.62 * smoothstep(0.55, 1.0, r);
  c += vec3(0.9, 0.96, 1.0) * 0.75 * smoothstep(0.20, 0.0, length(l - vec2(-0.30, -0.42)));
  c += vec3(0.5, 0.6, 0.7) * 0.22 * smoothstep(0.45, 0.9, l.y) * (1.0 - smoothstep(0.85, 1.0, r));
  float a = (1.0 - smoothstep(0.86, 1.0, r)) * v_more.x;
  gl_FragColor = vec4(c * a, a);
}
`;

// The bent picture is soft: this many pixels do, and fewer still for the copy.
const MOST_PIXELS = 1.1e6;
const COPY_W = 720;

/** What draws it, or null without WebGL. Made at the first use. */
export function createWetLensGpu() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
  if (!gl) return null;
  const copy = document.createElement('canvas');
  const c2 = copy.getContext('2d', { alpha: false });
  const link = (vert, frag) => {
    const p = gl.createProgram();
    for (const [kind, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(kind);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
    return p;
  };
  const sheet = link(SHEET_VERT, SHEET_FRAG);
  const drop = link(DROP_VERT, DROP_FRAG);
  const quad = gl.createBuffer();
  const rows = new Float32Array((ROWS + 1) * 8);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, rows, gl.DYNAMIC_DRAW);
  const dropBuf = gl.createBuffer();
  const data = new Float32Array(DROPS_MAX * 6 * 8);
  lumpTexture(gl, 1);
  const scene = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, scene);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  return {
    /** False once the browser has taken the context away. */
    get alive() { return !gl.isContextLost(); },
    /** Draw once for a w × h picture with nobody looking, so the first dive has nothing to build. */
    warm(w, h) {
      const unseen = { canvas: { width: w, height: h }, drawImage() {} };
      const lens = createWetLens();
      const drop = { x: 9, y: 9, vx: 0, vy: 0, r: 0.01, age: 0.1, life: 1, id: 0 };
      lens.drops.push(drop);
      lens.bubbles.push(drop);
      for (const dry of [true, false]) this.draw(unseen, lens, dry, () => {});
    },
    /**
     * Paint the water on one side of the lens over `ctx`: `dry` is what runs off
     * the part that is out. `picture(c, w, h)` paints what is behind it into the
     * small copy, or null to look at the copy of the last call again. `slack` is how far that side ends from `lens.edge`, in heights
     * of the picture, or null with no waterline in it.
     */
    draw(ctx, lens, dry, picture, slack = null) {
      const W = ctx.canvas.width;
      const H = ctx.canvas.height;
      if (!W || !H) return;
      const k = Math.min(1, COPY_W / Math.max(W, H));
      const cw = Math.max(1, Math.round(W * k));
      const ch = Math.max(1, Math.round(H * k));
      if (copy.width !== cw || copy.height !== ch) { copy.width = cw; copy.height = ch; }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, scene);
      if (picture) {
        picture(c2, cw, ch);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, copy);
      }
      const s = Math.min(1, Math.sqrt(MOST_PIXELS / (W * H)));
      const w = Math.max(1, Math.round(W * s));
      const h = Math.max(1, Math.round(H * s));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const use = p => {
        gl.useProgram(p);
        gl.uniform1i(uniformLoc(gl, p, 'u_scene'), 0);
        gl.uniform1i(uniformLoc(gl, p, 'uLumps'), 1);
        gl.uniform1f(uniformLoc(gl, p, 'u_aspect'), W / H);
        gl.uniform2f(uniformLoc(gl, p, 'u_down'), lens.down[0], lens.down[1]);
        const side = dry ? 1 : -1;
        gl.uniform2f(uniformLoc(gl, p, 'u_line'), slack == null ? 9 * side : lens.edge - slack * side, side);
      };
      use(sheet);
      gl.uniform1f(uniformLoc(gl, sheet, 'u_clock'), lens.clock);
      gl.uniform1f(uniformLoc(gl, sheet, 'u_front'), lens.front);
      gl.uniform1f(uniformLoc(gl, sheet, 'u_finger'), lens.finger);
      gl.uniform1f(uniformLoc(gl, sheet, 'u_sheet'), smooth(0, 0.03, lens.edge - lens.front));
      gl.uniform1f(uniformLoc(gl, sheet, 'u_amount'), lens.air);
      gl.uniform1f(uniformLoc(gl, sheet, 'u_calm'), lens.calm);
      gl.uniform1f(uniformLoc(gl, sheet, 'u_seed'), lens.seed);
      gl.uniform1f(uniformLoc(gl, sheet, 'u_in'), dry ? 0 : 1);
      for (let i = 0; i <= ROWS; i++) {
        const o = (i / ROWS * 2 - 1) * lens.reach;
        rows.set([-lens.reach, o, lens.dryS[i], lens.foamS[i], lens.reach, o, lens.dryS[i], lens.foamS[i]], i * 8);
      }
      const a = attribLoc(gl, sheet, 'a_row');
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, rows);
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, (ROWS + 1) * 2);
      gl.disableVertexAttribArray(a);
      let n = 0;
      for (const d of dry ? lens.drops : lens.bubbles) {
        const age = d.age;
        if (age < 0 || n + 48 > data.length) continue;
        const left = (dry ? smooth(0, 0.08, age) : 1) * (1 - smooth(0.7 * d.life, d.life, age));
        const long = dry ? 1 + Math.min(0.8, Math.hypot(d.vx, d.vy) * 1.1) : 1;
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
          data.set([d.x, d.y, d.r * (1.1 - 0.1 * long), d.r * long, x, y, left, d.id], n);
          n += 8;
        }
      }
      if (n) {
        use(drop);
        gl.uniform1f(uniformLoc(gl, drop, 'u_air'), dry ? 0 : 1);
        gl.bindBuffer(gl.ARRAY_BUFFER, dropBuf);
        gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n), gl.DYNAMIC_DRAW);
        for (const [name, from] of [['a_drop', 0], ['a_more', 16]]) {
          const a = attribLoc(gl, drop, name);
          gl.enableVertexAttribArray(a);
          gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 32, from);
        }
        gl.drawArrays(gl.TRIANGLES, 0, n / 8);
        for (const name of ['a_drop', 'a_more']) gl.disableVertexAttribArray(attribLoc(gl, drop, name));
      }
      ctx.drawImage(canvas, 0, 0, W, H);
    }
  };
}
