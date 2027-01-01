////////////////////////////////////////////////////////////
// lumps.js — soft lumps looked up in a small picture, for shaders.
//
// Close to a trail the bands of air cover the screen several times over, and
// working the noise out for every pixel slowed the picture down right there
// (Antti, 1 January 2027). A program with LUMP_GLSL needs the picture from
// lumpData() in `uLumps`: one byte a pixel, repeating, with linear filtering.
////////////////////////////////////////////////////////////

export const LUMP_N = 256;
export const LUMP_GLSL = `
uniform sampler2D uLumps;
float lump(vec2 p) {
  vec2 i = floor(p);
  vec2 w = fract(p);
  w = w * w * (3.0 - 2.0 * w);
  return texture2D(uLumps, (mod(i, ${LUMP_N}.0) + w + 0.5) / ${LUMP_N}.0).r;
}
`;

export function lumpData() {
  const data = new Uint8Array(LUMP_N * LUMP_N);
  let seed = 20270101;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  return data;
}

/** The picture as a texture of a plain WebGL context. It is left bound on `unit`. */
export function lumpTexture(gl, unit) {
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, LUMP_N, LUMP_N, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, lumpData());
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  return tex;
}
