////////////////////////////////////////////////////////////
// chaseLand.js — a baked town drawn together with the sea, at a surf spot.
//
// On a flat course the town is its own layer over the water (chaseShore.js).
// Where waves stand higher than a house that will not do: the cliff would
// show through them. Here the same meshes (chaseTown.js) are drawn in the
// ground's own context and leave their depth behind, so a wave hides the
// cliff and a rock hides the wave. Wind turbines on the hills behind are
// drawn with it, and their blades turn.
////////////////////////////////////////////////////////////

import { AIR_GLSL } from './chaseAir.js';
import { GROUND_FRAG, WALL_FRAG, loadTown } from './chaseTown.js';
import { SHORE_MAP_GLSL } from './chaseWater.js';
import { SWASH_GLSL } from './shoreBreak.js';
import { ROCK_FRAG, ROCK_STRIDE, rockStreams, rockVert } from './chaseRock.js';
import { attribLoc, uniformLoc } from './glLocations.js';

const RETRY_MS = 60000;
// One turn of a rotor. Big ones take about four seconds.
const TURN_S = 4.4;
const DERIVATIVES = '#extension GL_OES_standard_derivatives : enable\n';

// Metres east, north and up of the venue to the screen, with the same depth
// as the waves (surf.js), so the two cut each other where they meet.
const SEE = `
uniform vec2 u_at; // the venue's middle from the eye, world pixels
uniform vec2 u_east;
uniform vec2 u_north;
uniform float u_ppm;
uniform float u_eyeZ;
uniform vec2 u_f;
uniform vec3 u_r3;
uniform vec3 u_u3;
uniform float u_sp;
uniform float u_cp;
uniform float u_focal;
uniform vec2 u_view;
varying vec2 vAirRel;
vec4 place(vec3 p) {
  vec3 d = vec3(u_at + u_east * p.x + u_north * p.y, p.z * u_ppm - u_eyeZ);
  vAirRel = d.xy;
  float vd = (d.x * u_f.x + d.y * u_f.y) * u_sp - d.z * u_cp;
  return vec4(2.0 * u_focal * dot(d, u_r3) / u_view.x, 2.0 * u_focal * dot(d, u_u3) / u_view.y, vd - 1.0, vd);
}
`;

const LAND_VERT = `
attribute vec4 a_ground;
varying vec3 vAt;
varying float vLight;
${SEE}
void main() {
  vAt = a_ground.xyz;
  vLight = a_ground.w;
  gl_Position = place(a_ground.xyz);
}
`;

const HOUSE_VERT = `
attribute vec3 a_pos;
attribute vec2 a_at;
attribute vec4 a_paint;
varying vec2 vAt;
varying vec4 vPaint;
varying float vUp;
${SEE}
void main() {
  vAt = a_at;
  vPaint = a_paint;
  vUp = a_pos.z;
  gl_Position = place(a_pos);
}
`;

// A corner is out along the blade or up the tower, and to one side of it.
export const TURBINE_VERT = `
attribute vec4 a_mill; // east, north, foot, hub
attribute vec4 a_part; // blade (-1 the tower), out 0..1, side -1..1, blade length
uniform float u_turn;
varying float vLit;
${SEE}
void main() {
  // They face the sea wind, a little north of west.
  const vec2 face = vec2(-0.94, 0.34);
  vec2 across = vec2(-face.y, face.x);
  vec3 p = vec3(a_mill.xy, a_mill.w);
  // Never thinner than a hair on the screen, or it flickers.
  float far = length(u_at + u_east * p.x + u_north * p.y) / u_focal / u_ppm;
  if (a_part.x < 0.0) {
    p.z = mix(a_mill.z, a_mill.w, a_part.y);
    p.xy += across * a_part.z * max(mix(2.1, 1.3, a_part.y), 0.6 * far);
    vLit = 0.84 + 0.16 * a_part.z;
  } else {
    float a = u_turn + a_part.x * 2.0944 + a_mill.x;
    vec2 out_ = vec2(sin(a), cos(a));
    vec2 side = vec2(out_.y, -out_.x);
    vec2 q = out_ * a_part.y * a_part.w + side * a_part.z * max(mix(1.7, 0.35, a_part.y), 0.5 * far);
    p += vec3(across * q.x + face * 3.0, q.y);
    vLit = 0.95;
  }
  gl_Position = place(p);
}
`;

const TURBINE_FRAG = `
precision highp float;
varying float vLit;
varying vec2 vAirRel;
uniform float u_ppm;
uniform float u_dim;
uniform float u_alpha;
${AIR_GLSL}
void main() {
  // White in the sun against the sky, so hardly any of the wash.
  vec3 c = mix(vec3(1.0, 1.0, 1.0) * vLit, WASH, u_dim * 0.12);
  // As clear as the hills they stand on (chaseHills.js).
  float d = length(vAirRel) / u_ppm;
  gl_FragColor = vec4(mix(c, HAZE, (1.0 - exp(-d / 15000.0)) * 0.6), u_alpha);
}
`;

/** Corners for the turbines [east, north, foot, hub, rotor]: a tower and three blades each. */
export function turbineMesh(mills) {
  const out = [];
  for (const [x, y, foot, hub, rotor] of mills) {
    for (const blade of [-1, 0, 1, 2]) {
      const c = [[0, -1], [0, 1], [1, 1], [1, -1]].map(([o, s]) => [x, y, foot, foot + hub, blade, o, s, rotor / 2]);
      for (const k of [0, 1, 2, 0, 2, 3]) out.push(...c[k]);
    }
  }
  return new Float32Array(out);
}

const alphaOut = s => s.replace('void main() {', 'uniform float u_alpha;\nvoid main() {').replace(/vec4\(cityAir\(c\), 1\.0\)/, 'vec4(cityAir(c), u_alpha)');

/** `link(vert, frag)` compiles in the ground renderer's context. Null where it cannot. */
export function createLand(gl, link) {
  if (!gl.getExtension('OES_element_index_uint') || !gl.getExtension('OES_standard_derivatives')) return null;
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  let programs = null;
  let wanted = null;
  let held = null;
  let retryAt = 0;

  const buffer = (kind, data) => {
    const b = gl.createBuffer();
    gl.bindBuffer(kind, b);
    gl.bufferData(kind, data, gl.STATIC_DRAW);
    return b;
  };
  const photo = (img, wrap = gl.CLAMP_TO_EDGE) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return t;
  };
  const drop = t => {
    for (const b of t.buffers) gl.deleteBuffer(b);
    for (const x of t.textures) gl.deleteTexture(x);
  };
  const upload = (id, t, mills) => {
    const A = gl.ARRAY_BUFFER;
    const E = gl.ELEMENT_ARRAY_BUFFER;
    const out = {
      id, nearGrid: t.nearGrid,
      ground: buffer(A, new Float32Array(t.ground.pos)), groundIndex: buffer(E, new Uint32Array(t.ground.index)), groundCount: t.ground.index.length,
      pos: buffer(A, new Float32Array(t.walls.pos)), at: buffer(A, new Float32Array(t.walls.at)), paint: buffer(A, new Uint8Array(t.walls.col)),
      wallIndex: buffer(E, new Uint32Array(t.walls.index)), wallCount: t.walls.index.length,
      near: photo(t.near), far: photo(t.far), crag: t.rock ? photo(t.rock.crag, gl.REPEAT) : null,
      rock: (t.rock ? t.rock.parts : []).map((p, i) => ({ corners: buffer(A, p.corners), index: buffer(E, p.index), count: p.count, skin: photo(t.rock.skins[i]) })),
      mills: buffer(A, turbineMesh(mills || [])), millCount: (mills || []).length * 24
    };
    gl.bindBuffer(E, null);
    out.buffers = [out.ground, out.groundIndex, out.pos, out.at, out.paint, out.wallIndex, out.mills, ...out.rock.flatMap(p => [p.corners, p.index])];
    out.textures = [out.near, out.far, ...out.rock.map(p => p.skin), ...(out.crag ? [out.crag] : [])];
    return out;
  };
  const load = (id, mills, rocks) => {
    wanted = id;
    loadTown(id, rocks).then(t => {
      if (wanted !== id) return;
      if (held) drop(held);
      held = upload(id, t, mills);
      t.near.close?.();
      t.far.close?.();
      for (const s of t.rock ? [t.rock.crag, ...t.rock.skins] : []) s.close?.();
    }).catch(err => {
      if (wanted !== id) return;
      wanted = null;
      retryAt = performance.now() + RETRY_MS;
      console.warn('Land unavailable', err);
    });
  };

  return {
    /** Draws the land of `venue.scape` and leaves its depth. True when there is any. */
    draw(venue, camera, air, view, unit, beach) {
      const s = venue && venue.scape;
      if (!s || !s.town || !(venue.amount > 0)) return false;
      if (wanted !== s.town && performance.now() > retryAt) load(s.town, s.turbines, s.filmed);
      if (!held || held.id !== s.town) return false;
      programs = programs || {
        ground: link(LAND_VERT, DERIVATIVES + '#define CLIFF\n' + alphaOut(GROUND_FRAG).replace('void main() {', `${SHORE_MAP_GLSL}\n${SWASH_GLSL}\nvoid main() {`)),
        walls: link(HOUSE_VERT, DERIVATIVES + alphaOut(WALL_FRAG)),
        mills: link(TURBINE_VERT, TURBINE_FRAG),
        rock: link(rockVert(SEE), ROCK_FRAG)
      };
      const mid = venue.toWorldLatLng(s.lat, s.lng);
      const east = venue.toWorldLatLng(s.lat, s.lng + 1000 / (111320 * Math.cos(s.lat * Math.PI / 180)));
      const north = venue.toWorldLatLng(s.lat + 1000 / 111320, s.lng);
      const use = p => {
        view(p);
        const loc = name => uniformLoc(gl, p, name);
        gl.uniform2f(loc('u_at'), mid.x - camera.eyeX, mid.y - camera.eyeY);
        gl.uniform2f(loc('u_east'), (east.x - mid.x) / 1000, (east.y - mid.y) / 1000);
        gl.uniform2f(loc('u_north'), (north.x - mid.x) / 1000, (north.y - mid.y) / 1000);
        gl.uniform1f(loc('u_ppm'), air.ppm);
        gl.uniform1f(loc('u_dim'), air.dim);
        gl.uniform1f(loc('u_hazeThin'), air.thin);
        gl.uniform1f(loc('u_alpha'), venue.amount);
        return loc;
      };
      const stream = (p, name, buf, size, type, stride, from, norm = type === gl.UNSIGNED_BYTE) => {
        const at = attribLoc(gl, p, name);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, size, type, norm, stride || 0, from || 0);
        return at;
      };
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      if (venue.amount < 1) {
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      }
      const on = [];
      if (held.millCount) {
        const loc = use(programs.mills);
        gl.uniform1f(loc('u_turn'), -air.time / TURN_S * 2 * Math.PI % (2 * Math.PI));
        on.push(stream(programs.mills, 'a_mill', held.mills, 4, gl.FLOAT, 32, 0), stream(programs.mills, 'a_part', held.mills, 4, gl.FLOAT, 32, 16));
        gl.drawArrays(gl.TRIANGLES, 0, held.millCount);
        for (const a of on.splice(0)) gl.disableVertexAttribArray(a);
      }
      use(programs.walls);
      on.push(stream(programs.walls, 'a_pos', held.pos, 3, gl.FLOAT), stream(programs.walls, 'a_at', held.at, 2, gl.FLOAT),
        stream(programs.walls, 'a_paint', held.paint, 4, gl.UNSIGNED_BYTE));
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, held.wallIndex);
      gl.drawElements(gl.TRIANGLES, held.wallCount, gl.UNSIGNED_INT, 0);
      for (const a of on.splice(0)) gl.disableVertexAttribArray(a);
      if (held.rock.length) {
        const loc = use(programs.rock);
        gl.uniform1i(loc('u_rock'), unit);
        gl.uniform1i(loc('u_crag'), unit + 2);
        gl.activeTexture(gl.TEXTURE0 + unit + 2);
        gl.bindTexture(gl.TEXTURE_2D, held.crag);
        gl.activeTexture(gl.TEXTURE0 + unit);
        for (const p of held.rock) {
          gl.bindTexture(gl.TEXTURE_2D, p.skin);
          for (const [name, size, type, norm, from] of rockStreams(gl)) on.push(stream(programs.rock, name, p.corners, size, type, ROCK_STRIDE, from, norm));
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.index);
          gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_SHORT, 0);
          for (const a of on.splice(0)) gl.disableVertexAttribArray(a);
        }
      }
      const loc = use(programs.ground);
      beach(programs.ground);
      const g = held.nearGrid;
      gl.uniform4f(loc('u_nearAt'), g.x, g.y, g.cell * g.n, g.cell * g.n);
      for (const [name, tex, k] of [['u_near', held.near, 0], ['u_far', held.far, 1], ['u_crag', held.crag, 2]]) {
        gl.activeTexture(gl.TEXTURE0 + unit + k);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(loc(name), unit + k);
      }
      gl.activeTexture(gl.TEXTURE0);
      on.push(stream(programs.ground, 'a_ground', held.ground, 4, gl.FLOAT));
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, held.groundIndex);
      gl.drawElements(gl.TRIANGLES, held.groundCount, gl.UNSIGNED_INT, 0);
      for (const a of on) gl.disableVertexAttribArray(a);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
      gl.disable(gl.BLEND);
      gl.depthMask(false);
      gl.disable(gl.DEPTH_TEST);
      return true;
    }
  };
}
