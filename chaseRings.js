////////////////////////////////////////////////////////////
// chaseRings.js — the rings droplets leave on the water, drawn as GPU points.
// Thousands can be alive in a hard carve. As canvas arcs they cost an iPhone
// more than the rest of the frame together.
////////////////////////////////////////////////////////////

import { attribLoc, uniformLoc } from './glLocations.js';
import { SWELL_GLSL } from './swell.js';

const VERT = `
attribute vec2 a_at;    // world px from the eye
attribute vec2 a_ring;  // age in seconds, 1 for the ghost's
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
uniform float u_life;
uniform float u_alpha;
varying float v_radius;
varying float v_alpha;
varying float v_tint;
void main() {
  // The ground's own projection (chaseGround.js), at the water.
  vec3 d = vec3(a_at, swellLift(a_at) * u_ppm - u_eyeZ);
  float vd = (d.x * u_f.x + d.y * u_f.y) * u_sp - d.z * u_cp;
  gl_Position = vec4(2.0 * u_focal * dot(d, u_r3) / u_view.x, 2.0 * u_focal * dot(d, u_u3) / u_view.y, vd - 2.0, vd);
  float metres = 0.07 + 0.2 * a_ring.x;
  v_radius = metres * u_ppm * min(u_focal / max(vd, 1.0), 4.0) * 0.45;
  v_alpha = 0.5 * max(0.0, 1.0 - a_ring.x / u_life) * u_alpha;
  v_tint = a_ring.y;
  // Too small to see as a ring: off the screen with it.
  if (v_radius < 0.7) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = v_radius * 2.0 + 3.0;
}
`;
const FRAG = `
precision mediump float;
uniform vec3 u_ghost;
varying float v_radius;
varying float v_alpha;
varying float v_tint;
void main() {
  float r = length(gl_PointCoord - 0.5) * (v_radius * 2.0 + 3.0);
  float a = clamp(1.0 - abs(r - v_radius), 0.0, 1.0) * v_alpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(vec3(1.0), u_ghost, v_tint), a);
}
`;

const STRIDE = 4;

/** `link` builds a program from a vertex and a fragment shader. */
export function createRings(gl, link) {
  const program = link(VERT, FRAG);
  const loc = name => uniformLoc(gl, program, name);
  const buf = gl.createBuffer();
  let data = new Float32Array(1024 * STRIDE);
  return {
    /**
     * `rings`: { sets: [{ marks: [{ x, y (world px), age }], ghost }], ppm,
     * lifeS, alpha, ghostRgb (0..1 each) }.
     */
    draw(rings, camera, bindSwell) {
      let count = 0;
      for (const set of rings.sets) count += set.marks.length;
      if (!count) return;
      if (data.length < count * STRIDE) data = new Float32Array(count * STRIDE * 2);
      let at = 0;
      for (const { marks, ghost } of rings.sets) {
        for (let i = 0; i < marks.length; i++) {
          data[at++] = marks[i].x - camera.eyeX;
          data[at++] = marks[i].y - camera.eyeY;
          data[at++] = marks[i].age;
          data[at++] = ghost ? 1 : 0;
        }
      }
      gl.useProgram(program);
      gl.uniform1f(loc('u_eyeZ'), camera.eyeZ);
      gl.uniform2f(loc('u_f'), camera.fx, camera.fy);
      gl.uniform3f(loc('u_r3'), camera.r3[0], camera.r3[1], camera.r3[2]);
      gl.uniform3f(loc('u_u3'), camera.u3[0], camera.u3[1], camera.u3[2]);
      gl.uniform1f(loc('u_sp'), camera.sp);
      gl.uniform1f(loc('u_cp'), camera.cp);
      gl.uniform1f(loc('u_focal'), camera.f);
      gl.uniform2f(loc('u_view'), camera.viewW, camera.viewH);
      gl.uniform1f(loc('u_ppm'), rings.ppm);
      bindSwell(program);
      gl.uniform1f(loc('u_life'), rings.lifeS);
      gl.uniform1f(loc('u_alpha'), rings.alpha);
      gl.uniform3f(loc('u_ghost'), rings.ghostRgb[0], rings.ghostRgb[1], rings.ghostRgb[2]);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, at), gl.DYNAMIC_DRAW);
      const place = attribLoc(gl, program, 'a_at');
      const ring = attribLoc(gl, program, 'a_ring');
      gl.enableVertexAttribArray(place);
      gl.enableVertexAttribArray(ring);
      gl.vertexAttribPointer(place, 2, gl.FLOAT, false, STRIDE * 4, 0);
      gl.vertexAttribPointer(ring, 2, gl.FLOAT, false, STRIDE * 4, 8);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.disable(gl.BLEND);
      gl.disableVertexAttribArray(place);
      gl.disableVertexAttribArray(ring);
    }
  };
}
