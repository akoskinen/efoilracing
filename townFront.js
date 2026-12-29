////////////////////////////////////////////////////////////
// townFront.js — a real seafront, built from drone footage, data/venues/<id>-front.bin.
//
// tools/rock/front.mjs writes it: models made from a film, fitted to the
// laser scan. They stand in the baked town (chaseTown.js) in place of the
// painted houses, the ground and the trees they cover.
//
// The file is laid out like chaseRock.js's: parts and ground runs, then per
// part its corners, 16 bytes each, and a Uint16 index. A corner is
//   x, y, z   Int16, 2 cm steps from FRONT_ORIGIN (metres east, north, up)
//   u, v      Uint16, 0 to 1, v down from the top of the picture
//   up        Uint8, how much the surface faces the sky
//   sun       Uint8, how much of the sun it gets, with shadows
//   sky       Uint8, how much of the sky it sees
////////////////////////////////////////////////////////////

import { CITY_AIR_FRAG } from './chaseAir.js';
import { cellsUnder, readRock } from './chaseRock.js';

export const FRONT_ORIGIN = [-100, 0, 40];
export const FRONT_STEP_M = 0.02;
const STRIDE = 16;

/** { runs, parts: [{ pos, uv, lit, index }] }, ready for the GPU. */
export function readFront(buf) {
  const { runs, parts } = readRock(buf);
  return {
    runs,
    parts: parts.map(({ corners, index }) => {
      const n = corners.length / STRIDE;
      const from = new DataView(corners.buffer, corners.byteOffset, corners.byteLength);
      const pos = new Float32Array(n * 3);
      const uv = new Uint16Array(n * 2);
      const lit = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) {
        const at = i * STRIDE;
        for (let k = 0; k < 3; k++) pos[3 * i + k] = from.getInt16(at + 2 * k, true) * FRONT_STEP_M + FRONT_ORIGIN[k];
        uv[2 * i] = from.getUint16(at + 6, true);
        uv[2 * i + 1] = from.getUint16(at + 8, true);
        for (let k = 0; k < 3; k++) lit[4 * i + k] = corners[at + 10 + k];
      }
      return { pos, uv, lit, index };
    })
  };
}

/** What a front replaces: `at(x, y)` for a spot, `most(ring, share)` for a house's outline. */
export function frontCover(front, grid) {
  const under = cellsUnder(front, grid.n);
  const at = (x, y) => {
    const i = Math.floor((x - grid.x) / grid.cell);
    const j = Math.floor((y - grid.y) / grid.cell);
    return i >= 0 && j >= 0 && i < grid.n && j < grid.n && under[j * grid.n + i] === 1;
  };
  const inside = (ring, x, y) => {
    let hit = false;
    for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
      const [xa, ya] = ring[a];
      const [xb, yb] = ring[b];
      if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) hit = !hit;
    }
    return hit;
  };
  const most = (ring, share = 0.5) => {
    const xs = ring.map(p => p[0]);
    const ys = ring.map(p => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    let all = 0;
    let hid = 0;
    for (let j = 0.5; j < 10; j++) for (let i = 0.5; i < 10; i++) {
      const x = x0 + (x1 - x0) * i / 10;
      const y = y0 + (y1 - y0) * j / 10;
      if (!inside(ring, x, y)) continue;
      all++;
      if (at(x, y)) hid++;
    }
    return all > 0 && hid > share * all;
  };
  return { under, at, most };
}

export const FRONT_VERT = `
attribute vec2 a_uv;
attribute vec4 a_lit;
uniform vec3 u_eyeAt;
uniform float u_ppm;
varying vec2 vUv;
varying vec3 vAt;
varying vec3 vLit;
varying vec2 vAirRel;
void main() {
  vUv = a_uv;
  vAt = position;
  vLit = a_lit.xyz;
  vAirRel = (position.xy - u_eyeAt.xy) * u_ppm;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const FRONT_FRAG = `
precision highp float;
uniform sampler2D u_film;
uniform sampler2D u_near;
uniform vec4 u_nearAt;
uniform vec3 u_eyeAt;
varying vec2 vUv;
varying vec3 vAt;
varying vec3 vLit;
${CITY_AIR_FRAG}
void main() {
  // Below the water nothing would hide it: the sea is another layer.
  if (vAt.z < 0.0) discard;
  vec3 c = texture2D(u_film, vUv).rgb;
  // The film saw the roofs from the side. From above the aerial photo is better.
  float above = smoothstep(60.0, 140.0, u_eyeAt.z) * smoothstep(0.55, 0.80, vLit.x);
  if (above > 0.0) {
    vec2 n = (vAt.xy - u_nearAt.xy) / u_nearAt.zw;
    c = mix(c, texture2D(u_near, vec2(n.x, 1.0 - n.y)).rgb, above);
  }
  c *= c;
  // Filmed in soft evening light. The sim's sun goes on top.
  // Its trees are nearly black. Open the shadows, the green ones most.
  float dark = 1.0 - smoothstep(0.0, 0.16, dot(c, vec3(0.3, 0.6, 0.1)));
  c *= 1.0 + dark * (0.45 + 1.1 * smoothstep(-0.004, 0.006, c.g - c.r));
  c *= vec3(1.10, 1.08, 1.10) * (0.72 + 0.40 * vLit.z) + vec3(0.62, 0.56, 0.44) * vLit.y;
  c = sqrt(c);
  c = c / (0.90 + 0.16 * c);
  gl_FragColor = vec4(cityAir(c), 1.0);
}
`;
