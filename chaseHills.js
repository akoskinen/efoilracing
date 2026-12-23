////////////////////////////////////////////////////////////
// chaseHills.js — draws the far hills (hillRing.js) behind the ground.
//
// One static mesh, one draw call, farthest ring first so nearer hills cover
// the ones behind without a depth buffer. The ground is painted over it
// afterwards, so only what stands above the flat horizon shows, and from high
// up what lies past the last tile. There the open sea is the ground's own water
// (waterFace), so it runs on to the horizon instead of ending where the tiles do.
// The middle, inside the first ring, is a flat disc: from far out the tiles end
// before they reach it, and a hole there showed the bare sky.
////////////////////////////////////////////////////////////

import { AIR_GLSL, SUN_DIR } from './chaseAir.js';
import { WATER_GLSL } from './chaseWater.js';
import { WAVE_GLSL } from './chaseWaves.js';
import { SWELL_GLSL } from './swell.js';
import { attribLoc, uniformLoc } from './glLocations.js';
import { HILL_AZ, HILL_RINGS, earthDrop, hillRadius } from './hillRing.js';

// In a ride the tiles reach this far all round, so nothing is drawn closer.
// From higher up they may not, and then the mesh fills in underneath.
const SKIP_M = 380;
const SKIP_EYE_M = 20;
const SKIP_BACK_M = 60;

export const HILL_VERT = `
attribute vec3 a_pos;
attribute vec2 a_look;
uniform vec3 u_eye;
uniform vec2 u_f;
uniform vec3 u_r3;
uniform vec3 u_u3;
uniform float u_sp;
uniform float u_cp;
uniform float u_focal;
uniform vec2 u_view;
uniform float u_clear;
varying vec3 v_rel;
varying vec2 v_look;
varying float v_up;
varying float v_lies;
varying vec2 v_at;
void main() {
  // Metres here; the projection only cares about directions.
  vec3 at = a_pos;
  // Flat round the rider, or a long ride ends up under a hill (hillClearM).
  at.z = min(at.z, 0.0) + max(at.z, 0.0) * smoothstep(u_clear, u_clear * 2.2, length(at.xy - u_eye.xy));
  v_lies = at.z;
  // From a deep trough the flat part must not hang over the eye (chaseGround.js).
  at.z -= max(0.0, 0.3 - u_eye.z) * (1.0 - smoothstep(0.0, 20.0, at.z));
  vec3 d = at - u_eye;
  float vd = (d.x * u_f.x + d.y * u_f.y) * u_sp - d.z * u_cp;
  gl_Position = vec4(2.0 * u_focal * dot(d, u_r3) / u_view.x, 2.0 * u_focal * dot(d, u_u3) / u_view.y, vd - 2.0, vd);
  v_rel = d;
  v_look = a_look;
  v_up = a_pos.z;
  v_at = a_pos.xy;
}
`;

export const HILL_FRAG = `
precision highp float;
varying vec3 v_rel;
varying vec2 v_look;
varying float v_up;
varying float v_lies; // as v_up, flattened round the eye
uniform float u_fade;
uniform float u_ppm;
uniform float u_eyeUp;
uniform float u_dim;
uniform float u_skip;
${AIR_GLSL}
${WAVE_GLSL}
${SWELL_GLSL}
${WATER_GLSL}
varying vec2 v_at;
float grain(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(dot(i, vec2(12.99, 78.23)), dot(i + vec2(1.0, 0.0), vec2(12.99, 78.23)),
    dot(i + vec2(0.0, 1.0), vec2(12.99, 78.23)), dot(i + 1.0, vec2(12.99, 78.23)))) * 43758.5);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
void main() {
  if (dot(v_rel.xy, v_rel.xy) < u_skip * u_skip) discard;
  // Woods low down, bare rock where it is steep or high.
  vec3 woods = vec3(0.19, 0.25, 0.17);
  vec3 rock = vec3(0.47, 0.45, 0.41);
  float d = length(v_rel);
  // Patches of meadow, rock and forest; the finest fade out with distance.
  float patch1 = grain(v_at / 420.0 + v_up / 260.0);
  float patch2 = grain(v_at / 110.0);
  float fine = exp(-d / 9000.0);
  float bare = clamp(v_look.y + (patch1 - 0.5) * 0.7 + (patch2 - 0.5) * 0.45 * fine, 0.0, 1.0);
  vec3 c = mix(woods, rock, bare) * v_look.x * (0.8 + 0.25 * patch1 + 0.3 * (patch2 - 0.2) * fine);
  // Clearer air up high, the shore's own haze down at the water.
  float high = (1.0 - exp(-d / 15000.0)) * 0.9 + 0.08;
  float air = mix(hazeAmount(d), high, smoothstep(10.0, 240.0, v_up));
  vec3 blue = mix(HAZE, ZENITH, 0.22);
  c = mix(c, mix(blue, HAZE, air * air), max(air, high));
  // Where the land is no higher than the water and the map says water.
  float low = 1.0 - smoothstep(1.0, 4.0, v_lies + dot(v_at, v_at) * ${earthDrop(1).toExponential(6)});
  if (low > 0.0) {
    vec4 water = waterFace(u_waterTint, v_rel * u_ppm, 0.0, v_rel.xy, vec3(0.0, 0.0, 1.0), 0.0, 0.0);
    vec3 sea = mix(mix(water.rgb, WASH, u_dim), HAZE, hazeAmount(d));
    c = mix(c, sea, low * water.a);
  }
  gl_FragColor = vec4(c, u_fade);
}
`;

/**
 * How far round the eye the hills stay flat, for an eye `awayM` from the
 * middle of the rings. The mesh gets coarser outwards, so it grows: every
 * corner of the triangles near the rider has to be inside.
 */
export function hillClearM(awayM) {
  return 600 + 0.25 * awayM;
}

/** Vertices [x, y, z, light, rock] in metres round the venue, and triangle indices, far to near. */
export function hillMesh(ring) {
  const data = new Float32Array((HILL_AZ * HILL_RINGS + 1) * 5);
  const h = (i, j) => ring[j * HILL_AZ + (i + HILL_AZ) % HILL_AZ] / 10;
  for (let j = 0; j < HILL_RINGS; j++) {
    const r = hillRadius(j);
    const j0 = Math.max(0, j - 1);
    const j1 = Math.min(HILL_RINGS - 1, j + 1);
    for (let i = 0; i < HILL_AZ; i++) {
      const a = i / HILL_AZ * 2 * Math.PI;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const out = (h(i, j1) - h(i, j0)) / (hillRadius(j1) - hillRadius(j0));
      const round = (h(i + 1, j) - h(i - 1, j)) / (4 * Math.PI * r / HILL_AZ);
      const gx = out * c - round * s;
      const gy = out * s + round * c;
      const len = Math.hypot(gx, gy, 1);
      const sun = Math.max(0, (-gx * SUN_DIR[0] - gy * SUN_DIR[1] + SUN_DIR[2]) / len);
      const steep = Math.hypot(gx, gy);
      const k = (j * HILL_AZ + i) * 5;
      data[k] = c * r;
      data[k + 1] = s * r;
      data[k + 2] = h(i, j) - earthDrop(r);
      data[k + 3] = 0.45 + 0.85 * sun;
      data[k + 4] = Math.min(1, Math.max(0, (steep - 0.45) * 1.6) + Math.max(0, (h(i, j) - 1500) / 900));
    }
  }
  // The middle of the disc, level and lit like level ground.
  const middle = HILL_AZ * HILL_RINGS;
  data[middle * 5 + 3] = 0.45 + 0.85 * SUN_DIR[2];
  const index = new Uint16Array(HILL_AZ * ((HILL_RINGS - 1) * 6 + 3));
  let o = 0;
  // It lies flat and hides nothing, so it goes first.
  for (let i = 0; i < HILL_AZ; i++, o += 3) index.set([i, (i + 1) % HILL_AZ, middle], o);
  for (let j = HILL_RINGS - 2; j >= 0; j--) {
    for (let i = 0; i < HILL_AZ; i++) {
      const a = j * HILL_AZ + i;
      const b = j * HILL_AZ + (i + 1) % HILL_AZ;
      index.set([a + HILL_AZ, b + HILL_AZ, b, a + HILL_AZ, b, a], o);
      o += 6;
    }
  }
  return { data, index };
}

/** `link(vert, frag)` compiles in the ground renderer's context. */
export function createHills(gl, link) {
  const program = link(HILL_VERT, HILL_FRAG);
  const verts = gl.createBuffer();
  const tris = gl.createBuffer();
  let held = null;
  let count = 0;
  return {
    /**
     * `water` as in chaseWater's bind(). `surface(program)` sets what the
     * ground's water needs: ppm, wash, haze, waves, swell and the maps.
     */
    draw(water, camera, ppm, surface) {
      const s = water && water.scape;
      if (!s || !s.hills || !(water.amount > 0)) return;
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, verts);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tris);
      if (held !== s.hills) {
        const mesh = hillMesh(s.hills);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW);
        count = mesh.index.length;
        held = s.hills;
      }
      const loc = name => uniformLoc(gl, program, name);
      const at = water.toWorldLatLng(s.lat, s.lng);
      const ex = (camera.eyeX - at.x) / ppm;
      const ey = (camera.eyeY - at.y) / ppm;
      gl.uniform3f(loc('u_eye'), ex, ey, camera.eyeZ / ppm);
      const ride = camera.eyeZ < SKIP_EYE_M * ppm && Math.hypot(camera.lx - camera.eyeX, camera.ly - camera.eyeY) < SKIP_BACK_M * ppm;
      gl.uniform1f(loc('u_skip'), ride ? SKIP_M : 0);
      gl.uniform1f(loc('u_clear'), hillClearM(Math.hypot(ex, ey)));
      gl.uniform2f(loc('u_f'), camera.fx, camera.fy);
      gl.uniform3fv(loc('u_r3'), camera.r3);
      gl.uniform3fv(loc('u_u3'), camera.u3);
      gl.uniform1f(loc('u_sp'), camera.sp);
      gl.uniform1f(loc('u_cp'), camera.cp);
      gl.uniform1f(loc('u_focal'), camera.f);
      gl.uniform2f(loc('u_view'), camera.viewW, camera.viewH);
      surface(program);
      gl.uniform1f(loc('u_fade'), water.amount);
      const pos = attribLoc(gl, program, 'a_pos');
      const look = attribLoc(gl, program, 'a_look');
      gl.enableVertexAttribArray(pos);
      gl.enableVertexAttribArray(look);
      gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 20, 0);
      gl.vertexAttribPointer(look, 2, gl.FLOAT, false, 20, 12);
      const blend = water.amount < 1;
      if (blend) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      }
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      if (blend) gl.disable(gl.BLEND);
      gl.disableVertexAttribArray(pos);
      gl.disableVertexAttribArray(look);
    }
  };
}
