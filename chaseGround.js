////////////////////////////////////////////////////////////
// chaseGround.js — Esri tiles on the water plane when the camera is tilted.
// Positions are camera-relative so city-scale mercator pixels stay precise.
////////////////////////////////////////////////////////////

import { viewDepth } from './chaseCam.js';
import { AIR_GLSL, SKY_GLSL } from './chaseAir.js';
import { WAVE_GLSL, createWaveSim } from './chaseWaves.js';
import { WATER_GLSL, createWater } from './chaseWater.js';
import { createLand } from './chaseLand.js';
import { createHills } from './chaseHills.js';
import { createRings } from './chaseRings.js';
import { createTrails } from './chaseTrail.js';
import { createDeepTrails } from './chaseDeep.js';
import { SWELL_GLSL, SWELL_REACH_M, createSwellGpu } from './swell.js';
import { createReef } from './reef.js';
import { createSurfGpu, surfAt } from './surf.js';
import { createShore } from './shoreBreak.js';
import { LENS_AHEAD_M, LENS_M, createUnderwater } from './underwater.js';
import { attribLoc, uniformLoc } from './glLocations.js';

const VERT = `
attribute vec2 a_delta;
attribute float a_z;
attribute vec2 a_uv;
uniform float u_eyeZ;
uniform vec2 u_f;
uniform vec3 u_r3;
uniform vec3 u_u3;
uniform float u_sp;
uniform float u_cp;
uniform float u_focal;
uniform vec2 u_view;
uniform vec2 u_shift;
uniform float u_ppm;
varying vec2 v_uv;
varying vec2 v_delta;
varying float v_z;
void main() {
  vec2 dl = a_delta + u_shift;
  // In a deep trough the eye is under the still sea level. The flat tiles
  // would then hang over it like a ceiling and hide the sky.
  vec3 d = vec3(dl, a_z > 0.0 ? a_z - u_eyeZ : min(a_z - u_eyeZ, -0.3 * u_ppm));
  float vx = dot(d, u_r3);
  float vu = dot(d, u_u3);
  float vd = (d.x * u_f.x + d.y * u_f.y) * u_sp - d.z * u_cp;
  // Same projection as before, written without dividing by the depth, so
  // the GPU clips a tile that reaches behind the eye exactly (z >= -w is
  // vd >= NEAR). The CPU used to split such tiles up to six levels deep.
  // Nearer than the waterline on the lens (LENS_AHEAD_M), or a strip of sky
  // shows between the water and that line.
  const float NEAR = 0.5;
  gl_Position = vec4(
    2.0 * u_focal * vx / u_view.x,
    2.0 * u_focal * vu / u_view.y,
    vd - 2.0 * NEAR,
    vd
  );
  v_uv = a_uv;
  v_delta = dl;
  v_z = a_z;
}
`;

// The game's dark wash and the haze are applied here, per pixel, so the
// far water fades into exactly the colour the sky has at the horizon.
const FRAG = `
precision highp float;
varying vec2 v_uv;
varying vec2 v_delta;
varying float v_z;
uniform sampler2D u_tex;
uniform float u_ppm;
uniform float u_dim;
uniform float u_eyeUp;
uniform float u_fan; // 1 where the lifted water is drawn over this
${AIR_GLSL}
${WAVE_GLSL}
${SWELL_GLSL}
${WATER_GLSL}
void main() {
  vec3 photo = texture2D(u_tex, v_uv).rgb;
  // Under the lifted water nothing of this shows, so do not shade it.
  if (u_fan > 0.5 && v_z <= 0.0 && length(v_delta) < ${(SWELL_REACH_M * 0.98).toFixed(1)} * u_ppm && swellShare(v_delta) > 0.2) {
    gl_FragColor = vec4(HAZE, 1.0);
    return;
  }
  vec4 water = waterShade(photo, v_delta, v_z);
  vec3 c = mix(beachPhoto(photo, v_delta, v_z), WASH, u_dim);
  // The board's waves light the washed water, so they read on the dark map.
  if (water.a < 1.0) c = waveShade(c, v_delta, v_z);
  c = mix(c, mix(water.rgb, WASH, u_dim), water.a);
  c = mix(c, HAZE, hazeAmount(length(v_delta) / u_ppm));
  gl_FragColor = vec4(c, 1.0);
}
`;

// The swell: a fan of water round the eye, lifted, far to near.
const FAN_VERT = `
attribute vec2 a_fan;
uniform float u_fanHalf;
uniform vec2 u_fanSink; // metres down at the eye, and none left this far off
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
varying vec2 v_delta;
varying float v_up;
varying float v_ahead;
void main() {
  float a = a_fan.x * u_fanHalf;
  vec2 way = vec2(u_f.x * cos(a) - u_f.y * sin(a), u_f.y * cos(a) + u_f.x * sin(a));
  vec2 dl = way * a_fan.y * u_ppm;
  // The trough before a breaking wave lies under this water. The wave is
  // drawn over it, but from down there it would hang overhead.
  float sink = u_fanSink.x * (1.0 - smoothstep(0.4 * u_fanSink.y, u_fanSink.y, a_fan.y));
  vec3 d = vec3(dl, (swellLift(dl) - sink) * u_ppm - u_eyeZ);
  float vd = (d.x * u_f.x + d.y * u_f.y) * u_sp - d.z * u_cp;
  gl_Position = vec4(2.0 * u_focal * dot(d, u_r3) / u_view.x, 2.0 * u_focal * dot(d, u_u3) / u_view.y, vd - 1.0, vd);
  v_delta = dl;
  v_up = d.z;
  v_ahead = vd;
}
`;

const FAN_FRAG = `
precision highp float;
varying vec2 v_delta;
varying float v_up;
varying float v_ahead;
uniform float u_ppm;
uniform float u_dim;
uniform float u_eyeUp;
${AIR_GLSL}
${WAVE_GLSL}
${SWELL_GLSL}
${WATER_GLSL}
void main() {
  // Water over the eye and about as near as the waterline on the lens is that
  // line's own. It would hang over it as a grey slab.
  if (v_up > 0.0 && v_ahead < ${(2 * LENS_AHEAD_M).toFixed(2)} * u_ppm) discard;
  float share = swellShare(v_delta);
  float show = smoothstep(0.04, 0.16, share);
  if (show <= 0.0) discard;
  vec4 water = waterFace(u_waterTint, vec3(v_delta, v_up), 0.0, v_delta / u_ppm, vec3(0.0, 0.0, 1.0), 0.0, 0.0);
  vec3 c = mix(water.rgb, WASH, u_dim);
  c = mix(c, HAZE, hazeAmount(length(v_delta) / u_ppm));
  gl_FragColor = vec4(c, show * water.a);
}
`;

// Lifted land in front of the swell must hide it. This lays only its depth.
const BANK_FRAG = `
precision mediump float;
varying float v_z;
void main() {
  if (v_z <= 0.05) discard;
  gl_FragColor = vec4(1.0);
}
`;

const SKY_VERT = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// One pass over the whole screen, under the ground. Each pixel's ray is
// worked out from the chase camera: blue overhead, the haze colour at the
// horizon, and a deck of drifting clouds at CLOUD_M where the ray meets it.
const SKY_FRAG = `
precision highp float;
uniform vec3 u_r3;
uniform vec3 u_u3;
uniform vec2 u_f;
uniform float u_sp;
uniform float u_cp;
uniform float u_focal;
uniform vec2 u_view;
${AIR_GLSL}
${SKY_GLSL}
void main() {
  float vx = gl_FragCoord.x - u_view.x * 0.5;
  float vu = gl_FragCoord.y - u_view.y * 0.5;
  vec3 fwd = vec3(u_f.x * u_sp, u_f.y * u_sp, -u_cp);
  vec3 dir = normalize(u_r3 * vx + u_u3 * vu + fwd * u_focal);
  gl_FragColor = vec4(skyAt(dir), 1.0);
}
`;

function compile(gl, type, src) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(log || 'shader');
  }
  return shader;
}

export function createGroundRenderer(canvas) {
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: true,
    premultipliedAlpha: false
  });
  if (!gl) return null;

  const link = (vert, frag) => {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vert));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
    return p;
  };
  const program = link(VERT, FRAG);
  const sky = link(SKY_VERT, SKY_FRAG);
  const water = createWater(gl);
  const hills = createHills(gl, link);
  const drops = createRings(gl, link);
  const trails = createTrails(gl, link);
  let below;
  const swell = createSwellGpu(gl);
  const fan = swell.canLift ? link(FAN_VERT, FAN_FRAG) : null;
  let bank = null;
  let land;
  let surf;
  let deep;
  const reef = createReef(gl);
  const shore = createShore(gl);
  const skyBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  function drawSky(camera, air) {
    gl.useProgram(sky);
    const loc = name => uniformLoc(gl, sky, name);
    gl.uniform3f(loc('u_r3'), camera.r3[0], camera.r3[1], camera.r3[2]);
    gl.uniform3f(loc('u_u3'), camera.u3[0], camera.u3[1], camera.u3[2]);
    gl.uniform2f(loc('u_f'), camera.fx, camera.fy);
    gl.uniform1f(loc('u_sp'), camera.sp);
    gl.uniform1f(loc('u_cp'), camera.cp);
    gl.uniform1f(loc('u_focal'), camera.f);
    gl.uniform2f(loc('u_view'), camera.viewW, camera.viewH);
    gl.uniform3f(loc('u_eyeM'), air.eyeM[0], air.eyeM[1], air.eyeM[2]);
    gl.uniform1f(loc('u_skyTime'), air.time);
    gl.uniform1f(loc('u_hazeThin'), air.thin);
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
    const posLoc = attribLoc(gl, sky, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(posLoc);
  }

  // The board's waves. Null when this GPU cannot render to half floats;
  // the water then stays the flat photo.
  let waves = null;
  let waveProbe = null;
  try { waves = createWaveSim(gl); }
  catch (err) { console.warn('Waves unavailable', err); waves = null; }

  const buf = gl.createBuffer();
  const texOf = new Map();
  let scratch = new Float32Array(6 * 5);
  let frame = 0;
  // Lifted shore tiles that liftGroundQuads cached (q.still) keep their
  // vertices on the GPU, relative to their first point. u_shift moves them
  // into place, so a still tile costs no upload per frame.
  const stillBufs = new Map();
  function stillBuffer(soup) {
    const known = stillBufs.get(soup);
    if (known) {
      known.used = frame;
      return known;
    }
    const ox = soup[0].x;
    const oy = soup[0].y;
    const data = new Float32Array(soup.length * 5);
    let o = 0;
    for (const pt of soup) {
      data[o++] = pt.x - ox;
      data[o++] = pt.y - oy;
      data[o++] = pt.z || 0;
      data[o++] = pt.u;
      data[o++] = pt.v;
    }
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const entry = { buf: b, ox, oy, count: soup.length, used: frame };
    stillBufs.set(soup, entry);
    return entry;
  }
  function forgetStill() {
    if (stillBufs.size < 64) return;
    for (const [soup, e] of stillBufs) {
      if (frame - e.used > 120) {
        gl.deleteBuffer(e.buf);
        stillBufs.delete(soup);
      }
    }
  }

  function texture(img) {
    const known = texOf.get(img);
    if (known) {
      known.used = frame;
      return known.tex;
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    // v = 0 is the top of the image, which is the north edge of the tile.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    texOf.set(img, { tex, used: frame });
    return tex;
  }

  // Keep textures a while after they leave the view. This used to delete
  // every texture not drawn this frame once there were 24 spare, so a tile
  // that slipped off the edge in a turn was uploaded again a moment later.
  // Now only the least recently drawn go, and only past a roomy spare.
  const SPARE_TEXTURES = 96;
  const KEEP_FRAMES = 240;
  function forgetUnused(live) {
    if (texOf.size <= live.size + SPARE_TEXTURES) return;
    // Past a hard cap the recently used ones go too, oldest first, so a long
    // fast ride cannot pile up textures on a phone.
    const full = texOf.size > live.size + 3 * SPARE_TEXTURES;
    const old = [];
    for (const [img, t] of texOf) {
      if (!live.has(img) && (full || frame - t.used > KEEP_FRAMES)) old.push([img, t]);
    }
    old.sort((a, b) => a[1].used - b[1].used);
    for (const [img, t] of old) {
      if (texOf.size <= live.size + SPARE_TEXTURES) break;
      gl.deleteTexture(t.tex);
      texOf.delete(img);
    }
  }

  let rehearse = false;
  return {
    /** The last slope window under the board (chaseWaves probe), or null. */
    waveProbe() { return waveProbe; },
        /** True when the board's waves are simulated and drawn on the water. */
    hasWaves: !!waves,
    /** Build the underwater picture ahead of the first dive (underwater.js). */
    warmUnder(atSurf) {
      if (deep === undefined) deep = createUnderwater(gl, link);
      rehearse = true;
      if (atSurf) {
        if (surf === undefined) surf = createSurfGpu(gl, link);
        if (surf) surf.warmUnder();
      }
    },

    /**
     * `air` (optional) draws the sky first and hazes and washes the ground:
     * { ppm, dim, thin, eyeM: [x, y, z] metres, time: seconds }.
     * `wave` (optional) is chaseWaves' step input; null lets it settle.
     * `venue` (optional) turns on real water and far hills:
     * { scape, amount, toWorld, toWorldLatLng } (chaseWater.js).
     * With `land` its town is drawn here too (chaseLand.js).
     * `wakes` (optional) are the V-shaped wakes (chaseTrail.js), under the rings.
     * `trailsBelow` (optional) is the air in the water under it (chaseDeep.js).
     * `rings` (optional) are the droplet rings on the water, over the tiles:
     * see chaseRings.js.
     * `sea` (optional) is the swell: { swell, time, amount, up } (swell.js),
     * and at a surf spot its breaking waves in `surf` (surf.js).
     * `eye` (optional) is where the eye is against the surface, when it is under
     * it or going through it (underwater.js).
     */
    draw(camera, quads, clear, air, wave, venue, rings, wakes, sea, eye, trailsBelow) {
      const w = canvas.width;
      const h = canvas.height;
      if (!w || !h) return;
      frame++;
      if (waves) waves.step(wave || null);
      // The slope under the board, for its reflection (chaseBoard3d.js).
      waveProbe = waves && wave && wave.probe ? waves.probe(wave.probe.x, wave.probe.y) : null;
      gl.viewport(0, 0, w, h);
      gl.clearColor(clear[0], clear[1], clear[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      // The water's look, the same for the flat tiles, the lifted fan and
      // the sea past the last tile.
      const surface = p => {
        const at = name => uniformLoc(gl, p, name);
        gl.uniform1f(at('u_ppm'), air ? air.ppm : 1);
        gl.uniform1f(at('u_dim'), air ? air.dim : 0);
        gl.uniform1f(at('u_hazeThin'), air ? air.thin : 0);
        if (waves) waves.bind(p, 1, camera.eyeX, camera.eyeY, camera.eyeZ);
        else gl.uniform1f(at('u_waveOn'), 0);
        water.bind(p, 2, air ? venue : null, camera, air ? air.ppm : 1, air ? air.time : 0);
        swell.bind(p, 5, sea, camera);
        reef.bind(p, 7, sea && air ? sea.surf : null, camera, sea ? sea.amount : 0);
        shore.bind(p, 12);
      };
      shore.step(air && venue ? sea : null, camera, air ? air.ppm : 1);
      const view = p => {
        gl.useProgram(p);
        const at = name => uniformLoc(gl, p, name);
        gl.uniform1f(at('u_eyeZ'), camera.eyeZ);
        gl.uniform2f(at('u_f'), camera.fx, camera.fy);
        gl.uniform3f(at('u_r3'), camera.r3[0], camera.r3[1], camera.r3[2]);
        gl.uniform3f(at('u_u3'), camera.u3[0], camera.u3[1], camera.u3[2]);
        gl.uniform1f(at('u_sp'), camera.sp);
        gl.uniform1f(at('u_cp'), camera.cp);
        gl.uniform1f(at('u_focal'), camera.f);
        gl.uniform2f(at('u_view'), camera.viewW, camera.viewH);
      };
      const drawUnder = eye => {
        if (!eye || !air || !venue || eye.depth < -LENS_M) return;
        if (deep === undefined) deep = createUnderwater(gl, link);
        const tint = venue.scape.tint;
        deep.draw(eye, camera, air, tint, view, surface, sea && sea.surf ? () => {
          if (surf === undefined) surf = createSurfGpu(gl, link);
          gl.clear(gl.DEPTH_BUFFER_BIT);
          if (surf) surf.draw(sea.surf, camera, air, view, surface, 8, p => deep.look(p, eye, air, tint));
        } : null, sea ? sea.surf : null);
      };
      if (eye && air && venue && eye.depth >= LENS_M) {
        drawUnder(eye);
        return;
      }
      // The first real drawing is when the GPU builds its pipelines. One pixel of it
      // now, which the sky paints over, and the first dive doesn't stall.
      if (rehearse && air && venue) {
        rehearse = false;
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, 0, 1, 1);
        drawUnder({ depth: 1, n: [0, 0, 1], up: 1, plane: 1 });
        gl.disable(gl.SCISSOR_TEST);
      }
      // Half in, each side is drawn only where it shows.
      const within = box => {
        if (!box) return gl.disable(gl.SCISSOR_TEST);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(box[0], h - box[1] - box[3], box[2], box[3]);
      };
      within(eye && eye.dryBox);
      if (air) {
        drawSky(camera, air);
        hills.draw(venue, camera, air.ppm, surface);
      }
      const drawRings = () => {
        if (trailsBelow && air && venue) {
          if (below === undefined) below = createDeepTrails(gl, link);
          below.draw(trailsBelow, camera, air, venue.scape, p => swell.bind(p, 5, sea, camera));
        }
        if (wakes) trails.draw(wakes, camera, air, p => swell.bind(p, 5, sea, camera));
        if (rings) drops.draw(rings, camera, p => swell.bind(p, 5, sea, camera));
      };
      if (!quads.length) {
        drawRings();
        within(null);
        return;
      }

      const lifted = !!(fan && sea && sea.up > 0 && air && venue && venue.amount >= 1);
      view(program);
      const loc = name => uniformLoc(gl, program, name);
      surface(program);
      gl.uniform1f(loc('u_fan'), lifted ? 1 : 0);
      const shiftLoc = loc('u_shift');
      let shifted = false;

      const posLoc = attribLoc(gl, program, 'a_delta');
      const zLoc = attribLoc(gl, program, 'a_z');
      const uvLoc = attribLoc(gl, program, 'a_uv');
      gl.enableVertexAttribArray(posLoc);
      gl.enableVertexAttribArray(zLoc);
      gl.enableVertexAttribArray(uvLoc);

      const live = new Set();
      const ex = camera.eyeX;
      const ey = camera.eyeY;
      // Pass 1: every moving tile's vertices into one array, so the frame
      // makes one upload instead of one per tile (Safari is slow at many
      // small bufferData calls). Still tiles keep their own GPU buffers.
      const plan = [];
      let total = 0;
      for (const q of quads) {
        let tex;
        try { tex = texture(q.img); } catch { continue; }
        live.add(q.img);
        if (q.still && q.pts.length >= 3) {
          plan.push({ tex, still: stillBuffer(q.pts) });
          continue;
        }
        const soup = q.soup || q.pts.length !== 4;
        const count = soup ? q.pts.length : 6;
        if (count < 3) continue;
        plan.push({ tex, q, soup, first: total, count });
        total += count;
      }
      if (total) {
        const need = total * 5;
        if (scratch.length < need) scratch = new Float32Array(Math.max(need, scratch.length * 2));
        let o = 0;
        const emit = (pt) => {
          scratch[o++] = pt.x - ex;
          scratch[o++] = pt.y - ey;
          scratch[o++] = pt.z || 0;
          scratch[o++] = pt.u;
          scratch[o++] = pt.v;
        };
        for (const d of plan) {
          if (d.still) continue;
          const p = d.q.pts;
          if (d.soup) {
            for (let i = 0; i < p.length; i++) emit(p[i]);
          } else {
            emit(p[0]); emit(p[1]); emit(p[2]);
            emit(p[0]); emit(p[2]); emit(p[3]);
          }
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, scratch.subarray(0, need), gl.DYNAMIC_DRAW);
      }
      // Pass 2: draw in the original order (later tiles paint over earlier).
      let bound = null;
      const point = (b) => {
        if (bound === b) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 20, 0);
        gl.vertexAttribPointer(zLoc, 1, gl.FLOAT, false, 20, 8);
        gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, 20, 12);
        bound = b;
      };
      for (const d of plan) {
        gl.bindTexture(gl.TEXTURE_2D, d.tex);
        if (d.still) {
          point(d.still.buf);
          gl.uniform2f(shiftLoc, d.still.ox - ex, d.still.oy - ey);
          shifted = true;
          gl.drawArrays(gl.TRIANGLES, 0, d.still.count);
          continue;
        }
        if (shifted) {
          gl.uniform2f(shiftLoc, 0, 0);
          shifted = false;
        }
        point(buf);
        gl.drawArrays(gl.TRIANGLES, d.first, d.count);
      }
      gl.disableVertexAttribArray(posLoc);
      gl.disableVertexAttribArray(zLoc);
      gl.disableVertexAttribArray(uvLoc);
      if (shifted) gl.uniform2f(shiftLoc, 0, 0);
      // At a surf spot the town stands in this picture (chaseLand.js).
      let ashore = false;
      if (air && venue && venue.land) {
        if (land === undefined) land = createLand(gl, link);
        ashore = !!land && land.draw(venue, camera, air, view, 8, p => {
          water.bind(p, 2, venue, camera, air.ppm, air.time);
          shore.bind(p, 12);
        });
      }
      if (lifted) {
        // Water in front of the land covers it, and what lies behind is hidden.
        if (ashore) gl.enable(gl.DEPTH_TEST);
        const banks = ashore ? [] : plan.filter(d => d.still);
        if (banks.length) {
          if (!bank) bank = link(VERT, BANK_FRAG);
          gl.clear(gl.DEPTH_BUFFER_BIT);
          gl.enable(gl.DEPTH_TEST);
          gl.colorMask(false, false, false, false);
          view(bank);
          const parts = [['a_delta', 2, 0], ['a_z', 1, 8]];
          for (const d of banks) {
            gl.bindBuffer(gl.ARRAY_BUFFER, d.still.buf);
            for (const [name, size, from] of parts) {
              const at = attribLoc(gl, bank, name);
              gl.enableVertexAttribArray(at);
              gl.vertexAttribPointer(at, size, gl.FLOAT, false, 20, from);
            }
            gl.uniform2f(uniformLoc(gl, bank, 'u_shift'), d.still.ox - ex, d.still.oy - ey);
            gl.drawArrays(gl.TRIANGLES, 0, d.still.count);
          }
          for (const [name] of parts) gl.disableVertexAttribArray(attribLoc(gl, bank, name));
          gl.colorMask(true, true, true, true);
          gl.depthMask(false);
        }
        view(fan);
        surface(fan);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        const trough = sea.surf ? surfAt(sea.surf.place, sea.surf.waves, camera.eyeX, camera.eyeY, {}, true) : null;
        gl.uniform2f(uniformLoc(gl, fan, 'u_fanSink'), trough ? Math.max(0, -trough.h) : 0, trough ? 8 * trough.waveM : 1);
        swell.drawFan(fan, camera);
        gl.disable(gl.BLEND);
        if (ashore) gl.disable(gl.DEPTH_TEST);
        if (banks.length) {
          gl.depthMask(true);
          gl.disable(gl.DEPTH_TEST);
        }
      }
      drawRings();
      if (sea && sea.surf && air) {
        if (surf === undefined) surf = createSurfGpu(gl, link);
        gl.depthMask(true);
        if (!ashore) gl.clear(gl.DEPTH_BUFFER_BIT);
        if (surf) surf.draw(sea.surf, camera, air, view, surface, 8);
      }
      within(eye && eye.wetBox);
      drawUnder(eye);
      within(null);
      forgetUnused(live);
      forgetStill();
    }
  };
}

/**
 * One quad per tile, far to near. Tiles that reach behind the eye are kept
 * whole: the shader clips them on the GPU. Only tiles entirely behind the
 * eye are dropped.
 */
export function groundQuads(camera, blits) {
  const out = [];
  for (const b of blits) {
    const d = b.dest;
    const pts = [
      { x: d.x, y: d.y, u: b.u0, v: b.v0 },
      { x: d.x + d.w, y: d.y, u: b.u1, v: b.v0 },
      { x: d.x + d.w, y: d.y + d.h, u: b.u1, v: b.v1 },
      { x: d.x, y: d.y + d.h, u: b.u0, v: b.v1 }
    ];
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of pts) {
      const dd = viewDepth(camera, p.x, p.y);
      if (dd < lo) lo = dd;
      if (dd > hi) hi = dd;
    }
    if (hi <= 0) continue;
    // Backdrop tiles span the sharp view too. Sort them behind so the
    // higher zoom paints over them and only the empty horizon shows through.
    out.push({ img: b.img, pts, depth: b.behind ? 1e9 : lo, behind: !!b.behind });
  }
  out.sort((a, c) => c.depth - a.depth);
  return out;
}

function atSeaLevel(a, b) {
  const denom = a.h - b.h;
  const t = Math.abs(denom) < 1e-6 ? 0 : a.h / denom;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: 0,
    h: 0,
    u: a.u + (b.u - a.u) * t,
    v: a.v + (b.v - a.v) * t
  };
}

/** Split a triangle on the waterline so the sea stays a flat plane. */
function emitBankTri(soup, a, b, c) {
  const tri = [a, b, c];
  const land = [];
  const water = [];
  for (let i = 0; i < 3; i++) {
    const p = tri[i];
    const q = tri[(i + 1) % 3];
    const pLand = p.h > 0.02;
    const qLand = q.h > 0.02;
    if (pLand) land.push(p);
    else water.push(p.z ? { ...p, z: 0, h: 0 } : p);
    if (pLand !== qLand) {
      const mid = atSeaLevel(p, q);
      land.push(mid);
      water.push(mid);
    }
  }
  const fan = (poly) => {
    for (let i = 1; i < poly.length - 1; i++) soup.push(poly[0], poly[i], poly[i + 1]);
  };
  fan(water);
  fan(land);
}

function corner(p, u, v) {
  return {
    x: p[0].x + (p[1].x - p[0].x) * u + (p[3].x - p[0].x) * v,
    y: p[0].y + (p[1].y - p[0].y) * u + (p[3].y - p[0].y) * v,
    u: p[0].u + (p[1].u - p[0].u) * u + (p[3].u - p[0].u) * v,
    v: p[0].v + (p[1].v - p[0].v) * u + (p[3].v - p[0].v) * v
  };
}

/**
 * A cache for liftGroundQuads. The land does not move, so a tile's lifted
 * grid is the same every frame: without the cache every land tile looked up
 * hundreds of heights per frame, about 10 ms on a fast Mac and far more on
 * a phone. Make a new one when the land field, the course or ppm changes.
 */
export function createLiftCache() {
  return { frame: 0, map: new Map() };
}

// New tiles lifted per frame. The rest stay flat a frame or two longer, so a
// turn into fresh land cannot stall a frame on a slow device.
const LIFTS_PER_FRAME = 4;

function liftKey(q) {
  // A tile, or the part of a parent tile standing in for it: the image plus
  // its two opposite corners and texture window identify it.
  const p = q.pts;
  return `${q.behind ? 1 : 0}|${Math.round(p[0].x * 64)}|${Math.round(p[0].y * 64)}|${Math.round(p[2].x * 64)}|${Math.round(p[2].y * 64)}|${Math.round(p[0].u * 4096)}|${Math.round(p[0].v * 4096)}|${Math.round(p[2].u * 4096)}|${Math.round(p[2].v * 4096)}`;
}

/**
 * Break tiles into a few-metre grid and lift the land side.
 * `heightAt(x, y)` is metres above the water at a world pixel.
 * Water samples stay at 0, so the sea in the photo stays flat.
 * The triangles do not depend on the camera (the GPU clips at the eye).
 * With `cache` (createLiftCache) each tile is lifted once and comes back with
 * `still: true` and the same `pts` array every frame, which the ground
 * renderer keeps on the GPU.
 */
export function liftGroundQuads(camera, quads, ppm, heightAt, cache) {
  if (!camera || !heightAt || !(ppm > 0)) return quads;
  const out = [];
  let budget = cache ? LIFTS_PER_FRAME : Infinity;
  if (cache) cache.frame++;
  for (const q of quads) {
    const p = q.pts;
    if (!p || p.length !== 4) {
      out.push(q);
      continue;
    }
    let byImg = null;
    let key = null;
    if (cache) {
      byImg = cache.map.get(q.img);
      if (!byImg) {
        byImg = new Map();
        cache.map.set(q.img, byImg);
      }
      key = liftKey(q);
      const known = byImg.get(key);
      if (known) {
        known.used = cache.frame;
        if (!known.tris) out.push(q);
        else out.push({ img: q.img, pts: known.tris, depth: q.depth, soup: true, behind: q.behind, still: true });
        continue;
      }
      if (budget <= 0) {
        out.push(q);
        continue;
      }
      budget--;
    }
    const tris = liftTile(p, q.behind, ppm, heightAt);
    if (byImg) byImg.set(key, { tris, used: cache.frame });
    if (!tris) out.push(q);
    else out.push({ img: q.img, pts: tris, depth: q.depth, soup: true, behind: q.behind, still: !!byImg });
  }
  if (cache && cache.frame % 120 === 0) forgetLifted(cache);
  return out;
}

/** The lifted triangles of one tile, or null when it has no land. */
function liftTile(p, behind, ppm, heightAt) {
  const across = Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y);
  const down = Math.hypot(p[3].x - p[0].x, p[3].y - p[0].y);
  const probeN = 8;
  let hit = false;
  let lo = Infinity;
  let hi = 0;
  for (let j = 0; j <= probeN; j++) {
    for (let i = 0; i <= probeN; i++) {
      const pt = corner(p, i / probeN, j / probeN);
      const hgt = heightAt(pt.x, pt.y);
      if (hgt > 0.08) hit = true;
      if (hgt < lo) lo = hgt;
      if (hgt > hi) hi = hgt;
    }
  }
  if (!hit) return null;
  // A cliff needs the fine grid even on a distant tile, or the face
  // becomes one ramp. Flat land keeps the coarser backdrop.
  const steep = hi - lo > 18;
  const stepM = (behind && !steep) ? 16 : 4;
  const capN = behind ? (steep ? 20 : 12) : (steep ? 36 : 28);
  const fine = Math.max(4, stepM * ppm);
  const nx = Math.min(capN, Math.max(1, Math.ceil(across / fine)));
  const ny = Math.min(capN, Math.max(1, Math.ceil(down / fine)));
  const cols = nx + 1;
  const rows = ny + 1;
  const grid = new Array(cols * rows);
  for (let j = 0; j < rows; j++) {
    const v = ny === 0 ? 0 : j / ny;
    for (let i = 0; i < cols; i++) {
      const u = nx === 0 ? 0 : i / nx;
      const pt = corner(p, u, v);
      pt.h = heightAt(pt.x, pt.y);
      if (pt.h < 0.05) pt.h = 0;
      pt.z = pt.h * ppm;
      grid[j * cols + i] = pt;
    }
  }
  const tris = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = grid[j * cols + i];
      const b = grid[j * cols + i + 1];
      const c = grid[(j + 1) * cols + i + 1];
      const d = grid[(j + 1) * cols + i];
      emitBankTri(tris, a, b, c);
      emitBankTri(tris, a, c, d);
    }
  }
  return tris.length >= 3 ? tris : null;
}

/** Drop lifted tiles that have not been drawn for a few seconds. */
function forgetLifted(cache) {
  for (const [img, byImg] of cache.map) {
    for (const [k, e] of byImg) {
      if (cache.frame - e.used > 240) byImg.delete(k);
    }
    if (!byImg.size) cache.map.delete(img);
  }
}
