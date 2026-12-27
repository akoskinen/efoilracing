////////////////////////////////////////////////////////////
// chaseWater.js — real water for the ground shader.
//
// The satellite photo is a picture of water on one day: boats printed on
// it, ice, the seabed. Where the water mask (waterMask.js) says water, this
// draws a surface instead: the place's own water colour, ripples from a
// light breeze, the sky mirrored in them and the sun glittering. The photo
// comes back over the last metres to the shore, so beaches keep their
// shallows and piers and moored boats keep their edges.
//
// The ripples are one small tile of slopes made at start-up and laid three
// times at different sizes. Its mipmaps blur the slopes with distance; the
// blue channel keeps the mean square, so the roughness that was blurred
// away still widens the glitter and softens the mirror (no shimmer, and far
// water does not turn to glass). It costs a few texture reads a pixel, in
// the pass that draws the ground anyway.
////////////////////////////////////////////////////////////

import { uniformLoc } from './glLocations.js';
import { REEF_GLSL } from './reef.js';
import { SHORE_GLSL } from './shoreBreak.js';

const RIPPLE_N = 256;
// Slopes are stored within this many times their own typical size.
const RIPPLE_RANGE = 4;
// Tile size in metres, turn, how steep, and how fast it drifts (m/s).
const LAYERS = [
  { sizeM: 3.1, turn: 0.9, slope: 0.085, driftMs: 0.4 },
  { sizeM: 13.7, turn: -0.35, slope: 0.06, driftMs: 1.0 },
  { sizeM: 61, turn: 0.4, slope: 0.035, driftMs: 2.2 }
];
// The wind's patches: how far till they repeat, and how fast they drift (m/s).
const GUST_M = 390;
const GUST_MS = 1.8;
// Water nobody has picked a colour for: a clear green blue.
export const DEFAULT_TINT = [0.055, 0.19, 0.225];
const DEFAULT_SHOAL_M = 24;

const f = v => v.toFixed(4);

/** How far out from the shore a place is, metres; below 0 on land. `delta` is world px from the eye. */
export const SHORE_MAP_GLSL = `
uniform sampler2D u_shoreNear;
uniform sampler2D u_shoreFar;
// xy: the window's corner, world px from the eye. z: its size, world px.
uniform vec3 u_shoreNearRect;
uniform vec3 u_shoreFarRect;
// Metres a byte step stands for, near and far.
uniform vec2 u_shoreStep;
float shoreDistance(vec2 delta) {
  vec2 a = (delta - u_shoreFarRect.xy) / u_shoreFarRect.z;
  float far = (texture2D(u_shoreFar, a).r * 255.0 - 128.0) * u_shoreStep.y;
  vec2 b = (delta - u_shoreNearRect.xy) / u_shoreNearRect.z;
  vec2 edge = min(b, 1.0 - b);
  float inside = smoothstep(0.0, 0.03, min(edge.x, edge.y));
  float near = (texture2D(u_shoreNear, b).r * 255.0 - 128.0) * u_shoreStep.x;
  // Past the near map's reach the coarse one only says how far out it is.
  float reach = 120.0 * u_shoreStep.x;
  near = near > reach ? max(near, far) : near;
  return mix(far, near, inside);
}
`;

/**
 * Needs AIR_GLSL, WAVE_GLSL and SWELL_GLSL before it. `waterShade(photo, delta, z)`
 * gives the lit water and how much of it to use in alpha. waterFace is the same
 * for water that leans, on a breaking wave (surf.js): one look for both, so
 * the wave has no edge in the sea.
 */
export const WATER_GLSL = `
${REEF_GLSL}
${SHORE_MAP_GLSL}
uniform float u_waterOn;
uniform sampler2D u_ripple;
uniform vec3 u_waterTint;
// How far out from the shore the photo still shows through, metres.
uniform float u_shoalM;
uniform vec2 u_rippleAt[3];
uniform vec2 u_gustAt;
${SHORE_GLSL}
// Slopes of one layer and the variance its mipmaps have blurred away.
vec3 rippleLayer(vec2 m, vec2 at, float size, vec2 turn, float slope) {
  vec2 p = vec2(m.x * turn.x + m.y * turn.y, -m.x * turn.y + m.y * turn.x) / size + at;
  vec3 t = texture2D(u_ripple, p).rgb;
  vec2 s = (t.rg * 2.0 - 1.0) * ${f(RIPPLE_RANGE)};
  float lost = max(t.b * ${f(RIPPLE_RANGE * RIPPLE_RANGE)} - dot(s, s) * 0.5, 0.0);
  return vec3(vec2(s.x * turn.x - s.y * turn.y, s.x * turn.y + s.y * turn.x) * slope, lost * slope * slope);
}
uniform float u_focal;
// How much of the swell gets to this piece of shore: what there is of it a way out.
float shoreSea(vec2 delta) {
  return smoothstep(0.08, 0.6, swellShare(delta - u_breakAt.zw * 55.0 * u_ppm));
}
// The sheets of water on a beach that is only a photo.
vec3 beachPhoto(vec3 photo, vec2 delta, float z) {
  // The short bank some shores have (liftGroundQuads) is wet at its foot only.
  float foot = 1.0 - smoothstep(1.5, 3.5, z / u_ppm);
  if (u_swashOn < 0.5 || foot <= 0.0 || u_waterOn <= 0.0) return photo;
  float shore = shoreDistance(delta);
  if (shore > 2.5 || shore < -65.0) return photo;
  float sand = smoothstep(0.0, 0.07, photo.r - photo.b) * smoothstep(0.22, 0.36, photo.r);
  if (u_breakOn > 0.5) {
    photo = drySand(photo, delta / u_ppm, smoothstep(-65.0, -40.0, shore));
    sand = 1.0;
  }
  return mix(photo, swash(photo, delta / u_ppm, -shore, shoreSea(delta), sand, normalize(vec3(delta, z - u_eyeUp))), u_waterOn * foot);
}
// rel: world px from the eye. z: land height. m: metres along the water, where
// the ripples lie. n0: which way it faces before ripples and swell. thin: how
// much light comes through it. shade: how much of the sky is shut out.
// What thin water lets through. A breaking wave sets it to the sky behind it.
vec3 seenThrough = vec3(0.09, 0.56, 0.50);
vec4 waterFace(vec3 photo, vec3 rel, float z, vec2 along, vec3 n0, float thin, float shade) {
  if (u_waterOn <= 0.0) return vec4(0.0);
  vec2 delta = rel.xy;
  float steep = 1.0 - n0.z;
  float shore = shoreDistance(delta);
  // The shore bank's rougher coastline lifts some sea by a metre or two.
  // Well out from the shore this map knows better.
  float wet = (z > 0.01 ? smoothstep(4.0, 9.0, shore) : smoothstep(-0.5, 2.5, shore)) * u_waterOn;
  if (wet <= 0.0) return vec4(0.0);
  vec2 m = delta / u_ppm;
  // Wind comes in patches: smoother and darker here, ruffled there.
  float gust = 0.55 + 0.9 * texture2D(u_ripple, along / ${f(GUST_M)} + u_gustAt).b * ${f(RIPPLE_RANGE)};
  // The lee of the shore is calmer.
  gust *= mix(0.55, 1.0, smoothstep(0.0, 60.0, shore));
  // A steep face is drawn smooth.
  gust *= 1.0 - 0.6 * smoothstep(0.05, 0.6, steep);
  vec3 a = ${LAYERS.map((l, i) => `rippleLayer(along, u_rippleAt[${i}], ${f(l.sizeM)}, vec2(${f(Math.cos(l.turn))}, ${f(Math.sin(l.turn))}), ${f(l.slope)})`).join('\n    + ')};
  vec4 wave = waveAt(delta);
  vec2 g = a.xy * gust + wave.xy;
  float rough = 0.0035 + a.z * gust * gust;
  // The swell: the light on its faces, and the sea green in its crests.
  float high = 0.0;
  float share = swellShare(delta) * u_swellOn;
  if (share > 0.0) {
    float distM = length(m);
    float footM = distM * max(distM, u_eyeUp / u_ppm) / (u_focal * u_eyeUp / u_ppm);
    float lost;
    g += swellSlope(m, footM, lost) * share;
    rough += lost * share * share;
    high = swellHeight(m) * share * exp(-footM * 0.12);
  }
  // The level frame, tipped over to face n0.
  float q = 1.0 / max(1.0 + n0.z, 0.05);
  vec3 tx = vec3(1.0 - n0.x * n0.x * q, -n0.x * n0.y * q, -n0.x);
  vec3 ty = vec3(-n0.x * n0.y * q, 1.0 - n0.y * n0.y * q, -n0.y);
  vec3 lean = tx * g.x + ty * g.y;
  vec3 n = normalize(n0 - lean);
  vec3 view = normalize(rel);
  float facing = max(dot(-view, n), 0.02);
  float sigma = sqrt(rough);
  // Fresnel on a rough surface (Bruneton's fit), so far water keeps its colour.
  float mirror = 0.02 + 0.98 * pow(1.0 - facing, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));
  mirror = min(mirror, 0.55);
  vec3 r = reflect(view, n);
  // A face leaning away from the eye mirrors the horizon, not the zenith.
  float low = smoothstep(0.15, -0.35, r.z) * smoothstep(0.02, 0.3, steep);
  r.z = max(r.z, 0.0) + sigma * 0.9;
  vec3 sky = waveSky(normalize(r));
  // The water's own colour; the photo returns over the shallows.
  float deep = smoothstep(0.5, u_shoalM, shore);
  // At a surf spot the photo has waves of its own in the shallows, so there
  // the sand under the water is painted.
  if (u_breakOn > 0.5) photo = mix(mix(vec3(0.44, 0.40, 0.33), vec3(0.27, 0.38, 0.34), smoothstep(0.0, 5.0, shore)), mix(u_waterTint * 2.0, vec3(0.10, 0.34, 0.34), 0.6), smoothstep(1.0, 13.0, shore));
  vec3 body = mix(photo, u_waterTint * (1.05 + 0.16 * gust), deep * 0.94);
  body *= 1.0 + clamp(high * 0.45, -0.25, 0.5);
  // A leaning face mirrors the sea in front of it as much as the sky.
  sky = mix(sky, body * 1.6 + vec3(0.02, 0.05, 0.055), low) * (1.0 - 0.5 * shade);
  if (u_reefOn > 0.0) {
    vec3 bent = normalize(n0 - lean * 0.8);
    vec3 ray = dot(view, bent) < -0.02 ? refract(view, bent, 0.752) : view;
    vec4 reef = reefSee(vec3(m, (rel.z + u_eyeUp) / u_ppm), ray);
    body = body * reef.a + reef.rgb * (1.0 - 0.45 * shade);
  }
  // Daylight comes in through the back of a wave.
  body += vec3(0.014, 0.105, 0.100) * smoothstep(0.15, 0.9, steep) * (1.0 - 0.3 * shade);
  body *= 1.0 - 0.35 * shade;
  // Light through the faces turned to the sun.
  body *= 1.0 + clamp((steep > 0.0005 ? dot(n, SUN) - SUN.z : dot(-g, SUN.xy)) * 1.6, -0.35, 0.6);
  // Light that comes through from behind is not dimmed by the wave's own shade.
  body = mix(body, seenThrough, thin);
  vec3 c = mix(body, sky, mirror);
  // The sun, spread by the ripples too small to see (Cox and Munk).
  vec3 h = normalize(SUN - view);
  float up = dot(h, n0);
  vec2 off = g + vec2(dot(h, tx), dot(h, ty)) / max(up, 0.05);
  float glitter = step(0.05, up) * (1.0 - shade) * exp(-dot(off, off) / (2.0 * rough)) / (6.2832 * rough);
  c += vec3(1.0, 0.95, 0.84) * min(glitter * mirror * 0.16 / facing, 1.0);
  c = mix(c, vec3(0.9, 0.94, 0.96), wave.z * 0.8);
  if (u_swashOn > 0.5) {
    if (u_breakOn > 0.5) c = leftFoam(c, m);
    if (shore < 45.0) c = swash(c, m, -shore, shoreSea(delta), 1.0, view);
  }
  return vec4(c, wet);
}
vec4 waterShade(vec3 photo, vec2 delta, float z) {
  return waterFace(photo, vec3(delta, -u_eyeUp), z, delta / u_ppm, vec3(0.0, 0.0, 1.0), 0.0, 0.0);
}
`;

/**
 * Where the eye is in the wind's pattern, as a share of its tile. It only ever
 * jumps by whole tiles, so the patches lie still on the sea while the camera
 * moves. (They once borrowed a ripple layer's offset, scaled down: every 61 m
 * that wrapped, and all of them jumped 50 m.)
 */
export function gustOffset(xM, yM, time) {
  const wrap = v => v - Math.floor(v);
  return [wrap((xM - time * GUST_MS) / GUST_M), wrap(yM / GUST_M)];
}

/** One tile of ripples: slopes in red and green, mean square slope in blue. */
export function rippleTile(n = RIPPLE_N) {
  // Whole waves across the tile, so it repeats without a seam. Most run
  // with the wind (+x), and the short ones are nearly as steep as the long.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const waves = [];
  for (let i = 0; i < 60; i++) {
    const k = 2 * Math.pow(26, i / 59);
    const a = (rnd() + rnd() - 1) * 2.1;
    const kx = Math.round(k * Math.cos(a));
    const ky = Math.round(k * Math.sin(a));
    const len = Math.hypot(kx, ky);
    if (!len) continue;
    waves.push({ kx, ky, x: kx / len, y: ky / len, s: Math.pow(len, -0.1), p: Math.floor(rnd() * n) });
  }
  const cos = Float32Array.from({ length: n }, (_, i) => Math.cos(i / n * 2 * Math.PI));
  const sx = new Float32Array(n * n);
  const sy = new Float32Array(n * n);
  for (const w of waves) {
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = cos[(((w.kx * x + w.ky * y + w.p) % n) + n) % n] * w.s;
        sx[y * n + x] += v * w.x;
        sy[y * n + x] += v * w.y;
      }
    }
  }
  let sum = 0;
  for (let i = 0; i < sx.length; i++) sum += sx[i] * sx[i] + sy[i] * sy[i];
  const unit = 1 / Math.sqrt(sum / (2 * n * n));
  const out = new Uint8Array(n * n * 4);
  const byte = v => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let i = 0; i < sx.length; i++) {
    const x = sx[i] * unit;
    const y = sy[i] * unit;
    out[i * 4] = byte(x / RIPPLE_RANGE * 0.5 + 0.5);
    out[i * 4 + 1] = byte(y / RIPPLE_RANGE * 0.5 + 0.5);
    out[i * 4 + 2] = byte((x * x + y * y) / 2 / (RIPPLE_RANGE * RIPPLE_RANGE));
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** The water's textures and uniforms in the ground renderer's context. */
export function createWater(gl) {
  const ripple = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, ripple);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, RIPPLE_N, RIPPLE_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, rippleTile());
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  gl.bindTexture(gl.TEXTURE_2D, null);

  let held = null;
  let near = null;
  let far = null;

  function maskTexture(m) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    // The bytes are distances, not a picture.
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    if (m.bytes) gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, m.win.n, m.win.n, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, m.bytes);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, m.img);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  return {
    /**
     * Set WATER_GLSL's uniforms on `program` (in use), textures from `unit`.
     * `water`: { scape, amount, toWorld } where toWorld turns 0..1 mercator
     * into world px. Null draws the photo.
     */
    bind(program, unit, water, camera, ppm, time) {
      const loc = name => uniformLoc(gl, program, name);
      const s = water && water.scape;
      const on = !!(s && s.near && s.far && water.amount > 0);
      gl.uniform1f(loc('u_waterOn'), on ? water.amount : 0);
      gl.uniform1f(loc('u_eyeUp'), camera.eyeZ);
      if (on && held !== s) {
        if (near) gl.deleteTexture(near);
        if (far) gl.deleteTexture(far);
        near = maskTexture(s.near);
        far = maskTexture(s.far);
        held = s;
      }
      // Samplers of different kinds must not share a unit, on or off.
      const set = (i, name, tex) => {
        gl.activeTexture(gl.TEXTURE0 + unit + i);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(loc(name), unit + i);
      };
      set(0, 'u_ripple', ripple);
      set(1, 'u_shoreNear', on ? near : ripple);
      set(2, 'u_shoreFar', on ? far : ripple);
      gl.activeTexture(gl.TEXTURE0);
      if (!on) return;
      const rect = (name, win) => {
        const a = water.toWorld(win.x, win.y);
        const b = water.toWorld(win.x + win.size, win.y);
        gl.uniform3f(loc(name), a.x - camera.eyeX, a.y - camera.eyeY, b.x - a.x);
      };
      rect('u_shoreNearRect', s.near.win);
      rect('u_shoreFarRect', s.far.win);
      gl.uniform2f(loc('u_shoreStep'), s.near.stepM, s.far.stepM);
      gl.uniform3fv(loc('u_waterTint'), s.tint || DEFAULT_TINT);
      gl.uniform1f(loc('u_shoalM'), s.shoalM || DEFAULT_SHOAL_M);
      const at = new Float32Array(6);
      const ex = camera.eyeX / ppm;
      const ey = camera.eyeY / ppm;
      const wrap = v => v - Math.floor(v);
      LAYERS.forEach((l, i) => {
        const c = Math.cos(l.turn);
        const d = Math.sin(l.turn);
        at[i * 2] = wrap((ex * c + ey * d - time * l.driftMs) / l.sizeM);
        at[i * 2 + 1] = wrap((-ex * d + ey * c) / l.sizeM);
      });
      gl.uniform2fv(loc('u_rippleAt'), at);
      gl.uniform2fv(loc('u_gustAt'), gustOffset(ex, ey, time));
    }
  };
}
