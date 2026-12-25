////////////////////////////////////////////////////////////
// underwater.js — the picture with the eye under the surface.
//
// Water bends light, so from below the whole sky fits in a round window
// overhead (Snell's window), and outside it the surface is a mirror of the
// water underneath. Both are worked out here for each pixel, from the same
// ripples, swell and breaking wave as the picture from above.
//
// Three layers: the water itself with its shafts of light, the level surface
// or the bottom at the end of each sight line; then the breaking wave from
// inside (the same mesh as surf.js, another look); then specks that hang in
// the water, which show how fast it goes by.
//
// While the eye goes through the surface both pictures are drawn, and each
// pixel takes the one its own piece of the lens is in: the waterline runs
// across the view.
////////////////////////////////////////////////////////////

import { uniformLoc, attribLoc } from './glLocations.js';
import { AIR_GLSL, SKY_GLSL, SUN_DIR } from './chaseAir.js';
import { WAVE_GLSL } from './chaseWaves.js';
import { SWELL_GLSL } from './swell.js';
import { WATER_GLSL } from './chaseWater.js';
import { FOAM_GLSL } from './foam.js';

/** This far under (or over) the surface the whole lens is. */
export const LENS_M = 0.34;
// How far in front of the eye the waterline is cut.
const LENS_AHEAD_M = 0.2;

const f = v => v.toFixed(4);
const vec3 = v => `vec3(${v.map(f).join(', ')})`;

// The sun's way, bent at the surface: it always stands high under water.
export const SUN_UNDER = (() => {
  const s = Math.hypot(SUN_DIR[0], SUN_DIR[1]);
  const k = 0.752;
  return [SUN_DIR[0] * k, SUN_DIR[1] * k, Math.sqrt(1 - (s * k) ** 2)];
})();

/** The water's own light, straight ahead: what far things fade into (chaseBoard3d.js). */
export function waterFog(tint, up = 0) {
  const t = Math.max(0, Math.min(1, up * 0.5 + 0.5));
  const lift = tintLift(tint);
  return [[0.004, 0.035], [0.085, 0.40], [0.16, 0.54]].map(([lo, hi], i) => (lo + (hi - lo) * t ** 1.3) * lift[i]);
}

/** How the place's own water colour leans against the usual one. */
export function tintLift(tint) {
  const usual = [0.055, 0.19, 0.225];
  if (!tint) return [1, 1, 1];
  const mean = tint.reduce((a, v, i) => a + v / usual[i], 0) / 3;
  return tint.map((v, i) => Math.max(0.6, Math.min(1.5, v / usual[i] / mean)));
}

const UNDER_GLSL = `
uniform vec4 u_lens;     // the way out of the water, and metres under it
uniform float u_waterUp; // metres of water over the eye
uniform vec3 u_lift;
const vec3 SHAFTS = vec3(0.11, 0.21, 0.19);
const vec3 SUN_IN = ${vec3(SUN_UNDER)};
bool dryLens(vec3 dir, float ahead) {
  return u_lens.w < ${f(LENS_M)} && u_lens.w - ${f(LENS_AHEAD_M)} / max(ahead, 0.2) * dot(dir, u_lens.xyz) < 0.0;
}
// The light in the water itself, looking along d.
vec3 waterGlow(vec3 d) {
  vec3 c = mix(vec3(0.003, 0.060, 0.125), vec3(0.010, 0.235, 0.330), smoothstep(-0.95, 0.0, d.z));
  c = mix(c, vec3(0.045, 0.470, 0.560), smoothstep(-0.05, 0.85, d.z));
  c += vec3(0.16, 0.34, 0.30) * pow(max(dot(d, SUN_IN), 0.0), 5.0);
  return c * u_lift;
}
vec3 through(vec3 c, vec3 d, float m) {
  return mix(waterGlow(d), c, exp(-vec3(0.30, 0.066, 0.052) * m));
}
`;

const UNDER_FRAG = `
precision highp float;
uniform vec3 u_r3;
uniform vec3 u_u3;
uniform vec2 u_f;
uniform float u_sp;
uniform float u_cp;
uniform vec2 u_view;
uniform float u_ppm;
uniform float u_dim;
uniform float u_eyeUp;
uniform float u_plane;  // the level surface over the eye, metres; below 0 there is none
uniform float u_time;
${AIR_GLSL}
${SKY_GLSL}
${WAVE_GLSL}
${SWELL_GLSL}
${WATER_GLSL}
${UNDER_GLSL}
// Two drifting layers cross in thin bright lines, as sunlight does under ripples.
float netAt(vec2 q) {
  float a = texture2D(u_ripple, q / 5.3 + vec2(0.021, 0.013) * u_time, 2.5).r;
  float b = texture2D(u_ripple, vec2(q.y, -q.x) / 7.1 + vec2(-0.017, 0.022) * u_time, 2.5).g;
  float c = max(1.0 - 4.0 * abs(a - b), 0.0);
  return c * c;
}
float shafts(vec3 d, float far) {
  float sum = 0.0;
  float go = min(far, 16.0);
  // Neighbours start at different depths, evenly spread, or the steps show.
  float jump = 0.35 + 0.3 * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
  for (int i = 0; i < 12; i++) {
    float t = go * (float(i) + jump) / 12.0;
    vec3 p = d * t;
    float over = max(u_waterUp - p.z, 0.05);
    vec2 q = u_eyeM.xy + p.xy + SUN_IN.xy / SUN_IN.z * over;
    sum += netAt(q * 0.42) * exp(-0.13 * t - 0.10 * over);
  }
  return sum * go / 12.0;
}
void main() {
  float vx = gl_FragCoord.x - u_view.x * 0.5;
  float vu = gl_FragCoord.y - u_view.y * 0.5;
  vec3 fwd = vec3(u_f.x * u_sp, u_f.y * u_sp, -u_cp);
  vec3 d = normalize(u_r3 * vx + u_u3 * vu + fwd * u_focal);
  if (dryLens(d, dot(d, fwd))) discard;
  vec3 c = waterGlow(d);
  float far = 60.0;
  if (u_plane > 0.0 && d.z > 0.004) {
    float t = u_plane / d.z;
    vec2 m = d.xy * t;
    vec2 delta = m * u_ppm;
    vec3 a = ${[[3.1, 0.9, 0.17], [13.7, -0.35, 0.10], [61, 0.4, 0.045]].map(([size, turn, slope], i) => `rippleLayer(m, u_rippleAt[${i}], ${f(size)}, vec2(${f(Math.cos(turn))}, ${f(Math.sin(turn))}), ${f(slope)})`).join(' + ')};
    vec2 g = a.xy;
    float share = swellShare(delta) * u_swellOn;
    if (share > 0.0) {
      float lost;
      g += swellSlope(m, t * t / (u_focal * u_plane), lost) * share;
    }
    vec4 wave = waveAt(delta);
    g += wave.xy * 1.4;
    // Along the surface only its big shapes count.
    g *= smoothstep(0.0, 0.22, d.z);
    vec3 n = normalize(vec3(-g, 1.0));
    vec3 out_ = refract(d, -n, 1.333);
    vec3 down = reflect(d, -n);
    down.z = min(down.z, -0.02);
    vec3 mirror = waterGlow(normalize(down)) * 1.15;
    vec3 seen = mirror;
    if (dot(out_, out_) > 0.0) {
      float cosOut = max(dot(out_, n), 0.0);
      vec3 sky = skyAt(normalize(vec3(out_.xy, max(out_.z, 0.01)))) * vec3(0.93, 1.03, 1.02) + 0.10;
      seen = mix(sky, mirror, 0.02 + 0.98 * pow(1.0 - cosOut, 4.0));
    }
    seen = mix(seen, vec3(0.80, 0.93, 0.95), wave.z * 0.85);
    c = through(seen, d, t);
    far = t;
  } else if (d.z < -0.04) {
    vec4 reef = reefSee(vec3(0.0, 0.0, u_eyeUp / u_ppm), d);
    c = c * reef.a + reef.rgb * 0.8;
    if (reef.a < 0.9) far = 5.0 / -d.z;
  }
  c += SHAFTS * shafts(d, far) * (0.35 + 0.65 * smoothstep(-0.7, 0.6, d.z));
  c = mix(c, WASH, u_dim);
  // Banding shows in smooth dark water.
  c += (waveHash(gl_FragCoord.xy + 7.3) - 0.5) / 160.0;
  gl_FragColor = vec4(c, 1.0);
}
`;

const FULL_VERT = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

/**
 * The breaking wave from inside. Goes with SURF_VERT; `rows` are the numbers
 * of its rows where the crest, the lip's tip, the lip's root and the flat begin.
 */
export const underSurfFrag = rows => `
precision highp float;
varying vec3 v_rel;
varying vec3 v_n;
varying vec4 v_look;
varying vec4 v_on;
varying vec3 v_row;
uniform float u_ppm;
uniform float u_dim;
uniform float u_eyeUp;
uniform float u_time;
uniform vec4 u_surfPlace;
uniform vec4 u_surfWave;
uniform float u_surfSlow;
uniform float u_surfSpill;
uniform vec2 u_f;
uniform float u_sp;
uniform float u_cp;
${AIR_GLSL}
${SKY_GLSL}
${WAVE_GLSL}
${SWELL_GLSL}
${WATER_GLSL}
${FOAM_GLSL}
${UNDER_GLSL}
void main() {
  if (v_look.w <= 0.004) discard;
  vec3 d = normalize(v_rel);
  if (dryLens(d, dot(d, vec3(u_f * u_sp, -u_cp)))) discard;
  float distM = length(v_rel) / u_ppm;
  vec3 n0 = normalize(v_n);
  float out0 = dot(d, n0);
  if (out0 < 0.0) n0 = -n0;
  float q = v_row.x;
  float T = v_on.z;
  vec2 on = v_on.xy;
  vec2 way = u_surfPlace.zw;
  vec2 along = v_rel.xy / u_ppm - way * v_row.y;
  vec3 a = ${[[3.1, 0.9, 0.15], [13.7, -0.35, 0.09], [61, 0.4, 0.03]].map(([size, turn, slope], i) => `rippleLayer(along, u_rippleAt[${i}], ${f(size)}, vec2(${f(Math.cos(turn))}, ${f(Math.sin(turn))}), ${f(slope)})`).join(' + ')};
  // Water drawn up a wall is combed into long lines.
  float steep = clamp(1.0 - abs(n0.z), 0.0, 1.0);
  float up_ = on.y + u_surfWave.z * u_surfWave.x;
  float e = 0.12;
  float c0 = waveNoise(vec2(on.x * 2.3, up_ * 0.16));
  float comb = (waveNoise(vec2((on.x + e) * 2.3, up_ * 0.16)) - c0) / e * 0.10
    + (waveNoise(vec2((on.x + e) * 7.1, up_ * 0.45)) - waveNoise(vec2(on.x * 7.1, up_ * 0.45))) / e * 0.022;
  float k = 1.0 / max(1.0 + abs(n0.z), 0.05);
  float sgn = n0.z < 0.0 ? -1.0 : 1.0;
  vec3 tx = vec3(1.0 - n0.x * n0.x * k, -n0.x * n0.y * k, -n0.x * sgn);
  vec3 ty = vec3(-n0.x * n0.y * k, 1.0 - n0.y * n0.y * k, -n0.y * sgn);
  vec3 n = normalize(n0 - tx * a.x - ty * a.y - vec3(-way.y, way.x, 0.0) * comb * smoothstep(0.1, 0.6, steep));
  n = normalize(mix(n0, n, smoothstep(0.0, 0.25, abs(out0))));
  if (dot(d, n) < 0.03) n = normalize(n + d * (0.03 - dot(d, n)));
  vec3 out_ = refract(d, -n, 1.333);
  vec3 back = reflect(d, -n);
  vec3 mirror = waterGlow(back) * 1.1;
  vec3 seen = mirror;
  if (dot(out_, out_) > 0.0) {
    float cosOut = max(dot(out_, n), 0.0);
    vec3 sky = skyAt(normalize(vec3(out_.xy, max(out_.z, 0.02)))) * vec3(0.93, 1.03, 1.02) + 0.08;
    // Out over the sea there is water, not sky.
    vec3 air = mix(u_waterTint * 1.7 + vec3(0.02, 0.07, 0.08), sky, smoothstep(-0.12, 0.05, out_.z));
    // From the wall one looks into the tube, where the light comes through the lip.
    float tube = smoothstep(0.2, 0.9, T) * (1.0 - smoothstep(2.6, 3.8, T)) * (1.0 - u_surfSpill)
      * smoothstep(${f(rows.root - 6)}, ${f(rows.root)}, q) * (1.0 - smoothstep(${f(rows.flat + 6)}, ${f(rows.flat + 12)}, q));
    float ahead = dot(out_.xy, way);
    float curtain = tube * smoothstep(-0.25, 0.25, ahead) * (1.0 - smoothstep(0.75, 0.98, abs(dot(out_.xy, vec2(-way.y, way.x)))));
    vec2 cu = vec2(on.x + out_.x * 2.0 - out_.y * 2.0, out_.z * 3.0 - u_time * 1.4);
    float streak = waveNoise(cu * vec2(2.6, 0.5)) * 0.6 + waveNoise(cu * vec2(7.5, 1.1)) * 0.4;
    vec3 lip = mix(vec3(0.02, 0.30, 0.31), vec3(0.42, 0.88, 0.76), clamp(0.15 + 0.8 * streak * (0.5 + 0.7 * max(out_.z, 0.0)), 0.0, 1.0));
    air = mix(air, lip, 0.9 * curtain);
    seen = mix(air, mirror, 0.02 + 0.98 * pow(1.0 - cosOut, 4.0));
  }
  // White water from inside is cloud on cloud, lit from above.
  float much = v_look.x;
  if (much > 0.01) {
    float s = sqrt(u_surfSlow);
    vec2 p = vec2(on.x, on.y + u_surfWave.z * u_surfWave.x) / s;
    vec4 fo = foamAt(p);
    vec4 big = foamAt(vec2(p.y, -p.x) / 3.7 + 0.3 * u_time * vec2(0.0, 0.4));
    // Close up there have to be small billows too.
    vec4 fine = foamAt(p * 2.7 + vec2(0.0, -0.5 * u_time));
    float puff = waveNoise(p * 1.1 + vec2(0.0, 0.35 * u_time)) * 0.6 + waveNoise(p * 2.9 - vec2(0.0, 0.5 * u_time)) * 0.4;
    float cloud = big.r * 0.45 + fo.r * 0.3 + fine.r * 0.25;
    float thick = smoothstep(0.95 - much, 1.5 - much, cloud + 0.18);
    float light = clamp(0.06 + 0.55 * cloud + 0.75 * (puff - 0.5) + 0.6 * big.z + 0.5 * fine.z + 0.22 * n0.z, 0.0, 1.0);
    seen = mix(seen, mix(vec3(0.02, 0.17, 0.21), vec3(0.80, 0.95, 0.94), light), min(thick + 0.35 * much, 1.0));
  }
  vec3 c = through(seen, d, distM);
  // The shafts between here and there, all in one.
  c += SHAFTS * 2.1 * (1.0 - exp(-0.13 * min(distM, 16.0))) * (0.35 + 0.65 * smoothstep(-0.7, 0.6, d.z));
  c = mix(c, WASH, u_dim);
  gl_FragColor = vec4(c, v_look.w);
}
`;

// Specks that hang in the water, in a box that goes along with the eye.
const BOX_M = 9;
const SPECK_VERT = `
attribute vec4 a_speck;
uniform float u_eyeZ;
uniform vec2 u_f;
uniform vec3 u_r3;
uniform vec3 u_u3;
uniform float u_sp;
uniform float u_cp;
uniform float u_focal;
uniform vec2 u_view;
uniform float u_ppm;
uniform vec3 u_box;  // the eye's place in the box, 0..1
uniform float u_ceil; // the surface over the eye, metres
varying float v_a;
void main() {
  vec3 p = (fract(a_speck.xyz - u_box) - 0.5) * ${f(BOX_M)};
  float r = length(p);
  vec3 d = p * u_ppm;
  float vd = (d.x * u_f.x + d.y * u_f.y) * u_sp - d.z * u_cp;
  gl_Position = vec4(2.0 * u_focal * dot(d, u_r3) / u_view.x, 2.0 * u_focal * dot(d, u_u3) / u_view.y, vd - 2.0, vd);
  float px = (0.004 + 0.010 * a_speck.w * a_speck.w) * u_ppm * u_focal / max(vd, 1.0);
  gl_PointSize = clamp(px, 1.2, 9.0);
  v_a = (1.0 - smoothstep(0.30, 0.5, r / ${f(BOX_M)})) * smoothstep(0.25, 0.8, r) * step(p.z, u_ceil) * min(px, 1.0) * (0.25 + 0.5 * a_speck.w);
}
`;
const SPECK_FRAG = `
precision mediump float;
varying float v_a;
void main() {
  vec2 g = gl_PointCoord * 2.0 - 1.0;
  float a = v_a * (1.0 - smoothstep(0.2, 1.0, dot(g, g)));
  if (a < 0.01) discard;
  gl_FragColor = vec4(0.72, 0.93, 0.92, a);
}
`;
const SPECKS = 420;

/** Everything here in the ground renderer's context. `link` builds a program. */
export function createUnderwater(gl, link) {
  const full = link(FULL_VERT, UNDER_FRAG);
  const specks = link(SPECK_VERT, SPECK_FRAG);
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const speckBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, speckBuf);
  gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: SPECKS * 4 }, rnd), gl.STATIC_DRAW);

  /** What every program with UNDER_GLSL needs, for `eye` (see draw). */
  function look(p, eye, air, tint) {
    const at = name => uniformLoc(gl, p, name);
    gl.uniform4f(at('u_lens'), eye.n[0], eye.n[1], eye.n[2], eye.depth);
    gl.uniform1f(at('u_waterUp'), Math.max(0.05, eye.up));
    gl.uniform3fv(at('u_lift'), tintLift(tint));
    gl.uniform3f(at('u_eyeM'), air.eyeM[0], air.eyeM[1], air.eyeM[2]);
    gl.uniform1f(at('u_skyTime'), air.time);
    gl.uniform1f(at('u_time'), air.time % 1000);
  }

  function points(p, name, buf, size, kind, count) {
    const a = attribLoc(gl, p, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, size, gl.FLOAT, false, 0, 0);
    gl.drawArrays(kind, 0, count);
    gl.disableVertexAttribArray(a);
  }

  return {
    look,
    /**
     * `eye`: { depth, n, up, plane } in metres (engine.js eyeWater). `view` and
     * `surface` as in chaseGround.js. `wave()` draws the breaking wave.
     */
    draw(eye, camera, air, tint, view, surface, wave) {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      view(full);
      surface(full);
      look(full, eye, air, tint);
      gl.uniform1f(uniformLoc(gl, full, 'u_plane'), eye.plane);
      points(full, 'a_pos', quad, 2, gl.TRIANGLES, 3);
      if (wave) wave();
      if (eye.depth < LENS_M) return;
      view(specks);
      const at = name => uniformLoc(gl, specks, name);
      gl.uniform1f(at('u_ppm'), air.ppm);
      const wrap = v => { const k = v / BOX_M; return k - Math.floor(k); };
      gl.uniform3f(at('u_box'), wrap(air.eyeM[0]), wrap(air.eyeM[1]), wrap(air.eyeM[2] + 0.02 * air.time));
      gl.uniform1f(at('u_ceil'), eye.up);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      points(specks, 'a_speck', speckBuf, 4, gl.POINTS, SPECKS);
      gl.disable(gl.BLEND);
    }
  };
}
