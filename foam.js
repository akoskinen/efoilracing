////////////////////////////////////////////////////////////
// foam.js — white water, close up.
//
// One small tile made at start-up. Thick foam is billows on billows, like a
// cauliflower, and that is the height in red and its slopes in blue and
// alpha, so the sun can shade it. Thin foam is a net: bubbles gather in
// strings round patches of clear water, finer strings inside coarse ones.
// That is green, and it opens up as the foam wears off.
////////////////////////////////////////////////////////////

import { tileKit } from './reef.js';

export const FOAM_N = 256;

export function foamTile(n = FOAM_N) {
  const { lattice, noise, cells, nearest } = tileKit(41);
  const billows = [[cells(5), 0.44], [cells(11), 0.27], [cells(23), 0.18], [cells(47), 0.11]];
  const nets = [[cells(6), 0.55, 3.4], [cells(14), 0.30, 2.8], [cells(31), 0.15, 2.4]];
  const warp = [[lattice(6), 6, 0.05], [lattice(17), 17, 0.02]];
  const high = new Float32Array(n * n);
  const out = new Uint8Array(n * n * 4);
  const wrap = v => v - Math.floor(v);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const o = y * n + x;
      let u = x / n;
      let v = y / n;
      // Nothing in foam runs straight.
      for (const [g, c, by] of warp) {
        const du = noise(g, c, x / n, y / n) - 0.5;
        const dv = noise(g, c, wrap(y / n + 0.37), wrap(x / n + 0.71)) - 0.5;
        u += du * by * 2;
        v += dv * by * 2;
      }
      u = wrap(u);
      v = wrap(v);
      let h = 0;
      for (const [g, w] of billows) { const d = nearest(g, u, v).a; h += w * Math.sqrt(Math.max(0, 1 - d * d * 1.25)); }
      let net = 0;
      for (const [g, w, k] of nets) { const e = nearest(g, u, v); net += w * Math.exp(-k * (e.b - e.a)); }
      high[o] = h;
      out[o * 4] = Math.round(255 * Math.max(0, Math.min(1, (h - 0.60) / 0.36)));
      out[o * 4 + 1] = Math.round(255 * Math.max(0, Math.min(1, (net - 0.12) / 0.75)));
    }
  }
  const byte = v => Math.max(0, Math.min(255, Math.round(127.5 + v * 127.5)));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const o = y * n + x;
      out[o * 4 + 2] = byte((high[y * n + (x + 1) % n] - high[y * n + (x + n - 1) % n]) * 9);
      out[o * 4 + 3] = byte((high[((y + 1) % n) * n + x] - high[((y + n - 1) % n) * n + x]) * 9);
    }
  }
  return out;
}

const made = new WeakMap();
/** The tile as a texture, one for each context. */
export function foamTexture(gl) {
  if (made.has(gl)) return made.get(gl);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, FOAM_N, FOAM_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, foamTile());
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  made.set(gl, tex);
  return tex;
}

/** `foamAt(metres)`: how high the billow, how near a string of the net, and the slopes. */
export const FOAM_GLSL = `
uniform sampler2D u_foamTile;
vec4 foamAt(vec2 m) {
  vec4 a = texture2D(u_foamTile, m / 4.7);
  vec4 b = texture2D(u_foamTile, vec2(m.x * 0.8 + m.y * 0.6, m.y * 0.8 - m.x * 0.6) / 1.63 + 0.37);
  vec2 g = b.ba - 0.5;
  return vec4(a.rg * 0.62 + b.rg * 0.38, (a.ba - 0.5) + 0.8 * vec2(0.8 * g.x - 0.6 * g.y, 0.6 * g.x + 0.8 * g.y));
}
`;
