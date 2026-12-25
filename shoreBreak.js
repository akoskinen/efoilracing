////////////////////////////////////////////////////////////
// shoreBreak.js — what a wave leaves behind: white water that boils and
// opens into lace where it has passed, and the last of it running up the
// beach and draining back.
//
// Nothing is stored. Each breaking wave says when it came by a spot, and from
// that follows how old the foam there is (leftFoam). On the beach each wave
// sends one sheet of water up the sand: thrown up at a speed, slowed by the
// slope, and pulled back, so its front draws a parabola in time (swash). It
// carries its foam along, draws it out into strings, and leaves a line of it
// and dark wet sand at the highest point it reached.
//
// At a surf spot the sheets come with the very waves one sees (surf.js). On
// any other coast with swell they come by the swell's own period. Lakes have
// neither.
////////////////////////////////////////////////////////////

import { uniformLoc } from './glLocations.js';
import { FOAM_GLSL, foamTexture } from './foam.js';

const f = v => v.toFixed(4);
export const SHORE_WAVES = 4;
// Dry sand, unless the surf spot has its own `sand` (SURF_SPOTS).
const SAND = [0.76, 0.655, 0.49];
/** How a breaking crest bends back from its peak (metres, for a wave of the usual width). surf.js builds on these. */
export const SURF_BEND_M = 700;
export const SURF_ROUND_M = 3;
// White water behind a wave is gone after this long, at REF size.
const LEFT_S = 16;
// A sheet's foam line and the wet sand stay this long after it has drained.
const DRY_S = 16;
// The highest a swell's own sheets run up a beach, metres along the sand.
const SWELL_RUN_M = 9;

/** How far up the sand (metres along it) the sheet of a wave this high runs. */
export const runUp = heightM => 2.6 * heightM ** 0.75;
/** How long a sheet that runs up `runM` takes, up and back. */
export const runS = runM => 3.2 * Math.sqrt(runM);
/** Where a sheet's front is, metres up the beach, `t` seconds after it got there. Before that it comes in at the same speed. */
export function frontAt(t, runM) {
  const s = runS(runM);
  if (t < 0) return 4 * runM / s * t;
  const u = Math.min(1, t / s);
  return 4 * runM * u * (1 - u);
}

const noise = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

/**
 * The sheets on a coast with swell and no surf spot, up to SHORE_WAVES of
 * them: { t, runM, seed }, `t` seconds since each reached the shore.
 */
export function swellSheets(heightM, periodS, time) {
  const run = Math.min(SWELL_RUN_M, 2.6 * heightM);
  const every = Math.max(4.5, Math.min(11, periodS * 1.15));
  const out = [];
  if (!(run > 0.3)) return out;
  const last = Math.floor(time / every) + 1;
  for (let i = last; i > last - SHORE_WAVES; i--) {
    out.push({ t: time - (i + 0.35 * (noise(i) - 0.5)) * every, runM: run * (0.55 + 0.45 * noise(i + 0.5)), seed: i % 97 });
  }
  return out;
}

/** The sheets of a surf spot's waves: `t` seconds since each one threw its lip. */
export function surfSheets(place, waves) {
  const there = (place.runM + place.layS * place.speed) / place.speed;
  return waves.map(w => ({ t: w.t, runM: runUp(w.full), seed: w.i % 97 }))
    .filter(w => w.t > there - 9 && w.t < there + runS(w.runM) + DRY_S + 4)
    .slice(-SHORE_WAVES);
}

/**
 * The beach alone, for land that has its own shader too (chaseLand.js). Needs
 * AIR_GLSL and u_ppm. `swash(c, m, up, sea, soil, view)`: the colour there, m
 * metres from the eye, `up` metres up the beach (below 0 out at sea).
 */
export const SWASH_GLSL = `
${FOAM_GLSL}
uniform float u_swashOn;    // 0 none
uniform vec4 u_swash[${SHORE_WAVES}];     // seconds, how far up, its own number, how long it takes
uniform vec4 u_shoreEye;    // the eye on the map, metres, and the clock
uniform vec4 u_breakAt;     // the peak from the eye in metres, and the way the waves run
uniform vec4 u_breakRun;    // how fast in, how fast along, slow, wide
uniform vec2 u_breakSide;
uniform vec3 u_sand;        // dry sand here
uniform float u_breakOn;    // 1 at a surf spot
vec3 foamLight(vec4 fo) {
  float sun = clamp(dot(normalize(vec3(-1.2 * fo.zw, 1.0)), SUN) * 0.95 + 0.12, 0.0, 1.0);
  return mix(vec3(0.44, 0.60, 0.65), vec3(0.98, 0.99, 1.0), clamp(0.10 + 0.40 * fo.r + 0.62 * sun, 0.0, 1.0));
}
// How much of a spot foam hides: a sheet when there is much, a net when little.
float foamCover(vec4 fo, float much) {
  float net = mix(fo.g, max(fo.g, fo.r), smoothstep(0.45, 0.9, much));
  return smoothstep(0.98 - much, 1.40 - much, net) * smoothstep(0.0, 0.08, much);
}
// The photo has a sea of another hour on the beach: green water and white foam
// become sand, as much as "low" says.
vec3 drySand(vec3 c, vec2 m, float low) {
  vec2 w = m + u_shoreEye.xy;
  vec3 sand = u_sand * (0.90 + 0.10 * texture2D(u_foamTile, w / 37.0).r + 0.06 * texture2D(u_foamTile, w / 7.3).r);
  return mix(c, sand, low * (1.0 - smoothstep(0.08, 0.20, c.r - c.b)));
}
vec3 swash(vec3 c, vec2 m, float up, float sea, float soil, vec3 view) {
  vec2 w = m + u_shoreEye.xy;
  vec2 way = u_breakAt.zw;
  vec2 rel = m - u_breakAt.xy;
  float late;
  float big = 1.0;
  float s = dot(rel, vec2(-way.y, way.x));
  if (u_breakOn > 0.5) {
    // The wave gets here when its crest does.
    late = (dot(rel, way) - up + s * s / (${f(2 * SURF_BEND_M)} * u_breakRun.w)) / u_breakRun.x;
    big = mix(1.0, 0.45, smoothstep(u_breakSide.x, u_breakSide.y, abs(s) / u_breakRun.w));
  } else late = 2.4 * sin(s * 0.031 + 1.7 * sin(s * 0.011));
  // A beach is never even: each sheet runs up in tongues.
  float ways = w.x * 0.8 + w.y * 0.6;
  float cross_ = w.y * 0.8 - w.x * 0.6;
  float facing = clamp(-view.z, 0.0, 1.0);
  float mirror = 0.03 + 0.80 * pow(1.0 - facing, 4.0);
  vec3 sky = mix(HAZE, ZENITH, 0.45 * facing);
  float wetSand = 0.0;
  float white = 0.0;
  vec3 whiteC = vec3(1.0);
  float sheet = 0.0;
  float deep = 0.0;
  for (int i = 0; i < ${SHORE_WAVES}; i++) {
    vec4 e = u_swash[i];
    if (e.y <= 0.0) continue;
    float t = e.x - late;
    if (t < -7.0 || t > e.w + ${f(DRY_S)}) continue;
    float a = e.z * 2.4;
    // Long ones by the size of the sheet, the small ones all alike.
    float run = e.y * big * sea;
    float tongues = 0.80 + 0.17 * sin(s * 0.13 + a + 1.4 * sin(s * 0.047 + a)) + (0.10 * sin(ways * 0.41 - a * 1.7 + 1.1 * sin(cross_ * 0.23))
      + 0.05 * sin(ways * 1.25 + a + 1.2 * sin(cross_ * 0.8 + a)) + 0.022 * sin(cross_ * 3.3 + ways * 1.9 + a)) * min(1.0, 6.0 / max(run, 0.1));
    run *= tongues;
    if (run < 0.15) continue;
    float u = clamp(t / e.w, 0.0, 1.0);
    float front = t < 0.0 ? 4.0 * run / e.w * t : 4.0 * run * u * (1.0 - u);
    float back_ = front - up;           // metres behind its front
    float top = u < 0.5 ? front : run;  // the highest it has been
    float since = max(t - 0.5 * e.w, 0.0);
    wetSand = max(wetSand, smoothstep(-0.25, 0.35, top - up) * exp(-since / ${f(DRY_S * 0.5)}));
    float on = smoothstep(0.0, 0.12 + 0.02 * run, back_) * (1.0 - smoothstep(0.92, 1.0, u) * step(0.0, up));
    // The foam runs with the water: up with the front, back with the drain,
    // less the further out, so it is drawn into strings.
    float k = 1.0 / (6.0 + 1.6 * run);
    vec2 p = w - way * front * clamp(1.0 - back_ * k, 0.0, 1.0) + vec2(e.z * 1.7, e.z * 0.9);
    vec4 fo = foamAt(p * 0.8);
    float patchy = texture2D(u_foamTile, p / 23.0).r;
    float come = smoothstep(-6.0, -1.5, t);
    float fresh = t < 0.0 ? 1.0 : exp(-t / (0.40 * e.w));
    float drained = smoothstep(0.55, 1.25, t / e.w);
    float behind = max(back_, 0.0);
    float much = 1.05 * exp(-behind / (0.30 + 0.045 * run)) * (1.0 - 0.55 * smoothstep(0.55, 1.0, u))
      + 0.95 * fresh * exp(-behind / (2.0 + 0.5 * run))
      + 0.46 * (0.55 + 0.9 * patchy) * (1.0 - smoothstep(0.5 * run + 2.0, 2.0 * run + 9.0, behind)) * (1.0 - drained);
    much = min(much, 1.25) * on * come * smoothstep(0.1, 0.8, run);
    // The line it leaves at the top, thin and broken.
    float line = up - run;
    float left = exp(-line * line / 0.035) * step(0.5, u) * exp(-since / 5.0) * smoothstep(0.25, 0.6, patchy) * 0.9;
    // A new sheet washes away what lay there.
    white *= 1.0 - 0.85 * on * come;
    float cover = max(foamCover(fo, much), left * smoothstep(0.15, 0.55, fo.g + 0.3 * fo.r));
    whiteC = mix(whiteC, foamLight(fo), cover);
    white = max(white, cover);
    sheet = max(sheet * (1.0 - on), on);
    deep = max(deep, on * (1.0 - exp(-behind / (3.0 + 0.4 * run))));
  }
  float dry = step(0.0, up) * soil;
  // Wet sand is darker and shines, and shines most where water stands on it.
  float wet = wetSand * smoothstep(-0.5, 0.5, up) * soil;
  c *= mix(vec3(1.0), vec3(0.60, 0.61, 0.64), wet);
  c = mix(c, sky, wet * mirror * 0.55);
  // The same sheet goes on over the shallows, so no edge shows where they start.
  float over = sheet * smoothstep(-14.0, 0.0, up) * soil;
  c = mix(c, mix(c * vec3(0.80, 0.94, 0.95) + vec3(0.0, 0.015, 0.018), vec3(0.24, 0.42, 0.41), 0.55 * deep), over);
  c = mix(c, sky, over * mirror * 0.8);
  // The foam throws a little shade on the sand under it.
  white *= mix(1.0, soil, dry > 0.0 || up > 0.0 ? 1.0 : 0.0);
  return mix(c, whiteC, white * 0.96);
}
`;

/** For the water's own shaders, after shoreDistance (chaseWater.js). */
export const SHORE_GLSL = `
${SWASH_GLSL}
uniform vec4 u_left[${SHORE_WAVES}]; // seconds since it threw, how strong, metres to the side, its own number
uniform vec2 u_leftRun;  // seconds till it begins to lie down, and has
// The white water where a wave has been.
vec3 leftFoam(vec3 c, vec2 m) {
  vec2 way = u_breakAt.zw;
  vec2 rel = m - u_breakAt.xy;
  float along = dot(rel, way);
  float across = dot(rel, vec2(-way.y, way.x));
  float slow = u_breakRun.z;
  float round_ = ${f(SURF_ROUND_M)} * u_breakRun.w;
  float lives = 4.6 * sqrt(slow);
  float much = 0.0;
  float age = 0.0;
  float own = 0.0;
  vec2 p = vec2(0.0);
  for (int i = 0; i < ${SHORE_WAVES}; i++) {
    vec4 e = u_left[i];
    if (e.y <= 0.0) continue;
    float s = abs(across - e.z);
    float bend = s * s / (${f(2 * SURF_BEND_M)} * u_breakRun.w);
    float a = e.x - (along + bend) / u_breakRun.x;
    if (a < 0.0 || a > ${f(LEFT_S)} * sqrt(slow)) continue;
    float then = e.x - a;
    float T = (then - (sqrt(s * s + round_ * round_) - round_) / u_breakRun.y) / slow;
    float v = e.y * smoothstep(1.2, 3.0, T) * (1.0 - smoothstep(u_breakSide.x, u_breakSide.y, s / u_breakRun.w))
      * exp(-a / lives) * smoothstep(0.0, 0.5, a) * (1.0 - 0.7 * smoothstep(u_leftRun.x, u_leftRun.y, then));
    if (v > much) { much = v; age = a; own = e.w; p = vec2(across - e.z, along + bend); }
  }
  if (much < 0.015) return c;
  p /= sqrt(slow);
  // It boils at first, and then the eddies it left draw it apart.
  float old = age / lives;
  float boil = exp(-1.5 * old);
  float far = 0.25 + 0.9 * min(old, 1.5);
  p += far * vec2(sin(p.y * 0.83 + own + 0.35 * age + 1.2 * sin(p.x * 0.31)), sin(p.x * 0.71 - own - 0.30 * age + 1.2 * sin(p.y * 0.37)))
    + 0.22 * vec2(sin(p.y * 2.9 - 0.8 * age), sin(p.x * 2.6 + 0.7 * age));
  float patchy = texture2D(u_foamTile, p / 31.0 + 0.13 * own).r;
  vec4 a1 = foamAt(p * 0.75 + vec2(0.0, 0.12 * age));
  vec4 a2 = foamAt(p * 0.55 + vec2(3.1, 7.3) - vec2(0.09 * age, 0.0));
  // Two nets that slide over each other well up and close again.
  float turn = 0.5 + 0.5 * sin(1.1 * u_shoreEye.z + 6.0 * patchy + p.x * 0.4);
  vec4 fo = mix(a1, a2, mix(0.3, turn, boil));
  // Thick only right behind the wave; then holes open in it.
  much = clamp(much * (0.30 + 1.15 * patchy) * mix(0.72, 1.0, exp(-3.0 * old)), 0.0, 1.0);
  // The water under it is full of air: pale and green.
  c = mix(c, vec3(0.27, 0.60, 0.60), 0.62 * smoothstep(0.03, 0.8, much));
  return mix(c, foamLight(fo), foamCover(fo, much) * 0.95);
}
`;

/** How long after a wave has died something of it is still there, seconds. */
export const leftS = slow => LEFT_S * Math.sqrt(slow) + DRY_S;

/** Sets the uniforms of SWASH_GLSL and SHORE_GLSL in the ground renderer's context. */
export function createShore(gl) {
  const sheets = new Float32Array(SHORE_WAVES * 4);
  const left = new Float32Array(SHORE_WAVES * 4);
  let spare = null;
  let frame = null;

  /** Once a frame. `sea` as in chaseGround.js, or null. */
  function step(sea, camera, ppm) {
    frame = null;
    if (!sea || !(sea.amount > 0)) return;
    const place = sea.surf && sea.surf.place;
    const waves = place ? sea.surf.past || [] : [];
    const built = sea.swell && sea.swell.built;
    const list = place ? surfSheets(place, waves) : built ? swellSheets(built.heightM, 2 * Math.PI / sea.swell.waves[0].w, sea.time) : [];
    if (!list.length && !waves.length) return;
    list.sort((a, b) => b.t - a.t);
    sheets.fill(0);
    list.forEach((e, i) => sheets.set([e.t, e.runM * sea.amount, e.seed, runS(e.runM)], i * 4));
    left.fill(0);
    waves.filter(w => w.t > 0).slice(-SHORE_WAVES)
      .forEach((w, i) => left.set([w.t, Math.min(1, w.full / 1.6) * 1.15 * sea.amount, w.off, w.i * 1.37 % 6.2832], i * 4));
    const ex = camera.eyeX / ppm;
    const ey = camera.eyeY / ppm;
    const way = place ? [place.dx, place.dy] : (w => [w.kx / w.k, w.ky / w.k])(sea.swell.waves[0]);
    frame = {
      surf: !!place, sand: place?.sand || SAND, way, ex, ey, time: sea.time % 1000,
      at: place ? [place.x / ppm - ex, place.y / ppm - ey] : [-ex, -ey],
      run: place ? [place.speed, place.peel, place.slow, place.wide] : [1, 1, 1, 1],
      side: place ? place.side : [1e6, 2e6],
      lies: place ? [place.runM / place.speed, place.runM / place.speed + place.layS] : [0, 1]
    };
  }

  return {
    step,
    /** True with anything to draw. */
    get on() { return !!frame; },
    bind(program, unit) {
      const loc = name => uniformLoc(gl, program, name);
      gl.uniform1f(loc('u_swashOn'), frame ? 1 : 0);
      gl.uniform1f(loc('u_breakOn'), frame && frame.surf ? 1 : 0);
      if (!spare) {
        spare = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, spare);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      }
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, frame ? foamTexture(gl) : spare);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(loc('u_foamTile'), unit);
      if (!frame) return;
      gl.uniform3fv(loc('u_sand'), frame.sand);
      gl.uniform4fv(loc('u_swash'), sheets);
      gl.uniform4fv(loc('u_left'), left);
      gl.uniform4f(loc('u_shoreEye'), frame.ex, frame.ey, frame.time, 0);
      gl.uniform4f(loc('u_breakAt'), frame.at[0], frame.at[1], frame.way[0], frame.way[1]);
      gl.uniform4f(loc('u_breakRun'), ...frame.run);
      gl.uniform2f(loc('u_breakSide'), frame.side[0], frame.side[1]);
      gl.uniform2f(loc('u_leftRun'), frame.lies[0], frame.lies[1]);
    }
  };
}
