////////////////////////////////////////////////////////////
// chaseDeep.js — the trails in the water, seen from over it.
//
// The same air the camera sees from under water (bubbles.js): the thin strings
// off the wing tips, the mast's, and the propeller's wash. Here they lie under the
// surface. Each point is drawn where its light comes out of the water (Snell's
// law, as the sunken board in chaseBoard3d.js), fades with the metres of water
// in the way, and goes where the surface mirrors the sky. How far one sees is
// each place's own `seeM` in data/venues/index.json: some three metres in the
// sea off Helsinki, a whole reef at Peniche.
//
// The ground draws them right on the water, under the wakes, the rings and the
// breaking waves. It costs no picture of its own.
////////////////////////////////////////////////////////////

import { attribLoc, uniformLoc } from './glLocations.js';
import { LUMP_GLSL, lumpTexture } from './lumps.js';
import { SWELL_GLSL } from './swell.js';
import { BUBBLES_MAX, TRAIL_S, VEIL_S, VEILS, VEIL_N } from './bubbles.js';
import { clarity } from './clarity.js';

/** Past this many metres from the eye the trails are gone. */
export const DEEP_REACH_M = 90;
/** And what is older than this many seconds: seen from over the water it has thinned out. */
export const DEEP_S = 4.5;

const smooth = (lo, hi, v) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };
/**
 * How much of a band (veils in bubbles.js) is left to see from over the water, `age`
 * seconds behind the foil. It is white only right behind the foil. The propeller's
 * wash goes on for a while as a haze, and the strings off the wing just fade.
 */
export function leftAbove(band, age) {
  const haze = band === PROP_BAND ? 1.25 * smooth(0, 0.5, age) * Math.exp(-age / 0.8) : 0.07 * Math.exp(-age);
  return (0.9 * Math.exp(-age / (band === PROP_BAND ? 0.45 : 0.3)) + haze) * smooth(DEEP_S, 0.5 * DEEP_S, age);
}
const PROP_BAND = VEILS - 2;

/** With the eye closer to the surface than this, metres, only the sky in it is seen. */
export const DEEP_FROM_M = 0.35;

const VIEW_GLSL = `
uniform float u_eyeZ;
uniform vec2 u_f;
uniform vec3 u_r3;
uniform vec3 u_u3;
uniform float u_sp;
uniform float u_cp;
uniform float u_focal;
uniform vec2 u_view;
uniform float u_ppm;
uniform float u_murk;
uniform float u_air;  // how white the air is at its source
uniform float u_last; // and how soon that is gone, a second
${SWELL_GLSL}
varying float v_way;
varying float v_through;
// Where a point (metres from the eye) appears through the surface over it.
vec3 risen(vec3 p) {
  vec2 at = p.xy * u_ppm;
  float top = swellLift(at) - u_eyeZ / u_ppm;
  float under = max(top - p.z, 0.0);
  float up = max(-top, 0.05);
  float low = max(under, 0.002);
  float away = length(p.xy);
  float s = away * up / (up + low * 0.75);
  float c1 = 1.0;
  float c2 = 1.0;
  for (int i = 0; i < 3; i++) {
    float a = inversesqrt(s * s + up * up);
    float b = inversesqrt((away - s) * (away - s) + low * low);
    c1 = up * a;
    c2 = low * b;
    s = clamp(s - (s * a - 1.333 * (away - s) * b) / (c1 * c1 * a + 1.333 * c2 * c2 * b), 0.0, away);
  }
  c1 = up * inversesqrt(s * s + up * up);
  c2 = sqrt(1.0 - (1.0 - c1 * c1) / 1.777);
  v_way = under / c2;
  v_through = (1.0 - min(0.02 + 0.75 * pow(1.0 - c1, 4.0), 0.75)) * smoothstep(${DEEP_FROM_M.toFixed(2)}, ${(DEEP_FROM_M * 2.5).toFixed(2)}, up);
  v_through *= exp(-u_murk * v_way) * (1.0 - smoothstep(${(DEEP_REACH_M * 0.45).toFixed(1)}, ${DEEP_REACH_M.toFixed(1)}, away));
  return vec3(p.xy, p.z + under * (1.0 - c1 / (1.333 * c2)));
}
vec4 seen(vec3 m, out float vd) {
  vec3 d = m * u_ppm;
  vd = (d.x * u_f.x + d.y * u_f.y) * u_sp - d.z * u_cp;
  return vec4(2.0 * u_focal * dot(d, u_r3) / u_view.x, 2.0 * u_focal * dot(d, u_u3) / u_view.y, vd - 2.0, vd);
}
`;

const COLOR_GLSL = `
uniform vec3 u_fog;
uniform vec3 u_soak;
uniform float u_alpha;
uniform float u_dim;
varying float v_way;
varying float v_through;
// Air lit from above: red goes first, and the water shines in between.
vec4 inWater(vec3 c, float a) {
  c = mix(u_fog, c * exp(-u_soak * v_way), exp(-0.55 * length(u_soak) * v_way)) * (1.0 - u_dim);
  a *= v_through * u_alpha;
  return vec4(c * a, a);
}
`;

const BAND_VERT = `
attribute vec3 a_pos;
attribute vec3 a_tan;
attribute vec4 a_look; // half the width (m), how strong, how old, seconds along
attribute float a_side;
${VIEW_GLSL}
varying vec4 v_look;
varying float v_side;
void main() {
  vec3 p = risen(a_pos);
  vec3 side = cross(a_tan, p);
  float l = length(side);
  float vd;
  seen(p, vd);
  // Never thinner than a hair, but then fainter.
  float wide = max(a_look.x, 0.9 * vd / (u_focal * u_ppm));
  p += l > 1e-5 ? side / l * a_side * wide : vec3(0.0);
  gl_Position = seen(p, vd);
  v_look = a_look;
  v_look.y *= u_air * exp(-u_last * a_look.z * ${TRAIL_S.toFixed(1)});
  v_look.y *= min(1.0, a_look.x / wide * 1.5) * mix(0.25, 1.0, l / max(length(a_tan) * length(p), 1e-4)) * smoothstep(0.35, 1.5, vd / u_ppm);
  v_side = a_side;
}
`;

const BAND_FRAG = `
precision highp float;
varying vec4 v_look;
varying float v_side;
${LUMP_GLSL}${COLOR_GLSL}
void main() {
  float old = v_look.z;
  float rim = 1.0 - v_side * v_side;
  float most = v_look.y * rim * rim * (0.72 * exp(-9.0 * old) + 0.40 * (1.0 - old));
  if (most * v_through < 0.004) discard;
  float bend = lump(vec2(v_look.w * 3.0, 3.7)) - 0.5;
  float v = v_side + bend * 0.9 * smoothstep(0.02, 0.4, old);
  float l = lump(vec2(v_look.w * 6.0, v * 1.8)) * 0.5 + lump(vec2(v_look.w * 17.0, v * 3.5 + 9.0)) * 0.3 + lump(vec2(v_look.w * 41.0, v * 6.0 + 5.0)) * 0.2;
  // Strands at first. Then it is a cloud with no edge.
  float cloud = smoothstep(0.015, 0.09, old);
  float wisps = smoothstep(1.1 * old - 0.05, 1.1 * old + 0.55, l);
  // Billows about a metre long at racing speed, and its edge is as ragged as they are.
  float puff = lump(vec2(v_look.w * 9.0, v_side * 1.5 + 21.0 + 2.0 * bend)) * 0.6 + lump(vec2(v_look.w * 23.0, v_side * 3.1 + 33.0)) * 0.4;
  gl_FragColor = inWater(mix(vec3(0.46, 0.72, 0.76), vec3(0.84, 0.95, 0.96), l), most * mix(wisps, smoothstep(0.25 + 0.3 * abs(v_side), 0.75 + 0.3 * abs(v_side), puff + 0.06), cloud));
}
`;

const DOT_VERT = `
attribute vec3 a_pos;
attribute vec2 a_dot; // how large (m), how strong
${VIEW_GLSL}
varying float v_a;
void main() {
  float vd;
  gl_Position = seen(risen(a_pos), vd);
  float px = a_dot.x * u_focal * u_ppm / max(vd, 1.0);
  gl_PointSize = clamp(px, 1.0, 60.0);
  v_a = a_dot.y * u_air * clamp(px, 0.2, 1.0) * smoothstep(0.35, 1.5, vd / u_ppm);
  if (v_a * v_through < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const DOT_FRAG = `
precision highp float;
varying float v_a;
${COLOR_GLSL}
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = dot(c, c);
  if (r > 1.0) discard;
  gl_FragColor = inWater(mix(vec3(0.70, 0.88, 0.92), vec3(1.0), 0.5 - 0.4 * c.y), v_a * min(1.0, 1.5 * (1.0 - r)));
}
`;

// Boards whose trails are drawn at once.
export const DEEP_BOARDS = 6;
const BAND_STRIDE = 11;
const DOT_STRIDE = 5;

export function createDeepTrails(gl, link) {
  const bands = link(BAND_VERT, BAND_FRAG);
  const dots = link(DOT_VERT, DOT_FRAG);
  const bandBuf = gl.createBuffer();
  const dotBuf = gl.createBuffer();
  const index = gl.createBuffer();
  const perBoard = VEILS * VEIL_N * 2;
  const order = new Uint16Array(DEEP_BOARDS * VEILS * (VEIL_N - 1) * 6);
  let n = 0;
  for (let k = 0; k < DEEP_BOARDS * VEILS; k++) {
    for (let i = 0; i < VEIL_N - 1; i++) {
      const a = (k * VEIL_N + i) * 2;
      for (const v of [a, a + 1, a + 2, a + 2, a + 1, a + 3]) order[n++] = v;
    }
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
  const lumps = lumpTexture(gl, 0);
  gl.bindTexture(gl.TEXTURE_2D, null);
  const veil = { pos: new Float32Array(VEILS * VEIL_N * 3), tan: new Float32Array(VEILS * VEIL_N * 3), look: new Float32Array(VEILS * VEIL_N * 4) };
  const dot = { pos: new Float32Array(BUBBLES_MAX * 3), size: new Float32Array(BUBBLES_MAX), alpha: new Float32Array(BUBBLES_MAX) };
  const bandData = new Float32Array(DEEP_BOARDS * perBoard * BAND_STRIDE);
  let dotData = new Float32Array(BUBBLES_MAX * DOT_STRIDE);

  function begin(program, trails, camera, air, bindSwell, water) {
    gl.useProgram(program);
    const at = name => uniformLoc(gl, program, name);
    gl.uniform1f(at('u_eyeZ'), camera.eyeZ);
    gl.uniform2f(at('u_f'), camera.fx, camera.fy);
    gl.uniform3f(at('u_r3'), camera.r3[0], camera.r3[1], camera.r3[2]);
    gl.uniform3f(at('u_u3'), camera.u3[0], camera.u3[1], camera.u3[2]);
    gl.uniform1f(at('u_sp'), camera.sp);
    gl.uniform1f(at('u_cp'), camera.cp);
    gl.uniform1f(at('u_focal'), camera.f);
    gl.uniform2f(at('u_view'), camera.viewW, camera.viewH);
    gl.uniform1f(at('u_ppm'), air.ppm);
    bindSwell(program);
    gl.uniform1f(at('u_alpha'), trails.alpha);
    gl.uniform1f(at('u_dim'), air.dim || 0);
    gl.uniform1f(at('u_murk'), water.murk);
    gl.uniform1f(at('u_air'), water.air);
    gl.uniform1f(at('u_last'), water.last);
    gl.uniform3fv(at('u_fog'), water.fog);
    gl.uniform3fv(at('u_soak'), water.soak);
  }
  function parts(program, list, stride, on) {
    for (const [name, size, from] of list) {
      const l = attribLoc(gl, program, name);
      if (on) {
        gl.enableVertexAttribArray(l);
        gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride * 4, from * 4);
      } else gl.disableVertexAttribArray(l);
    }
  }

  return {
    /**
     * `trails`: { list: [{ air, share }], now, alpha }, each `air` from createBubbles,
     * the nearest first, and how many of its bubbles are drawn. `scape` is the venue's.
     */
    draw(trails, camera, air, scape, bindSwell) {
      const ppm = air.ppm;
      const eye = [camera.eyeX / ppm, camera.eyeY / ppm, camera.eyeZ / ppm];
      // Looking steeply down, some of what is behind the eye is in the picture.
      const from = camera.sp > 0.87 ? { x: eye[0], y: eye[1], fx: camera.fx, fy: camera.fy } : null;
      let boards = 0;
      let count = 0;
      for (const { air: trail, share } of trails.list) {
        if (boards === DEEP_BOARDS) break;
        if (!trail.veils(veil, trails.now, eye)) continue;
        let o = boards * perBoard * BAND_STRIDE;
        for (let i = 0; i < VEILS * VEIL_N; i++) {
          const band = Math.floor(i / VEIL_N);
          const left = leftAbove(band, veil.look[i * 4 + 2] * VEIL_S[band]);
          for (let side = -1; side < 2; side += 2) {
            for (let c = 0; c < 3; c++) bandData[o + c] = veil.pos[i * 3 + c];
            for (let c = 0; c < 3; c++) bandData[o + 3 + c] = veil.tan[i * 3 + c];
            for (let c = 0; c < 4; c++) bandData[o + 6 + c] = veil.look[i * 4 + c];
            bandData[o + 7] *= left;
            bandData[o + 10] = side;
            o += BAND_STRIDE;
          }
        }
        boards++;
        if (!(share > 0)) continue;
        const was = trail.share;
        trail.share = was * share;
        const more = trail.fill(dot, trails.now, eye, from, DEEP_S);
        trail.share = was;
        if (dotData.length < (count + more) * DOT_STRIDE) {
          const old = dotData;
          dotData = new Float32Array((count + more) * 2 * DOT_STRIDE);
          dotData.set(old.subarray(0, count * DOT_STRIDE));
        }
        for (let i = 0; i < more; i++) {
          const d = (count + i) * DOT_STRIDE;
          dotData[d] = dot.pos[i * 3];
          dotData[d + 1] = dot.pos[i * 3 + 1];
          dotData[d + 2] = dot.pos[i * 3 + 2];
          dotData[d + 3] = dot.size[i];
          // Large ones are soft clumps from up here, or they look like discs.
          dotData[d + 4] = dot.alpha[i] * Math.min(1, (0.03 / dot.size[i]) ** 1.3);
        }
        count += more;
      }
      if (!boards) return;
      const water = clarity(scape);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      begin(bands, trails, camera, air, bindSwell, water);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, lumps);
      gl.uniform1i(uniformLoc(gl, bands, 'uLumps'), 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bandBuf);
      gl.bufferData(gl.ARRAY_BUFFER, bandData.subarray(0, boards * perBoard * BAND_STRIDE), gl.DYNAMIC_DRAW);
      const band = [['a_pos', 3, 0], ['a_tan', 3, 3], ['a_look', 4, 6], ['a_side', 1, 10]];
      parts(bands, band, BAND_STRIDE, true);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
      gl.drawElements(gl.TRIANGLES, boards * VEILS * (VEIL_N - 1) * 6, gl.UNSIGNED_SHORT, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
      parts(bands, band, BAND_STRIDE, false);
      if (count) {
        begin(dots, trails, camera, air, bindSwell, water);
        gl.bindBuffer(gl.ARRAY_BUFFER, dotBuf);
        gl.bufferData(gl.ARRAY_BUFFER, dotData.subarray(0, count * DOT_STRIDE), gl.DYNAMIC_DRAW);
        const one = [['a_pos', 3, 0], ['a_dot', 2, 3]];
        parts(dots, one, DOT_STRIDE, true);
        gl.drawArrays(gl.POINTS, 0, count);
        parts(dots, one, DOT_STRIDE, false);
      }
      gl.disable(gl.BLEND);
    }
  };
}
