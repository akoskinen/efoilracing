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
// inside (the same mesh as surf.js, another look); then what hangs in the
// water: specks, near and far, that show how the eye moves, and the air that
// white water drives down, on its way back up.
//
// Every layer gets the light in the water from one function (lightIn), with
// the same beams, so no layer ends in an edge of its own.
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
import { foamTexture } from './foam.js';
import { VIEW, VIEWS } from './chaseBuoys3d.js';

/** This far under (or over) the surface the whole lens is. */
export const LENS_M = 0.34;
// How far in front of the eye the waterline is cut.
export const LENS_AHEAD_M = 0.2;

const f = v => v.toFixed(4);

// The water is never quite flat where it meets the lens, not even on a still
// day (Antti, 1 January 2027): these lie along the line, [length m, height m].
// Short ones are low, as real ripples are, or the line looks sawn.
const LENS_WAVES = [[0.83, 0.0034], [0.37, 0.0019], [0.151, 0.0009], [0.061, 0.0003]];
// They pass faster when the camera does, but never so fast that they flicker.
const LENS_PASS_MS = 0.55;

/**
 * The shape of the waterline on the lens. `step` moves it on by `dt` seconds of
 * the water's clock for an eye that moves at `ms`, and `waves` is then [height,
 * 2 pi over the length, phase] of each, for `lensRise` and the shader alike.
 * `rough` makes them higher, and at `depth` metres, where the line leaves the
 * picture, they are gone.
 */
export function createLensLine() {
  const phase = LENS_WAVES.map((_, i) => 1.7 * i);
  const waves = LENS_WAVES.map(() => [0, 1, 0]);
  return {
    waves,
    step(dt, { ms = 0, rough = 1, depth = 0 } = {}) {
      const pass = ms / (1 + Math.abs(ms) / LENS_PASS_MS);
      const near = Math.max(0, Math.min(1, (LENS_M - Math.abs(depth)) / 0.06));
      LENS_WAVES.forEach(([long, high], i) => {
        const k = 2 * Math.PI / long;
        // Real ripples run at their own pace, every other one the other way.
        const own = Math.sqrt(9.81 * k + 7.3e-5 * k ** 3) * (i % 2 ? -0.55 : 0.4);
        phase[i] = (phase[i] + dt * (own + k * pass)) % (2 * Math.PI);
        waves[i][0] = high * rough * near;
        waves[i][1] = k;
        waves[i][2] = phase[i];
      });
    }
  };
}

/** How much higher the water stands `s` metres along the line. */
export const lensRise = (waves, s) => waves.reduce((h, [a, k, p]) => h + a * Math.sin(k * s + p), 0);
const vec3 = v => `vec3(${v.map(f).join(', ')})`;

// The sun's way, bent at the surface: it always stands high under water.
export const SUN_UNDER = (() => {
  const s = Math.hypot(SUN_DIR[0], SUN_DIR[1]);
  const k = 0.752;
  return [SUN_DIR[0] * k, SUN_DIR[1] * k, Math.sqrt(1 - (s * k) ** 2)];
})();

// Two ways across the beams of light, which all run along SUN_UNDER.
const BEAM_SIDE = (() => {
  const [x, y, z] = SUN_UNDER;
  const l = Math.hypot(x, y);
  const a = [-y / l, x / l, 0];
  return [a, [-z * a[1], z * a[0], x * a[1] - y * a[0]]];
})();
// The beams stay where they are while the eye moves slowly. Faster than this,
// m/s, they come along, or they would flash by at riding speed.
const BEAM_PASS_MS = 1.4;

/** How far the beams' pattern moves for an eye that moved `m` metres in `dt`. */
export function beamStep(m, dt) {
  if (!(dt > 0)) return 0;
  const v = Math.abs(m) / dt;
  return v > 200 ? 0 : m / (1 + v / BEAM_PASS_MS);
}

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
uniform vec2 u_beamAt;   // where the eye is among the beams, metres
const vec3 SHAFTS = vec3(0.11, 0.21, 0.19);
const vec3 SUN_IN = ${vec3(SUN_UNDER)};
const vec3 BEAM_A = ${vec3(BEAM_SIDE[0])};
const vec3 BEAM_B = ${vec3(BEAM_SIDE[1])};
uniform vec3 u_lensLine[${LENS_WAVES.length}]; // createLensLine
bool dryLens(vec3 dir, vec3 fwd) {
  if (u_lens.w >= ${f(LENS_M)}) return false;
  vec3 at = dir * ${f(LENS_AHEAD_M)} / max(dot(dir, fwd), 0.2);
  vec3 side = cross(u_lens.xyz, fwd);
  float s = dot(at, side) / max(length(side), 1e-4);
  float rise = 0.0;
  for (int i = 0; i < ${LENS_WAVES.length}; i++) rise += u_lensLine[i].x * sin(u_lensLine[i].y * s + u_lensLine[i].z);
  return u_lens.w + rise < dot(at, u_lens.xyz);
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
// The sun in the water between the eye and what is \`far\` metres off. Swells
// gather it into beams that run down from the surface, all the same way, so
// they seem to spread from where the sun stands. Looked up on three rounds
// about the eye along that way: there a beam is one straight line by itself.
float beamsIn(vec3 d, float far) {
  vec2 q = vec2(dot(d, BEAM_A), dot(d, BEAM_B));
  float s = max(length(q), 0.03);
  q /= s;
  float sum = 0.0;
  float r = 3.5;
  for (int i = 0; i < 3; i++) {
    float t = r / s;
    float over = max(u_waterUp - t * d.z, 0.0);
    vec2 p = (u_beamAt + q * r) / (0.20 * r) + float(i) * vec2(2.1, 4.7);
    float v = sin(p.x + 1.3 * sin(p.y * 0.7 + 0.13 * u_time)) * sin(p.y * 1.1 + 1.1 * sin(p.x * 0.6 - 0.10 * u_time));
    sum += smoothstep(-0.15, 1.0, v) * exp(-0.045 * t - 0.075 * over) * smoothstep(0.75 * t, 1.4 * t, far);
    r *= 2.3;
  }
  return sum;
}
vec3 lightIn(vec3 d, float far) {
  float toSun = max(dot(d, SUN_IN), 0.0);
  float haze = 0.85 * (1.0 - exp(-0.13 * min(far, 24.0))) * (0.35 + 0.65 * smoothstep(-0.7, 0.6, d.z));
  return SHAFTS * (haze + beamsIn(d, far) * (0.5 + 0.8 * toSun * toSun)) * u_lift;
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
uniform vec4 u_buoys[${VIEWS}];  // metres from the eye, and how far out its front is
uniform sampler2D u_buoyTile;
// The buoy a ray from the surface at m meets, up in the air or down in the water:
// its colour, with how much of it. Its near side leans in to the tip.
vec4 buoyAt(vec2 m, vec3 way) {
  vec4 seen = vec4(0.0);
  float near = 1e4;
  for (int i = 0; i < ${VIEWS}; i++) {
    vec4 b = u_buoys[i];
    if (b.z <= 0.0) continue;
    vec2 n = -normalize(b.xy);
    vec2 side = vec2(n.y, -n.x);
    float along = dot(way.xy, n);
    float off = dot(m - b.xy, n);
    // The hull stands out toward the eye in the middle and falls back to its
    // corners: the middle first, then again for how far to the side it was.
    float out_ = 0.45 * b.z;
    float s = 0.0;
    float x = 0.0;
    float lean = 0.0;
    for (int k = 0; k < 2; k++) {
      lean = along + max(way.z, 0.0) * out_ / 1.5;
      s = min(out_ - off, 0.0) / min(lean, -0.01);
      x = dot(m + s * way.xy - b.xy, side);
      out_ = b.z * (0.9 - 0.75 * min(abs(x) / 1.1, 1.0));
    }
    float z = s * way.z;
    if (s <= 0.0 || lean > -0.02 || s > near || abs(x) > ${f(VIEW.wideM / 2 - 0.02)} || z > ${f(VIEW.topM - 0.02)} || z < ${f(0.02 - VIEW.lowM)}) continue;
    vec4 c = texture2D(u_buoyTile, vec2(x / ${f(VIEW.wideM)} + 0.5, (float(i) + (${f(VIEW.topM)} - z) / ${f(VIEW.topM + VIEW.lowM)}) / ${f(VIEWS)}));
    // Nearly along its side a ray meets nothing for sure.
    c *= smoothstep(-0.02, -0.12, lean);
    if (c.a < 0.02) continue;
    seen = c;
    near = s;
  }
  return seen;
}
void main() {
  float vx = gl_FragCoord.x - u_view.x * 0.5;
  float vu = gl_FragCoord.y - u_view.y * 0.5;
  vec3 fwd = vec3(u_f.x * u_sp, u_f.y * u_sp, -u_cp);
  vec3 d = normalize(u_r3 * vx + u_u3 * vu + fwd * u_focal);
  if (dryLens(d, fwd)) discard;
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
    vec4 hull = buoyAt(m, down);
    mirror = mix(mirror, hull.rgb / max(hull.a, 0.02) * vec3(0.13, 0.40, 0.46), 0.7 * hull.a);
    vec3 seen = mirror;
    if (dot(out_, out_) > 0.0) {
      float cosOut = max(dot(out_, n), 0.0);
      vec3 sky = skyAt(normalize(vec3(out_.xy, max(out_.z, 0.01)))) * vec3(0.93, 1.03, 1.02) + 0.10;
      vec4 buoy = buoyAt(m, out_);
      sky = sky * (1.0 - buoy.a) + buoy.rgb * vec3(0.90, 1.0, 0.99);
      seen = mix(sky, mirror, 0.02 + 0.98 * pow(1.0 - cosOut, 4.0));
    }
    seen = mix(seen, vec3(0.80, 0.93, 0.95), wave.z * 0.85);
    // No line where the surface runs out into the distance.
    c = mix(c, through(seen, d, t), smoothstep(0.004, 0.10, d.z));
    far = t;
  } else if (d.z < -0.04) {
    vec4 reef = reefSee(vec3(0.0, 0.0, u_eyeUp / u_ppm), d);
    c = c * reef.a + reef.rgb * 0.8;
    if (reef.a < 0.9) far = 5.0 / -d.z;
  }
  c += lightIn(d, far);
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
${UNDER_GLSL}
void main() {
  if (v_look.w <= 0.004) discard;
  vec3 d = normalize(v_rel);
  if (dryLens(d, vec3(u_f * u_sp, -u_cp))) discard;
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
  vec3 n = normalize(n0 - tx * a.x - ty * a.y - vec3(-way.y, way.x, 0.0) * comb * smoothstep(0.1, 0.6, steep) * smoothstep(0.5, 5.0, abs(on.x)));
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
  // Where its two halves shut on each other it is all white water, and along
  // the surface one sees the water mirrored in it, not the foam on it.
  float peak = 1.0 - smoothstep(1.5, 6.0, abs(on.x) / u_surfSlow);
  float much = max(v_look.x, 0.9 * peak * smoothstep(1.7, 2.6, T) * (1.0 - smoothstep(5.0, 8.0, T)) * (1.0 - smoothstep(${f(rows.flat + 2)}, ${f(rows.flat + 8)}, q)));
  much *= smoothstep(0.0, 0.16, abs(out0));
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
  c += lightIn(d, distM);
  c = mix(c, WASH, u_dim);
  gl_FragColor = vec4(c, v_look.w);
}
`;

// What hangs in the water, in a box that goes along with the eye. Each point
// keeps its own place in the world. The small box shows the eye's own moves,
// the large one gives the water its depth.
const POINT_CAMERA = `
uniform vec2 u_f;
uniform vec3 u_r3;
uniform vec3 u_u3;
uniform float u_sp;
uniform float u_cp;
uniform float u_focal;
uniform vec2 u_view;
uniform float u_ppm;
uniform float u_boxM;
uniform vec3 u_box;    // the eye's place in the box, 0..1
uniform float u_time;
uniform float u_in;    // 0..1 as the lens goes under
varying float v_a;
varying float v_far;
float seePoint(vec3 p) {
  vec3 d = p * u_ppm;
  float vd = (d.x * u_f.x + d.y * u_f.y) * u_sp - d.z * u_cp;
  gl_Position = vec4(2.0 * u_focal * dot(d, u_r3) / u_view.x, 2.0 * u_focal * dot(d, u_u3) / u_view.y, vd - 1.0, vd);
  v_far = length(p);
  return u_ppm * u_focal / max(vd, 1.0);
}
`;
const SPECK_VERT = `
attribute vec4 a_speck;
uniform float u_ceil;  // the surface over the eye, metres
uniform vec2 u_size;   // of the smallest, and how much larger the largest
${POINT_CAMERA}
void main() {
  vec3 p = (fract(a_speck.xyz - u_box) - 0.5) * u_boxM;
  p += 0.12 * sin(u_time * (0.25 + 0.3 * a_speck.yzx) + 6.28 * a_speck.zxy);
  float px = (u_size.x + u_size.y * a_speck.w * a_speck.w) * seePoint(p);
  float r = v_far / u_boxM;
  gl_PointSize = clamp(px, 1.5, 11.0);
  v_a = u_in * (1.0 - smoothstep(0.30, 0.5, r)) * smoothstep(0.25, 0.9, v_far) * step(p.z, u_ceil) * min(px / 1.5, 1.0) * (0.35 + 0.5 * a_speck.w);
}
`;
const SPECK_FRAG = `
precision mediump float;
varying float v_a;
varying float v_far;
void main() {
  vec2 g = gl_PointCoord * 2.0 - 1.0;
  float a = v_a * (1.0 - smoothstep(0.15, 1.0, dot(g, g))) * exp(-0.05 * v_far);
  if (a < 0.01) discard;
  gl_FragColor = vec4(0.72, 0.93, 0.92, a);
}
`;
const SPECKS = 450;
const SPECK_BOXES = [[9, 0.004, 0.010], [30, 0.014, 0.024]];

// The air under white water. The wave drives it down where it has broken and
// runs on, and the air comes up behind it, thinning out, in clouds.
const RISE_VERT = `
attribute vec4 a_speck;
uniform float u_plane;
uniform vec4 u_surfPlace;
uniform vec4 u_surfWave;
uniform float u_surfFull;
uniform float u_surfSlow;
uniform float u_surfWide;
uniform vec2 u_surfSide;
${POINT_CAMERA}
void main() {
  float big = step(0.96, a_speck.w);
  float up = mix(0.20 + 0.55 * a_speck.w, 0.12, big);
  vec3 p = (fract(a_speck.xyz - u_box) - 0.5) * u_boxM;
  // Up and down only as far as the air goes, by a size that never changes.
  float low = 1.0 + 0.75 * u_surfFull;
  float tall = low + 0.3 * u_surfFull;
  p.z = u_plane - low + tall * fract(a_speck.z + up * u_time / tall);
  vec2 rel = p.xy - u_surfPlace.xy / u_ppm;
  // Drawn together into clouds.
  vec2 pull = 0.75 * u_surfSlow * vec2(sin(rel.x * 2.1 / u_surfSlow + sin(rel.y * 0.7)), sin(rel.y * 1.9 / u_surfSlow + sin(rel.x * 0.6)));
  p.xy += 0.6 * pull;
  rel += 0.6 * pull;
  vec2 way = u_surfPlace.zw;
  float along = dot(rel, way);
  float across = dot(rel, vec2(-way.y, way.x));
  float s = abs(across);
  float h = u_surfWave.y;
  // Seconds since the wave came by here, and how long it had been breaking.
  float age = u_surfWave.x - s * s / (1400.0 * u_surfWide * u_surfWave.z) - along / u_surfWave.z;
  float r3 = 3.0 * u_surfWide;
  float T = (u_surfWave.x - age - (sqrt(s * s + r3 * r3) - r3) / u_surfWave.w) / u_surfSlow;
  float old = max(age, 0.0) / u_surfSlow;
  float much = smoothstep(0.6, 1.6, T) * (1.0 - smoothstep(u_surfSide.x, u_surfSide.y, s / u_surfWide))
    * smoothstep(-1.1 * h / u_surfWave.z, 0.1, age) * exp(-old / 3.5);
  vec2 c = vec2(across, along) / u_surfSlow;
  float cloud = 0.5 + 0.5 * sin(c.x * 0.8 + 1.7 * sin(c.y * 0.5)) * sin(c.y * 0.9 + 1.4 * sin(c.x * 0.45 + 2.0));
  float deepest = (0.8 + h * (0.30 + 0.30 * exp(-old / 2.0))) * (0.45 + 0.9 * cloud);
  float deep = u_plane - p.z;
  much *= (1.0 - smoothstep(0.35 * deepest, deepest, deep)) * (0.25 + 0.75 * cloud);
  p.xy += 0.05 * sin(u_time * (2.0 + 2.5 * a_speck.yx) + 6.28 * a_speck.xy);
  float px = mix(0.016 + 0.050 * a_speck.w * a_speck.w * a_speck.w, 0.12 + 6.0 * (a_speck.w - 0.96), big) * seePoint(p);
  gl_PointSize = clamp(px, 1.5, 130.0);
  v_a = u_in * much * min(px / 1.5, 1.0) * mix(0.95, 0.22, big) * smoothstep(0.4, mix(1.2, 3.5, big), v_far)
    * (1.0 - smoothstep(0.36, 0.5, v_far / u_boxM));
  if (v_a < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;
// What the falling lip drives down. Where it lands, and as long as the white
// water rolls over a spot, plumes of air shoot down, billow out, are turned
// about by the eddies they make, and come up again as they fade. Puffs are the
// mass of it, and the fine bubbles hang on longest.
const PLUME_VERT = `
attribute vec4 a_speck;
uniform float u_plane;
uniform vec4 u_surfPlace;
uniform vec4 u_surfWave;
uniform float u_surfFull;
uniform float u_surfSlow;
uniform float u_surfWide;
uniform float u_surfReach;
uniform vec2 u_surfSide;
${POINT_CAMERA}
varying float v_own;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  v_a = 0.0;
  v_own = a_speck.w;
  float puff = step(a_speck.w, 0.45);
  vec3 p = (fract(a_speck.xyz - u_box) - 0.5) * u_boxM;
  vec2 rel = p.xy - u_surfPlace.xy / u_ppm;
  vec2 way = u_surfPlace.zw;
  float along = dot(rel, way);
  float across = dot(rel, vec2(-way.y, way.x));
  float s = abs(across);
  float side = 1.0 - smoothstep(u_surfSide.x, u_surfSide.y, s / u_surfWide);
  float h = u_surfWave.y * side;
  if (h < 0.3) return;
  float behind = (u_surfWave.x - s * s / (1400.0 * u_surfWide * u_surfWave.z)) - along / u_surfWave.z;
  // The lip lands this far ahead of its crest.
  float age = behind + u_surfReach * h / u_surfWave.z;
  if (age < 0.0 || age > 9.0 * sqrt(u_surfSlow)) return;
  float r3 = 3.0 * u_surfWide;
  float T = (u_surfWave.x - behind - (sqrt(s * s + r3 * r3) - r3) / u_surfWave.w) / u_surfSlow;
  float hit = smoothstep(0.35, 1.0, T);
  // The first landing goes deepest.
  hit *= 0.72 + 0.28 * exp(-max(T - 1.0, 0.0) * 0.7);
  if (hit <= 0.0) return;
  float slow = sqrt(u_surfSlow);
  float old = age / slow;
  // Jets a few metres apart: some go deep, between them little does.
  vec2 c = vec2(across, along) / (0.55 * u_surfSlow + 0.45);
  float jet = 0.5 + 0.28 * sin(c.x * 1.3 + 1.7 * sin(c.y * 0.6)) + 0.22 * sin(c.y * 1.6 - 1.5 * sin(c.x * 0.7) + 2.0);
  float most = h * (0.35 + 0.75 * jet) + 0.5;
  float r = pow(a_speck.z, 0.75);
  float down = most * r * (1.0 - exp(-2.6 * old)) * (0.30 + 0.70 * exp(-old / 2.4));
  // Up again: the big ones first.
  down -= (0.10 + 0.35 * a_speck.x * puff) * max(old - 1.2, 0.0);
  // Under white water the surface itself stands higher.
  float ahead = -behind * u_surfWave.z;
  float up = 0.42 * h * exp(-ahead * ahead / (2.4 * h * h));
  p.z = u_plane + up - 0.05 - max(down, 0.0);
  // Eddies: slow large ones and quick small ones, wider as time goes.
  float far = 1.0 - exp(-old / 1.6);
  vec3 q = vec3(rel, p.z);
  p += far * slow * 0.75 * sin(q.yzx * (1.1 / slow) + vec3(0.0, 2.1, 4.2) + 0.7 * old + 1.3 * sin(q.zxy * (0.6 / slow)));
  p += far * 0.28 * sin(q.zxy * 2.9 + vec3(1.0, 3.0, 5.0) - 1.5 * old);
  p.z = min(p.z, u_plane + up);
  float size = puff > 0.5 ? (0.16 + 0.30 * a_speck.y) * (1.0 + 1.6 * far) * max(slow, pow(u_boxM / 27.0, 1.35)) : 0.012 + 0.030 * a_speck.x * a_speck.x;
  float px = size * seePoint(p);
  gl_PointSize = clamp(px, 1.5, 0.35 * u_view.y);
  float lasts = puff > 0.5 ? exp(-old / 2.1) : exp(-old / 3.6);
  // Deep down there is less and less of it.
  float thin = 1.0 - 0.75 * smoothstep(0.35, 1.0, r);
  v_a = u_in * hit * lasts * thin * (0.25 + 0.75 * jet) * mix(0.95, 0.72, puff) * min(px / 1.5, 1.0) * smoothstep(0.0, 0.12, age)
    * smoothstep(mix(0.3, 0.8, puff), mix(1.0, 3.2, puff), v_far) * (1.0 - smoothstep(0.36, 0.5, v_far / u_boxM));
  if (v_a < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;
const PLUME_FRAG = `
precision highp float;
uniform sampler2D u_foamTile;
uniform vec3 u_deep; // the water's own light, for what is far off
varying float v_a;
varying float v_far;
varying float v_own;
void main() {
  vec2 g = gl_PointCoord * 2.0 - 1.0;
  float r = dot(g, g);
  if (r > 1.0) discard;
  float a = v_a * (1.0 - r);
  float light = 0.92;
  if (v_own < 0.45) {
    vec4 n = texture2D(u_foamTile, g * 0.16 + v_own * vec2(7.3, 4.1));
    a *= smoothstep(0.05, 0.75, 1.1 * n.r + 0.35 * n.g + 0.20 - 0.7 * r);
    light = 0.55 - 0.16 * g.y + 0.38 * n.r;
  }
  if (a < 0.01) discard;
  vec3 c = mix(vec3(0.16, 0.56, 0.60), vec3(0.80, 1.0, 0.99), clamp(light, 0.0, 1.0));
  gl_FragColor = vec4(mix(u_deep, c, exp(-0.045 * v_far)), a);
}
`;
const RISES = 9000;
const RISE_BOX_M = [24, 56];
const PLUME_BOX_M = [30, 84];

/** Everything here in the ground renderer's context. `link` builds a program. */
export function createUnderwater(gl, link) {
  const full = link(FULL_VERT, UNDER_FRAG);
  const specks = link(SPECK_VERT, SPECK_FRAG);
  const rise = link(RISE_VERT, SPECK_FRAG);
  const plume = link(PLUME_VERT, PLUME_FRAG);
  const coarse = !!globalThis.matchMedia?.('(pointer: coarse)').matches;
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const speckBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, speckBuf);
  gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: RISES * 4 }, rnd), gl.STATIC_DRAW);

  // The buoys' pictures (buoyViews), taken over when they change.
  const BUOY_UNIT = 15;
  let buoyTex = null;
  let buoyVersion = -1;
  const NO_BUOYS = new Float32Array(VIEWS * 4);
  function bindBuoys(p, buoys) {
    gl.activeTexture(gl.TEXTURE0 + BUOY_UNIT);
    if (!buoyTex) {
      buoyTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, buoyTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    gl.bindTexture(gl.TEXTURE_2D, buoyTex);
    if (buoys && buoys.version !== buoyVersion) {
      buoyVersion = buoys.version;
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, buoys.canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(uniformLoc(gl, p, 'u_buoyTile'), BUOY_UNIT);
    gl.uniform4fv(uniformLoc(gl, p, 'u_buoys'), buoys ? buoys.at : NO_BUOYS);
  }

  const NO_LINE = LENS_WAVES.map(() => [0, 1, 0]);
  const beam = { at: [0, 0], eye: null, time: 0 };
  function stepBeams(eyeM, time) {
    const dt = time - beam.time;
    if (beam.eye && dt > 0 && dt < 0.5) {
      const moved = eyeM.map((v, i) => v - beam.eye[i]);
      const across = BEAM_SIDE.map(a => a[0] * moved[0] + a[1] * moved[1] + a[2] * moved[2]);
      const go = Math.hypot(...across);
      const k = go > 0 ? beamStep(go, dt) / go : 0;
      beam.at = beam.at.map((v, i) => v + across[i] * k);
    }
    beam.eye = [...eyeM];
    beam.time = time;
  }

  /** What every program with UNDER_GLSL needs, for `eye` (see draw). */
  function look(p, eye, air, tint) {
    const at = name => uniformLoc(gl, p, name);
    gl.uniform4f(at('u_lens'), eye.n[0], eye.n[1], eye.n[2], eye.depth);
    gl.uniform3fv(at('u_lensLine'), (eye.line || NO_LINE).flat());
    gl.uniform1f(at('u_waterUp'), Math.max(0.05, eye.up));
    gl.uniform3fv(at('u_lift'), tintLift(tint));
    gl.uniform2f(at('u_beamAt'), beam.at[0], beam.at[1]);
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
     * `eye`: { depth, n, up, plane } in metres (engine.js eyeWater), and the
     * `buoys` round it (buoyViews in chaseBuoys3d.js). `view` and
     * `surface` as in chaseGround.js. `wave()` draws the breaking wave of
     * `surf` ({ place, waves }, surf.js), with its depth.
     */
    draw(eye, camera, air, tint, view, surface, wave, surf = null) {
      stepBeams(air.eyeM, air.time);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      view(full);
      surface(full);
      look(full, eye, air, tint);
      gl.uniform1f(uniformLoc(gl, full, 'u_plane'), eye.plane);
      bindBuoys(full, eye.buoys);
      points(full, 'a_pos', quad, 2, gl.TRIANGLES, 3);
      if (wave) wave();
      if (eye.depth < LENS_M) return;
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      // The wave left its depth: what is behind its face does not show.
      if (wave) gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      const hang = (p, boxM) => {
        view(p);
        const at = name => uniformLoc(gl, p, name);
        const wrap = v => v / boxM - Math.floor(v / boxM);
        gl.uniform1f(at('u_ppm'), air.ppm);
        gl.uniform1f(at('u_boxM'), boxM);
        gl.uniform3f(at('u_box'), wrap(air.eyeM[0]), wrap(air.eyeM[1]), wrap(air.eyeM[2]));
        gl.uniform1f(at('u_time'), air.time % 1000);
        gl.uniform1f(at('u_in'), Math.min(1, (eye.depth - LENS_M) / 0.4));
        return at;
      };
      for (const [boxM, small, more] of SPECK_BOXES) {
        const at = hang(specks, boxM);
        gl.uniform1f(at('u_ceil'), Math.max(eye.up, eye.plane));
        gl.uniform2f(at('u_size'), small, more);
        points(specks, 'a_speck', speckBuf, 4, gl.POINTS, SPECKS);
      }
      for (const w of surf ? surf.waves : []) {
        if (w.t < 0 || w.h < 0.3) continue;
        const p = surf.place;
        const off = w.off * p.ppm;
        for (const kind of [rise, plume]) {
          const [least, most] = kind === plume ? PLUME_BOX_M : RISE_BOX_M;
          const at = hang(kind, Math.max(least, Math.min(most, w.full * (kind === plume ? 7 : 5))));
          gl.uniform1f(at('u_plane'), eye.plane);
          gl.uniform4f(at('u_surfPlace'), p.x - p.dy * off - camera.eyeX, p.y + p.dx * off - camera.eyeY, p.dx, p.dy);
          gl.uniform4f(at('u_surfWave'), w.t, w.h, p.speed, p.peel);
          gl.uniform1f(at('u_surfFull'), w.full);
          gl.uniform1f(at('u_surfSlow'), p.slow);
          gl.uniform1f(at('u_surfWide'), p.wide);
          gl.uniform2f(at('u_surfSide'), p.side[0], p.side[1]);
          if (kind === plume) {
            gl.uniform1f(at('u_surfReach'), p.reach);
            gl.uniform3fv(at('u_deep'), waterFog(tint, 0.1));
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, foamTexture(gl));
            gl.uniform1i(at('u_foamTile'), 0);
          }
          points(kind, 'a_speck', speckBuf, 4, gl.POINTS, coarse ? RISES / 3 : RISES);
        }
      }
      gl.depthMask(true);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
    }
  };
}
