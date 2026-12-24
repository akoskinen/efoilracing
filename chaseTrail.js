////////////////////////////////////////////////////////////
// chaseTrail.js — the long, thin V a foil leaves behind.
//
// Flying, only the mast cuts the water, and all it leaves is two low crests
// that drift apart and stay for a good while. No foam. The wave simulation
// (chaseWaves.js) makes them near the board but only knows 38 m around it.
// This lays the same V along the ridden line and keeps it TRAIL_LIFE_S.
//
// Each crest is a ribbon on the water, shaded by its slope: one side mirrors
// brighter sky, the other darker water. The GPU moves the crests apart by
// their age, so nothing is recomputed for the water already behind.
////////////////////////////////////////////////////////////

import { AIR_GLSL } from './chaseAir.js';
import { SWELL_GLSL } from './swell.js';
import { attribLoc, uniformLoc } from './glLocations.js';

export const TRAIL_LIFE_S = 26;
// How fast each crest drifts out from the line, metres a second.
export const TRAIL_SPREAD_MS = 0.5;
const STEP_M = 0.7;
const STEP_S = 0.07;
// Past this gap the board was moved, not ridden.
const JUMP_M = 30;
const MAX_POINTS = 600;

export function createTrail() {
  return { clock: 0, along: 0, ppm: 0, last: null, run: 0, points: [], rail: [], railOn: false, railRun: 0 };
}

export function clearTrail(t) {
  Object.assign(t, createTrail());
}

const smooth = (lo, hi, v) => {
  const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

function lay(list, p, spacing) {
  const last = list[list.length - 1];
  const before = list[list.length - 2];
  // The newest point rides along with the board until it is a step away.
  if (last && before && last.run === p.run && before.run === p.run && last.along - before.along < spacing) list[list.length - 1] = p;
  else list.push(p);
}

/**
 * One frame of riding. `src`: { x, y (world px where the mast cuts the
 * water), heading, speedMs, foil (0 on the water, 1 flying), ppm, rail
 * ({ x, y, gain } while the low rail is in the water, or null) }.
 */
export function layTrail(t, dt, src) {
  if (t.ppm !== src.ppm) {
    clearTrail(t);
    t.ppm = src.ppm;
  }
  if (!(dt > 0)) return;
  const gone = t.last ? Math.hypot(src.x - t.last.x, src.y - t.last.y) / src.ppm : 0;
  if (gone > JUMP_M) {
    clearTrail(t);
    t.ppm = src.ppm;
  }
  t.clock += dt;
  t.along += gone > JUMP_M ? 0 : gone;
  t.last = { x: src.x, y: src.y };
  const foil = Math.max(0, Math.min(1, src.foil));
  const rx = -Math.sin(src.heading);
  const ry = Math.cos(src.heading);
  const spacing = Math.max(STEP_M, src.speedMs * STEP_S);
  const at = { rx, ry, t: t.clock, along: t.along };
  // On the water the hull pushes a wider, higher pair of crests.
  lay(t.points, {
    ...at, x: src.x, y: src.y, run: t.run,
    from: 0.04 + 0.26 * (1 - foil),
    amp: smooth(0.8, 3.5, src.speedMs) * (0.62 + 0.38 * (1 - foil))
  }, spacing);
  const rail = src.rail && src.rail.gain > 0 ? src.rail : null;
  if (rail) {
    if (!t.railOn) t.railRun++;
    lay(t.rail, { ...at, x: rail.x, y: rail.y, run: t.railRun, from: 0.1, amp: 0.85 * Math.min(1, rail.gain) }, spacing);
  }
  t.railOn = !!rail;
  for (const list of [t.points, t.rail]) {
    let old = 0;
    while (old < list.length && (t.clock - list[old].t > TRAIL_LIFE_S || list.length - old > MAX_POINTS)) old++;
    if (old) list.splice(0, old);
  }
}

const VERT = `
attribute vec2 a_at;    // world px from the eye
attribute vec2 a_out;   // unit, away from the line
attribute vec4 a_crest; // age, -1..1 across the crest, height, first offset
attribute float a_along;
uniform float u_eyeZ;
uniform vec2 u_f;
uniform vec3 u_r3;
uniform vec3 u_u3;
uniform float u_sp;
uniform float u_cp;
uniform float u_focal;
uniform vec2 u_view;
uniform float u_ppm;
${SWELL_GLSL}
varying vec3 v_rel;
varying vec2 v_out;
varying float v_u;
varying float v_steep;
varying float v_along;
void main() {
  float age = a_crest.x;
  float mid = a_crest.w + ${TRAIL_SPREAD_MS.toFixed(2)} * age;
  float half_ = 0.10 + 0.13 * sqrt(age) + 0.016 * age;
  vec2 where = a_at + a_out * mid * u_ppm;
  vec3 c = vec3(where, swellLift(where) * u_ppm - u_eyeZ);
  float vd = max((c.x * u_f.x + c.y * u_f.y) * u_sp - c.z * u_cp, 1.0);
  // Never thinner than the screen can show: wider, and fainter to match.
  float px = vd / (u_focal * u_ppm);
  float wide = max(half_, 1.3 * px);
  vec3 d = c + vec3(a_out * a_crest.y * wide * u_ppm, 0.0);
  float depth = (d.x * u_f.x + d.y * u_f.y) * u_sp - d.z * u_cp;
  gl_Position = vec4(2.0 * u_focal * dot(d, u_r3) / u_view.x, 2.0 * u_focal * dot(d, u_u3) / u_view.y, depth - 2.0, depth);
  float left = clamp(1.0 - age / ${TRAIL_LIFE_S.toFixed(1)}, 0.0, 1.0);
  // The crest rises out of the mast's own cut, then slowly sinks away.
  v_steep = a_crest.z * smoothstep(0.02, 0.35, age) * left * (0.35 + 0.65 * exp(-age / 6.0)) * sqrt(half_ / wide);
  v_rel = d;
  v_out = a_out;
  v_u = a_crest.y;
  v_along = a_along;
}
`;

const FRAG = `
precision highp float;
varying vec3 v_rel;
varying vec2 v_out;
varying float v_u;
varying float v_steep;
varying float v_along;
uniform float u_ppm;
uniform float u_alpha;
uniform float u_dim;
${AIR_GLSL}
vec3 skyAt(vec3 r) {
  return mix(HAZE, ZENITH, pow(smoothstep(0.0, 0.6, max(r.z, 0.0)), 0.6));
}
vec3 lit(vec3 view, vec2 g) {
  vec3 n = normalize(vec3(-g, 1.0));
  float mirror = 0.02 + 0.60 * pow(1.0 - max(dot(-view, n), 0.02), 4.0);
  return skyAt(reflect(view, n)) * mirror + vec3(0.10, 0.20, 0.27) * dot(-g, SUN.xy) * 1.5;
}
void main() {
  // A low crest with a shallow trough inside it.
  float edge = 1.0 - v_u * v_u;
  float slope = sin(3.1416 * v_u) * edge * edge;
  // Wind breaks it up a little along its length.
  float uneven = 0.80 + 0.13 * sin(v_along * 0.83) + 0.12 * sin(v_along * 2.17 + v_out.x * 3.0);
  vec2 g = -v_out * slope * v_steep * uneven * 0.62;
  vec3 view = normalize(v_rel);
  vec3 d = lit(view, g) - lit(view, vec2(0.0));
  float show = u_alpha * (1.0 - hazeAmount(length(v_rel) / u_ppm)) * (1.0 - 0.6 * u_dim);
  float dark = clamp(-dot(d, vec3(0.333)) * 3.2, 0.0, 0.6);
  gl_FragColor = vec4(max(d, vec3(0.0)) * show, dark * show);
}
`;

const STRIDE = 9;

/** `link` builds a program from a vertex and a fragment shader. */
export function createTrails(gl, link) {
  const program = link(VERT, FRAG);
  const loc = name => uniformLoc(gl, program, name);
  const buf = gl.createBuffer();
  let data = new Float32Array(4096 * STRIDE);
  let at = 0;

  function crest(list, clock, eye) {
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1];
      const b = list[i];
      if (a.run !== b.run) continue;
      for (const side of [-1, 1]) {
        for (const [p, u] of [[a, -1], [a, 1], [b, 1], [a, -1], [b, 1], [b, -1]]) {
          data[at++] = p.x - eye.eyeX;
          data[at++] = p.y - eye.eyeY;
          data[at++] = p.rx * side;
          data[at++] = p.ry * side;
          data[at++] = clock - p.t;
          data[at++] = u;
          data[at++] = p.amp;
          data[at++] = p.from;
          data[at++] = p.along % 1000;
        }
      }
    }
  }

  return {
    /** `trails`: { list: [trail], ppm, alpha }. `air` as in chaseAir. */
    draw(trails, camera, air, bindSwell) {
      let points = 0;
      for (const t of trails.list) points += t.points.length + t.rail.length;
      if (!points) return;
      if (data.length < points * 12 * STRIDE) data = new Float32Array(points * 24 * STRIDE);
      at = 0;
      for (const t of trails.list) {
        crest(t.points, t.clock, camera);
        crest(t.rail, t.clock, camera);
      }
      if (!at) return;
      gl.useProgram(program);
      gl.uniform1f(loc('u_eyeZ'), camera.eyeZ);
      gl.uniform2f(loc('u_f'), camera.fx, camera.fy);
      gl.uniform3f(loc('u_r3'), camera.r3[0], camera.r3[1], camera.r3[2]);
      gl.uniform3f(loc('u_u3'), camera.u3[0], camera.u3[1], camera.u3[2]);
      gl.uniform1f(loc('u_sp'), camera.sp);
      gl.uniform1f(loc('u_cp'), camera.cp);
      gl.uniform1f(loc('u_focal'), camera.f);
      gl.uniform2f(loc('u_view'), camera.viewW, camera.viewH);
      gl.uniform1f(loc('u_ppm'), trails.ppm);
      bindSwell(program);
      gl.uniform1f(loc('u_alpha'), trails.alpha);
      gl.uniform1f(loc('u_dim'), air ? air.dim : 0);
      gl.uniform1f(loc('u_hazeThin'), air ? air.thin : 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, at), gl.DYNAMIC_DRAW);
      const parts = [['a_at', 2, 0], ['a_out', 2, 8], ['a_crest', 4, 16], ['a_along', 1, 32]];
      for (const [name, size, from] of parts) {
        const l = attribLoc(gl, program, name);
        gl.enableVertexAttribArray(l);
        gl.vertexAttribPointer(l, size, gl.FLOAT, false, STRIDE * 4, from);
      }
      gl.enable(gl.BLEND);
      // Light is added, dark is taken away.
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, at / STRIDE);
      gl.disable(gl.BLEND);
      for (const [name] of parts) gl.disableVertexAttribArray(attribLoc(gl, program, name));
    }
  };
}
