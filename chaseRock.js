////////////////////////////////////////////////////////////
// chaseRock.js — a cliff built from drone footage, data/venues/<id>-rock.bin.
//
// Nazaré's lighthouse rock and the wall south of it were filmed from a drone.
// tools/rock/ turns the film into meshes, fits them to the laser scan and
// writes them here: real rock and masonry in place of the painted cliff. The
// film was shot under cloud, so its picture has no shadows of its own, and the
// sun is worked out in the baking, with what stands in its way.
//
// The file: the number of parts and of ground runs (Uint32), the runs [first
// cell, how many] of the fine ground the rock replaces, then for each part the
// corners, the index length, and the corners themselves, 16 bytes each:
//   x, y, z   Int16, 2 cm steps from ORIGIN (metres east, north, up)
//   u, v      Uint16, 0 to 1, v down from the top of the picture
//   sky, sun  Uint8, how much of each it gets
//   film      Uint8, 255 where the film's picture is good. Where foam or haze was
//             in the way it is 0, and plain rock from the same film goes there.
// followed by the index, Uint16.
////////////////////////////////////////////////////////////

import { CITY_AIR_FRAG } from './chaseAir.js';

export const ORIGIN = [450, -230, 50];
export const STEP_M = 0.02;
const STRIDE = 16;

/** { runs, parts: [{ corners, count, index }] } from the file's bytes. */
export function readRock(buf) {
  const head = new DataView(buf);
  const parts = new Array(head.getUint32(0, true));
  const n = head.getUint32(4, true);
  const runs = new Uint32Array(buf, 8, n * 2);
  let at = 8 + n * 8;
  for (let i = 0; i < parts.length; i++) {
    const many = head.getUint32(at, true);
    const count = head.getUint32(at + 4, true);
    at += 8;
    parts[i] = { corners: new Uint8Array(buf, at, many * STRIDE), index: new Uint16Array(buf, at + many * STRIDE, count), count };
    at += many * STRIDE + Math.ceil(count / 2) * 4;
  }
  return { runs, parts };
}

/** One byte per cell of the fine ground: 1 where the rock stands instead. */
export function cellsUnder(rock, n) {
  const out = new Uint8Array(n * n);
  for (let i = 0; i < rock.runs.length; i += 2) out.fill(1, rock.runs[i], rock.runs[i] + rock.runs[i + 1]);
  return out;
}

/**
 * `crag(at, n)`: the film's own rock as a seamless picture, 13 m across, for
 * any steep ground. Laid on from the side the rock faces, at two sizes, so the
 * eye finds no repeats.
 */
export const CRAG_GLSL = `
uniform sampler2D u_crag;
vec3 crag(vec3 at, vec3 n) {
  vec3 w = pow(abs(n), vec3(4.0));
  w /= w.x + w.y + w.z;
  vec2 bend = vec2(0.0, 0.8 * sin(at.x * 0.05 + at.y * 0.04));
  vec3 c = vec3(0.0);
  vec3 big = vec3(0.0);
  if (w.x > 0.05) { c += w.x * texture2D(u_crag, (at.yz * vec2(1.0, -1.0) + bend) / 13.0).rgb; big += w.x * texture2D(u_crag, (at.zy + bend.yx) / 47.0).rgb; }
  if (w.y > 0.05) { c += w.y * texture2D(u_crag, (at.xz * vec2(1.0, -1.0) + bend) / 13.0).rgb; big += w.y * texture2D(u_crag, (at.zx + bend.yx) / 47.0).rgb; }
  if (w.z > 0.05) { c += w.z * texture2D(u_crag, at.xy / 13.0).rgb; big += w.z * texture2D(u_crag, at.yx / 47.0).rgb; }
  c *= 0.45 + 0.55 * big / vec3(0.46, 0.35, 0.27);
  // The patch is the ruddiest rock of the film. Most of it is greyer.
  return mix(c, vec3(dot(c, vec3(0.35, 0.45, 0.20))), 0.35) * 0.86;
}
`;

export const rockVert = see => `
attribute vec3 a_pos;
attribute vec2 a_uv;
attribute vec2 a_lit;
attribute float a_film;
varying vec2 vUv;
varying vec2 vLit;
varying vec3 vAt;
varying float vFilm;
${see}
void main() {
  vec3 p = a_pos * ${STEP_M.toFixed(3)} + vec3(${ORIGIN.map(v => v.toFixed(1)).join(', ')});
  vUv = a_uv;
  vLit = a_lit;
  vAt = p;
  vFilm = a_film;
  gl_Position = place(p);
}
`;

export const ROCK_FRAG = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform sampler2D u_rock;
uniform float u_alpha;
varying vec2 vUv;
varying vec2 vLit;
varying vec3 vAt;
varying float vFilm;
${CITY_AIR_FRAG}
${CRAG_GLSL}
void main() {
  if (vAt.z < 0.0) discard;
  vec3 c = texture2D(u_rock, vUv).rgb;
  float film = smoothstep(0.25, 0.85, vFilm);
  vec3 way = normalize(cross(dFdx(vAt), dFdy(vAt)));
  if (film < 1.0) c = mix(crag(vAt, way), c, film);
  c *= c;
  // The film is dark and cool. In the sun the same rock is pale and warm.
  c *= vec3(1.25, 1.22, 1.20) * (0.35 + 1.45 * vLit.x) + vec3(2.9, 2.55, 2.0) * vLit.y;
  // Wet and dark where the sea washes it.
  c *= mix(0.42, 1.0, smoothstep(0.3, 4.5, vAt.z));
  c = sqrt(c);
  c = c / (0.82 + 0.28 * c);
  gl_FragColor = vec4(cityAir(c), u_alpha);
}
`;

/** The attributes of ROCK_VERT: name, size, type, normalised, offset. */
export const rockStreams = gl => [
  ['a_pos', 3, gl.SHORT, false, 0], ['a_uv', 2, gl.UNSIGNED_SHORT, true, 6], ['a_lit', 2, gl.UNSIGNED_BYTE, true, 10],
  ['a_film', 1, gl.UNSIGNED_BYTE, true, 12]
];
export const ROCK_STRIDE = STRIDE;
