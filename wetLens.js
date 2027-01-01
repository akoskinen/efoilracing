////////////////////////////////////////////////////////////
// wetLens.js — water on the lens as the camera goes through the surface.
//
// Coming up, a sheet of water slides down the glass and bends the picture,
// breaks into streaks, and leaves drops. Each drop shows the scene small and
// upside down, as a real one does. At speed the wind drives them out to the
// edges. Going down, the lens drags air along: foam and bubbles rush up past it.
//
// It needs a copy of the picture to bend. That one is small: water on a lens
// is out of focus anyway, and a full copy is slow on an iPad. Dry, it costs
// nothing. All of it goes by the time it is given, so a pause freezes it.
////////////////////////////////////////////////////////////

import { LUMP_GLSL, lumpTexture } from './lumps.js';
import { attribLoc, uniformLoc } from './glLocations.js';

/** How long the water is on the lens at most, out of the water and into it (seconds). */
export const OUT_S = 2.6;
export const IN_S = 0.7;
// A lens that only dips in or out takes no new water.
const STAY_S = 0.25;
// Faster than this the eye did not move there, the picture was cut, m/s over its own speed.
const CUT_MS = 40;
const DROPS = 54;
const BUBBLES = 100;
const DROPS_MAX = 110;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (lo, hi, v) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

/** `share` draws fewer drops, for a phone or tablet. */
export function createWetLens(share = 1, rnd = Math.random) {
  const lens = {
    /** 'out' while water runs off, 'in' just after going under, or null with a clean lens. */
    mode: null, age: 0, amount: 0, calm: 0, seed: 0, drops: [],
    clear, step
  };
  let depth = null;
  let sideS = 0;
  let eye = null;

  function clear() {
    lens.mode = null;
    lens.drops = [];
    depth = null;
    eye = null;
    sideS = 0;
  }

  // Places are in heights of the picture, from its top left.
  function wetten(aspect) {
    const n = Math.round(DROPS * share * lens.amount * (lens.calm ? 0.6 : 1));
    lens.drops = [];
    while (lens.drops.length < n) {
      const x = rnd() * aspect;
      const y = rnd();
      // In a timed lap the way ahead stays clear.
      if (lens.calm && Math.hypot(x / aspect - 0.5, y - 0.5) < 0.36) continue;
      const big = rnd() < 0.3;
      lens.drops.push({
        x, y, vx: 0, vy: 0, r: big ? 0.016 + 0.018 * rnd() : 0.004 + 0.009 * rnd(),
        // The sheet has to have passed first.
        from: 0.12 + 0.42 * y + 0.1 * rnd(), life: (big ? 0.9 : 0.6) + 1.3 * rnd(), grip: rnd(), left: 0, id: rnd()
      });
    }
  }

  // Going in: bubbles that rush up past the glass, large ones faster.
  function foam(aspect) {
    lens.drops = [];
    const n = Math.round(BUBBLES * share * lens.amount * (lens.calm ? 0.5 : 1));
    for (let i = 0; i < n; i++) {
      const r = 0.005 + 0.035 * rnd() ** 3;
      lens.drops.push({
        x: rnd() * aspect, y: 0.1 + 1.5 * rnd(), vx: (rnd() - 0.5) * 0.3, vy: -(0.7 + 1.1 * rnd() + 14 * r), r,
        from: 0, life: IN_S * (0.35 + 0.65 * rnd()), grip: 0, left: 0, id: rnd()
      });
    }
  }

  function run(dt, aspect, ms) {
    const wind = (ms / 14) ** 2;
    const fresh = [];
    for (const d of lens.drops) {
      const age = lens.age - d.from;
      if (age < 0) continue;
      // Large ones run, small ones cling, and the wind tears at both.
      const heavy = (d.r / 0.022) ** 2;
      const slip = smooth(0.25, 1.1, heavy + 0.55 * wind * (d.r / 0.012)) * (0.45 + 0.55 * Math.sin(age * (5 + 6 * d.grip) + d.id * 40) ** 2);
      const ox = d.x - 0.5 * aspect;
      const oy = d.y - 0.46;
      const far = Math.max(0.12, Math.hypot(ox, oy));
      const ax = ox / far * wind * 1.5;
      const ay = 1.3 * heavy ** 0.5 + oy / far * wind * 1.5;
      const k = Math.exp(-dt * 5);
      d.vx = d.vx * k + ax * slip * dt * 3;
      d.vy = d.vy * k + ay * slip * dt * 3;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      const went = Math.hypot(d.vx, d.vy) * dt;
      d.left += went;
      // A running drop leaves small ones behind and grows thin.
      if (d.r > 0.01 && d.left > d.r * 2.2 && lens.drops.length + fresh.length < DROPS_MAX) {
        d.left = 0;
        d.r *= 0.955;
        fresh.push({
          x: d.x - d.vx * 0.03 + (rnd() - 0.5) * d.r * 0.5, y: d.y - d.vy * 0.03 - d.r * 0.9, vx: 0, vy: 0, r: d.r * (0.16 + 0.2 * rnd()),
          from: lens.age, life: 0.35 + 0.6 * rnd(), grip: rnd(), left: 0, id: rnd()
        });
      }
    }
    lens.drops.push(...fresh);
    lens.drops = lens.drops.filter(d => lens.age - d.from < d.life && d.y < 1.08 && d.y > -0.08 && d.x > -0.08 && d.x < aspect + 0.08);
  }

  /**
   * One frame, `dt` seconds on. `at` is the eye in metres and `depth` how far it
   * is under the surface (below 0 over it), or null where there is no going
   * through it. `ms` is how fast it travels, `aspect` the picture's width over
   * its height, and `calm` keeps the middle clear. Returns true while there is
   * something to draw.
   */
  function step(dt, { at, depth: now, ms = 0, aspect = 1.5, calm = false }) {
    if (now == null || !at) { clear(); return false; }
    const moved = eye ? Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]) : 0;
    const cut = eye && moved > 0.5 + (ms + CUT_MS) * dt;
    if (cut) clear();
    eye = [...at];
    if (depth != null && depth > 0 !== now > 0) {
      const out = now <= 0;
      if (sideS > STAY_S) {
        // A fast way through takes more water along.
        const pace = dt > 0 ? Math.abs(now - depth) / dt : 0;
        lens.mode = out ? 'out' : 'in';
        lens.age = 0;
        lens.calm = calm ? 1 : 0;
        lens.seed = rnd();
        lens.amount = 0.65 + 0.35 * smooth(0.3, 2, pace);
        if (out) wetten(aspect);
        else foam(aspect);
      }
      sideS = 0;
    }
    depth = now;
    if (!(dt > 0)) return !!lens.mode;
    sideS += dt;
    if (!lens.mode) return false;
    lens.age += dt;
    if (lens.mode === 'out') run(dt, aspect, ms);
    else for (const d of lens.drops) {
      d.x += (d.vx + 0.12 * Math.sin(lens.age * 22 + d.id * 40)) * dt;
      d.y += d.vy * dt;
    }
    if (lens.age > (lens.mode === 'out' ? OUT_S : IN_S)) {
      lens.mode = null;
      lens.drops = [];
    }
    return !!lens.mode;
  }

  return lens;
}

const SCENE_GLSL = `
uniform sampler2D u_scene;
uniform float u_aspect;
// Past the edge the picture is turned back, or a streak would smear.
vec3 scene(vec2 p) { return texture2D(u_scene, 1.0 - abs(1.0 - abs(p))).rgb; }
`;

const SHEET_VERT = `
attribute vec2 a_pos;
varying vec2 v_at;
void main() {
  v_at = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const SHEET_FRAG = `
precision highp float;
varying vec2 v_at;
uniform float u_age;
uniform float u_amount;
uniform float u_calm;
uniform float u_seed;
uniform float u_in;
${LUMP_GLSL}${SCENE_GLSL}
// How thick the water is there.
float film(vec2 q) {
  float x = q.x + u_seed * 90.0;
  // The wide bends are sines: looked up, they come in steps that show as dots.
  float wob = 0.030 * sin(x * 4.6 + 2.1 * sin(q.y * 5.0 + x)) + 0.014 * sin(q.y * 9.0 + x * 7.0);
  // The upper edge of the sheet, on its way down, in long fingers.
  float fall = pow(u_age / 0.62, 1.5) * 1.35 - 0.16;
  float u = x + wob;
  float finger = 0.13 * sin(u * 6.1 + 1.3 * sin(u * 2.3)) + 0.07 * sin(u * 13.7 + 2.0 * sin(u * 5.1)) + 0.03 * sin(u * 31.0);
  float below = q.y - fall - finger * smoothstep(0.0, 0.5, u_age);
  float sheet = smoothstep(0.0, 0.13, below);
  float rim = exp(-pow((below - 0.035) / 0.03, 2.0)) * 0.55;
  float flow = lump(vec2(x * 5.0, q.y * 2.2 - u_age * 4.5)) * 0.65 + lump(vec2(x * 13.0, q.y * 4.0 - u_age * 7.0)) * 0.3;
  // What the fingers leave: streaks that run on for a while, and break up.
  float bed = lump(vec2((x + wob * 1.9) * 11.0, 40.0 + q.y * 1.5)) + (lump(vec2(x * 23.0, q.y * 9.0)) - 0.5) * 0.16;
  float dry = 0.64 + 0.30 * smoothstep(0.3, 1.3, u_age);
  float beads = smoothstep(0.30, 0.75, lump(vec2(x * 6.0, q.y * 7.0 - u_age * 2.6)) + 0.55 - 0.55 * u_age);
  float streak = smoothstep(dry, dry + 0.30, bed) * beads;
  return (sheet * (0.45 + flow) + rim) * step(u_age, 1.6) + streak * 0.55 * (1.0 - sheet);
}
void main() {
  vec2 q = vec2(v_at.x * u_aspect, v_at.y);
  vec2 one = vec2(1.0 / u_aspect, 1.0);
  vec2 mid = v_at - 0.5;
  if (u_in > 0.5) {
    // Air dragged down: it rushes up past the lens and clears from below.
    float gone = u_age / ${IN_S.toFixed(2)};
    vec2 r = q + vec2((lump(q * 3.0 + u_seed * 50.0) - 0.5) * 0.25, u_age * 1.9);
    // Each size of lump is turned against the others, and torn by the next, or the squares show.
    vec2 t = mat2(0.8, 0.6, -0.6, 0.8) * r + 0.10 * vec2(lump(r * 9.0), lump(r * 9.0 + 40.0));
    float foam = lump(t * 6.0 + u_seed * 70.0) * 0.34 + lump(mat2(0.6, 0.8, -0.8, 0.6) * t * 15.0) * 0.28 + lump(r * 34.0) * 0.22 + lump(t * 75.0) * 0.16;
    float less = gone * 0.55 + 0.22 * v_at.y * smoothstep(0.0, 0.4, gone);
    float cover = smoothstep(0.34 + less, 0.62 + less, foam);
    vec2 bend = (vec2(lump(r * 7.0 + 11.0), lump(r * 7.0 + 31.0)) - 0.5) * 0.10 * (1.0 - gone);
    vec3 c = mix(scene(v_at + bend * one), vec3(0.66, 0.86, 0.88) * (0.45 + 0.95 * foam), cover * 0.72);
    float a = max(cover, 0.85 * (1.0 - smoothstep(0.15, 0.75, gone))) * (1.0 - smoothstep(0.7, 1.0, gone)) * u_amount;
    a *= mix(1.0, 0.55, u_calm);
    gl_FragColor = vec4(c * a, a);
    return;
  }
  float h = film(q);
  if (h < 0.02) discard;
  // The lumps come in 256 steps: measured any closer, the slope shows them as dots.
  const float E = 0.014;
  vec2 g = vec2(film(q + vec2(E, 0.0)) - h, film(q + vec2(0.0, E)) - h) / E;
  vec2 bend = g / (1.0 + 0.12 * length(g)) * 0.017;
  vec3 c = scene(v_at + bend * one);
  // Edges of the water catch the sky, and darken on their other side.
  float light = clamp(dot(g, vec2(-0.35, -0.94)) * 0.045, -0.35, 0.5);
  c = c * (1.0 + min(light, 0.0)) + vec3(0.75, 0.88, 1.0) * max(light, 0.0) * 0.5;
  float a = smoothstep(0.02, 0.22, h) * (1.0 - smoothstep(1.0, 1.7, u_age)) * smoothstep(0.0, 0.25, u_amount);
  a *= mix(1.0, smoothstep(0.16, 0.45, length(mid)), u_calm * smoothstep(0.1, 0.3, u_age));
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
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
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
    /**
     * Paint the water on the lens over `ctx`. `picture(c, w, h)` paints what is
     * behind it into the small copy.
     */
    draw(ctx, lens, picture) {
      const W = ctx.canvas.width;
      const H = ctx.canvas.height;
      if (!W || !H) return;
      const k = Math.min(1, COPY_W / Math.max(W, H));
      const cw = Math.max(1, Math.round(W * k));
      const ch = Math.max(1, Math.round(H * k));
      if (copy.width !== cw || copy.height !== ch) { copy.width = cw; copy.height = ch; }
      picture(c2, cw, ch);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, scene);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, copy);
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
      };
      const out = lens.mode === 'out';
      if (!out || lens.age < 1.7) {
        use(sheet);
        gl.uniform1f(uniformLoc(gl, sheet, 'u_age'), lens.age);
        gl.uniform1f(uniformLoc(gl, sheet, 'u_amount'), lens.amount);
        gl.uniform1f(uniformLoc(gl, sheet, 'u_calm'), lens.calm);
        gl.uniform1f(uniformLoc(gl, sheet, 'u_seed'), lens.seed);
        gl.uniform1f(uniformLoc(gl, sheet, 'u_in'), out ? 0 : 1);
        const a = attribLoc(gl, sheet, 'a_pos');
        gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        gl.enableVertexAttribArray(a);
        gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disableVertexAttribArray(a);
      }
      let n = 0;
      for (const d of lens.drops) {
        const age = lens.age - d.from;
        if (age < 0 || n + 48 > data.length) continue;
        const left = (out ? smooth(0, 0.08, age) : 1) * (1 - smooth(0.7 * d.life, d.life, age));
        const long = out ? 1 + Math.min(0.8, Math.hypot(d.vx, d.vy) * 1.1) : 1;
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
          data.set([d.x, d.y, d.r * (1.1 - 0.1 * long), d.r * long, x, y, left, d.id], n);
          n += 8;
        }
      }
      if (n) {
        use(drop);
        gl.uniform1f(uniformLoc(gl, drop, 'u_air'), out ? 0 : 1);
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
