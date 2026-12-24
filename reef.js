////////////////////////////////////////////////////////////
// reef.js — the seafloor under a surf spot, seen through the water.
//
// The reef is why the wave breaks where it does, so its edge follows the
// wave: deep until a few seconds before the lip throws at a place, shallow
// from there on in (reefDepthAt). waterFace in chaseWater.js bends the sight
// line at the surface, whichever way the water leans, and asks reefSee what
// lies at the end of it. So the reef swims and stretches as a wave rolls
// over it, and shows through the foot of the face.
//
// The bottom is one small tile made at start-up: sand and coral with their
// own light and shade in the colours, and in alpha the net of bright lines
// that waves throw on a shallow bottom. Two copies of the net drift over
// each other, which is what makes it dance.
////////////////////////////////////////////////////////////

import { uniformLoc } from './glLocations.js';
import { SUN_DIR } from './chaseAir.js';

export const REEF = { deepM: 11, shallowM: 2.3, speed: 7, peel: 5.5 };
const EDGE_S = [-6.5, 0.4];
const TILE_N = 256;

const smooth = (lo, hi, v) => {
  const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
const f = v => v.toFixed(4);

/** How many times deeper and wider the reef is under waves this high: they break in deeper water. */
export const reefSize = waveM => Math.max(1, waveM / 3.2);

/** Metres of water over the bottom, `along` in from the peak and `side` off it. */
export function reefDepthAt(along, side, size = 1) {
  const s = side / size;
  const T = along / size / REEF.speed - (Math.sqrt(s * s + 9) - 3) / REEF.peel;
  return size * (REEF.deepM + (REEF.shallowM - REEF.deepM) * smooth(EDGE_S[0], EDGE_S[1], T) + 0.6 * smooth(4, 16, T));
}

/** `reefSee(at, ray)`: rgb the light off the bottom, a the share of the water's own colour. */
export const REEF_GLSL = `
uniform float u_reefOn;
uniform vec4 u_reefPlace; // the peak from the eye, metres, and the way waves travel
uniform sampler2D u_reefTile;
uniform float u_reefTime;
uniform float u_reefSize;
float reefDepth(vec2 m) {
  vec2 r = (m - u_reefPlace.xy) / u_reefSize;
  float a = dot(r, u_reefPlace.zw);
  float s = r.y * u_reefPlace.z - r.x * u_reefPlace.w;
  float T = a / ${f(REEF.speed)} - (sqrt(s * s + 9.0) - 3.0) / ${f(REEF.peel)};
  return u_reefSize * (mix(${f(REEF.deepM)}, ${f(REEF.shallowM)}, smoothstep(${f(EDGE_S[0])}, ${f(EDGE_S[1])}, T)) + 0.6 * smoothstep(4.0, 16.0, T));
}
vec4 reefSee(vec3 at, vec3 ray) {
  if (u_reefOn <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
  float d0 = reefDepth(at.xy);
  // A sight line into a wall runs level through the wave and finds no bottom.
  if (d0 > 10.4 || ray.z > -0.04) return vec4(0.0, 0.0, 0.0, 1.0);
  float fall = max(-ray.z, 0.1);
  vec2 p = at.xy + ray.xy * min((at.z + d0) / fall, 18.0);
  float d = reefDepth(p);
  vec2 r = p - u_reefPlace.xy;
  vec4 big = texture2D(u_reefTile, vec2(r.y, -r.x) / 47.0 + 0.31);
  d += (0.42 - big.g) * 1.5;
  float go = min((max(at.z, -0.8) + max(d, 0.9)) / fall, 18.0);
  r = at.xy + ray.xy * go - u_reefPlace.xy;
  // Two sizes of the tile, turned, in patches: no pattern to spot from above.
  vec3 near = mix(texture2D(u_reefTile, r / 11.0).rgb,
                  texture2D(u_reefTile, vec2(r.x * 0.77 + r.y * 0.64, r.y * 0.77 - r.x * 0.64) / 17.3).rgb,
                  smoothstep(0.35, 0.65, texture2D(u_reefTile, r / 131.0 + 0.17).g));
  vec3 floor_ = mix(near, vec3(0.50, 0.46, 0.34), 0.28) * (0.60 + 0.85 * big.g);
  float t = u_reefTime;
  float net = min(texture2D(u_reefTile, r / 6.1 + vec2(0.031, 0.017) * t).a,
                  texture2D(u_reefTile, vec2(-r.y, r.x) / 7.7 + vec2(-0.023, 0.029) * t).a);
  floor_ *= 0.85 + 1.7 * net * net * exp(-d * 0.12);
  // Down with the sun and back up to the eye. Red goes first.
  float way = go + d * 1.2;
  float show = (1.0 - smoothstep(6.5, 10.0, d)) * (1.0 - smoothstep(8.6, 10.4, d0)) * smoothstep(0.04, 0.5, -ray.z) * u_reefOn;
  return vec4(1.2 * floor_ * exp(-vec3(0.24, 0.074, 0.056) * way) * show, 1.0 - show * exp(-0.15 * way));
}
`;

/** Noise and cells that repeat without a seam, for tiles made at start-up. */
export function tileKit(seed0) {
  let seed = seed0;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const lattice = c => Float32Array.from({ length: c * c }, rnd);
  const noise = (g, c, x, y) => {
    const px = x * c;
    const py = y * c;
    const i = Math.floor(px);
    const j = Math.floor(py);
    const u = smooth(0, 1, px - i);
    const v = smooth(0, 1, py - j);
    const i0 = i % c;
    const j0 = (j % c) * c;
    const i1 = (i + 1) % c;
    const j1 = ((j + 1) % c) * c;
    return (g[j0 + i0] * (1 - u) + g[j0 + i1] * u) * (1 - v) + (g[j1 + i0] * (1 - u) + g[j1 + i1] * u) * v;
  };
  const cells = c => ({ c, x: lattice(c), y: lattice(c), id: lattice(c) });
  const hit = { a: 0, b: 0, id: 0 };
  const nearest = (g, x, y) => {
    const { c } = g;
    const px = x * c;
    const py = y * c;
    const i = Math.floor(px);
    const j = Math.floor(py);
    hit.a = hit.b = 9;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const k = ((j + dj + c) % c) * c + (i + di + c) % c;
        const d = Math.hypot(i + di + g.x[k] - px, j + dj + g.y[k] - py);
        if (d < hit.a) { hit.b = hit.a; hit.a = d; hit.id = g.id[k]; } else if (d < hit.b) hit.b = d;
      }
    }
    return hit;
  };
  return { lattice, noise, cells, nearest };
}

/** The bottom as one repeating tile: colour, and the bright net in alpha. */
export function reefTile(n = TILE_N) {
  const { lattice, noise, cells, nearest } = tileKit(23);
  const octaves = [4, 8, 16, 32].map(c => [lattice(c), c]);
  const fine = lattice(64);
  const heads = cells(20);
  const knobs = cells(46);
  const net = cells(7);
  const high = new Float32Array(n * n);
  const reef = new Float32Array(n * n);
  const kind = new Float32Array(n * n);
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const o = y * n + x;
      const u = x / n;
      const v = y / n;
      let b = 0;
      octaves.forEach(([g, c], i) => { b += noise(g, c, u, v) * [0.5, 0.27, 0.15, 0.08][i]; });
      const m = smooth(0.43, 0.56, b);
      const h = nearest(heads, u, v);
      const round = Math.sqrt(Math.max(0, 1 - h.a * h.a * 1.5));
      kind[o] = h.id;
      const knob = 1 - nearest(knobs, u, v).a;
      const sand = 0.05 * Math.sin(2 * Math.PI * (22 * u + 9 * v + 1.6 * noise(octaves[1][0], 8, u, v)));
      high[o] = m * (0.35 + 0.8 * round + 0.28 * knob) + (1 - m) * sand + 0.1 * noise(fine, 64, u, v);
      reef[o] = m;
      const e = nearest(net, u + 0.03 * noise(octaves[2][0], 16, u, v), v + 0.03 * noise(octaves[2][0], 16, v, u));
      out[o * 4 + 3] = Math.round(255 * Math.exp(-5.5 * (e.b - e.a)));
    }
  }
  const KINDS = [[0.36, 0.29, 0.17], [0.27, 0.31, 0.15], [0.42, 0.30, 0.28], [0.30, 0.25, 0.19]];
  const SAND = [0.80, 0.73, 0.56];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const o = y * n + x;
      const gx = high[y * n + (x + 1) % n] - high[y * n + (x + n - 1) % n];
      const gy = high[((y + 1) % n) * n + x] - high[((y + n - 1) % n) * n + x];
      const m = reef[o];
      const light = Math.max(0.35, Math.min(1.5, 0.95 - (gx * SUN_DIR[0] + gy * SUN_DIR[1]) * 3.2)) * (1 - 0.35 * m * (1 - smooth(0.4, 1, high[o])));
      const k = KINDS[Math.floor(kind[o] * 3.999)];
      for (let i = 0; i < 3; i++) out[o * 4 + i] = Math.max(0, Math.min(255, Math.round(255 * light * (SAND[i] * (1 - m) + k[i] * m))));
    }
  }
  return out;
}

/** The reef's texture and uniforms in the ground renderer's context. */
export function createReef(gl) {
  let tile = null;
  return {
    /** Set REEF_GLSL's uniforms on `program` (in use). `surf` as in surf.js, or null for no reef. */
    bind(program, unit, surf, camera, amount) {
      const loc = name => uniformLoc(gl, program, name);
      gl.uniform1f(loc('u_reefOn'), surf && surf.place.spot.reef ? amount : 0);
      gl.uniform1i(loc('u_reefTile'), unit);
      if (!surf || !surf.place.spot.reef) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      if (!tile) {
        tile = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tile);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        // Alpha is a pattern of its own, not a cover for the colours.
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, TILE_N, TILE_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, reefTile());
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      } else gl.bindTexture(gl.TEXTURE_2D, tile);
      gl.activeTexture(gl.TEXTURE0);
      const p = surf.place;
      gl.uniform4f(loc('u_reefPlace'), (p.x - camera.eyeX) / p.ppm, (p.y - camera.eyeY) / p.ppm, p.dx, p.dy);
      gl.uniform1f(loc('u_reefTime'), surf.time % 1000);
      gl.uniform1f(loc('u_reefSize'), reefSize(p.heightM));
    }
  };
}
