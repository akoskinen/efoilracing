////////////////////////////////////////////////////////////
// chaseWaves.js — the water the board pushes around, simulated on the GPU.
//
// A square of water, WAVE_N cells a side and WAVE_CELL_M metres a cell,
// follows the board. Each cell keeps a height, a vertical speed and an
// amount of foam. Every step the surface pulls toward its neighbours (the
// wave equation) and back toward level (a weak spring, which also makes
// long waves slower than short ones, as real water does). Hulls, the mast
// and the rail press the surface down where they are. Moved through the
// water, that pressure leaves a bow wave and a V-shaped wake by itself, and
// the V narrows with speed. Foam is laid behind a hull in the water and
// where a wave gets steep. It spreads a little and fades.
//
// The ground shader reads the square (WAVE_GLSL) and lights the water from
// the slope of each cell: sky reflected off the faces, a sun glint, and the
// foam. The satellite picture stays underneath, so the place still reads.
//
// Runs in the ground renderer's own WebGL context. Needs half-float (or
// float) textures it can render to; without them createWaveSim returns
// null and the ground draws as before.
////////////////////////////////////////////////////////////

import { uniformLoc } from './glLocations.js';

export const WAVE_N = 512;
export const WAVE_CELL_M = 0.15;
// At most this many pressure sources a step: hull, mast, rail and a splash
// for the rider, and the same for the ghost.
export const WAVE_SOURCES = 8;

// The board's reflection reads the water's slope under it from a small
// window, PROBE_N cells a side, around the board: read back once a frame
// as bytes, PROBE_SLOPE_MAX either way, with the same gain the lighting uses.
export const PROBE_N = 48;
export const PROBE_SLOPE_MAX = 0.6;
export const WAVE_SLOPE_GAIN = 2.2;

// Wave speed with no spring. A hull at 3.9 m/s (14 km/h) then leaves a V
// about 23° each side of its track.
const WAVE_C_MS = 1.5;
// The spring back to level. It keeps a pressed-down patch local and makes
// waves disperse.
const WAVE_OMEGA = 4;
// Fraction of a wave's speed kept per second, and foam's half-life.
const WAVE_KEEP_PER_S = 0.9;
const FOAM_HALF_LIFE_S = 2.5;
const SIM_HZ = 60;
const MAX_STEPS_PER_FRAME = 3;
// Cells along each edge that soak waves up instead of bouncing them back.
const SPONGE_CELLS = 24;

const QUAD_VERT = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const STEP_FRAG = `
precision highp float;
uniform sampler2D u_state;
uniform vec2 u_shift;
uniform float u_dt;
uniform float u_c2;
uniform float u_omega2;
uniform float u_keep;
uniform float u_foamKeep;
uniform vec4 u_srcA[${WAVE_SOURCES}];
uniform vec4 u_srcB[${WAVE_SOURCES}];
const float N = ${WAVE_N.toFixed(1)};
const float DX = ${WAVE_CELL_M.toFixed(4)};
vec4 at(vec2 cell) {
  vec2 inside = step(vec2(0.0), cell) * step(cell, vec2(N - 1.0));
  return texture2D(u_state, (cell + 0.5) / N) * inside.x * inside.y;
}
void main() {
  vec2 cell = floor(gl_FragCoord.xy);
  vec2 src = cell + u_shift;
  vec4 s = at(src);
  vec4 n = at(src + vec2(0.0, 1.0));
  vec4 so = at(src - vec2(0.0, 1.0));
  vec4 e = at(src + vec2(1.0, 0.0));
  vec4 w = at(src - vec2(1.0, 0.0));
  float h = s.r;
  float v = s.g;
  float lap = (n.r + so.r + e.r + w.r - 4.0 * h) / (DX * DX);
  float acc = u_c2 * lap - u_omega2 * h;
  float foamIn = 0.0;
  for (int i = 0; i < ${WAVE_SOURCES}; i++) {
    vec4 a = u_srcA[i];
    vec4 b = u_srcB[i];
    if (b.z == 0.0 && b.w == 0.0) continue;
    vec2 d = cell - a.xy;
    float along = d.x * a.z + d.y * a.w;
    float across = -d.x * a.w + d.y * a.z;
    float q = (along * along) / (b.x * b.x) + (across * across) / (b.y * b.y);
    float prof = exp(-2.0 * q);
    acc -= b.z * prof;
    // Whitewash comes off the back half of a hull, across its whole beam.
    foamIn += b.w * exp(-0.6 * q) * smoothstep(0.3, -0.8, along / b.x);
  }
  v = (v + acc * u_dt) * u_keep;
  h += v * u_dt;
  float slope = length(vec2(e.r - w.r, n.r - so.r)) / (2.0 * DX);
  float f = mix(s.b, (n.b + so.b + e.b + w.b) * 0.25, 0.012);
  f = f * u_foamKeep + (foamIn + smoothstep(0.35, 0.7, slope) * 0.6) * u_dt;
  float edge = min(min(cell.x, N - 1.0 - cell.x), min(cell.y, N - 1.0 - cell.y));
  float soak = smoothstep(0.0, ${SPONGE_CELLS.toFixed(1)}, edge);
  v *= mix(0.9, 1.0, soak);
  h *= mix(0.97, 1.0, soak);
  gl_FragColor = vec4(clamp(h, -1.0, 1.0), clamp(v, -4.0, 4.0), clamp(f, 0.0, 1.5), 1.0);
}
`;

/**
 * For the ground shader. Needs `u_eyeZ`-style eye height in `u_waveEyeZ`
 * (world px), and gives `waveShade(colour, delta, z)` where `delta` is the
 * pixel's world-px offset from the eye and `z` its height (land is > 0).
 */
export const WAVE_GLSL = `
uniform sampler2D u_wave;
// xy: the square's corner, world px from the eye. z: world px per cell.
uniform vec3 u_waveRect;
// The square's corner in world cells, wrapped, for the foam's grain.
uniform vec2 u_waveCell;
uniform float u_waveOn;
uniform float u_waveEyeZ;
const float WAVE_N = ${WAVE_N.toFixed(1)};
const float WAVE_DX = ${WAVE_CELL_M.toFixed(4)};
// Slopes are drawn this many times steeper than simulated, so waves a few
// centimetres high still catch the light from a chase camera.
const float WAVE_SLOPE_GAIN = ${WAVE_SLOPE_GAIN.toFixed(2)};
float waveHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float waveNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(waveHash(i), waveHash(i + vec2(1.0, 0.0)), u.x),
             mix(waveHash(i + vec2(0.0, 1.0)), waveHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
vec3 waveSky(vec3 r) {
  return mix(HAZE, ZENITH, pow(smoothstep(0.0, 0.6, max(r.z, 0.0)), 0.6));
}
float waveFresnel(vec3 view, vec3 n) {
  return 0.02 + 0.98 * pow(1.0 - max(dot(-view, n), 0.0), 5.0);
}
/* Slopes in xy, foam in z, 1 in w inside the square. */
vec4 waveAt(vec2 delta) {
  if (u_waveOn < 0.5) return vec4(0.0);
  vec2 cell = (delta - u_waveRect.xy) / u_waveRect.z;
  vec2 uv = cell / WAVE_N;
  if (uv.x <= 0.0 || uv.y <= 0.0 || uv.x >= 1.0 || uv.y >= 1.0) return vec4(0.0);
  vec2 rim = smoothstep(vec2(0.0), vec2(0.12), uv) * smoothstep(vec2(1.0), vec2(0.88), uv);
  float fade = rim.x * rim.y;
  float t = 1.0 / WAVE_N;
  vec4 s = texture2D(u_wave, uv);
  float gx = (texture2D(u_wave, uv + vec2(t, 0.0)).r - texture2D(u_wave, uv - vec2(t, 0.0)).r) / (2.0 * WAVE_DX);
  float gy = (texture2D(u_wave, uv + vec2(0.0, t)).r - texture2D(u_wave, uv - vec2(0.0, t)).r) / (2.0 * WAVE_DX);
  gx *= WAVE_SLOPE_GAIN * fade;
  gy *= WAVE_SLOPE_GAIN * fade;
  // Foam breaks up into lace as it thins.
  vec2 grain = (cell + u_waveCell) * WAVE_DX;
  float lace = waveNoise(grain * 4.3) * 0.6 + waveNoise(grain * 11.7) * 0.4;
  float foam = smoothstep(0.3, 0.95, s.b * (0.3 + lace * 1.1)) * fade;
  return vec4(gx, gy, foam, 1.0);
}
/* The waves over the plain photo, where there is no water mask. */
vec3 waveShade(vec3 c, vec2 delta, float z) {
  if (z > 0.01) return c;
  vec4 wave = waveAt(delta);
  if (wave.w == 0.0) return c;
  float gx = wave.x;
  float gy = wave.y;
  vec3 n = normalize(vec3(-gx, -gy, 1.0));
  vec3 level = vec3(0.0, 0.0, 1.0);
  vec3 view = normalize(vec3(delta, -u_waveEyeZ));
  vec3 r = reflect(view, n);
  vec3 r0 = reflect(view, level);
  // Only the change from flat water: the photo already has its own sheen.
  c += (waveSky(r) * waveFresnel(view, n) - waveSky(r0) * waveFresnel(view, level)) * 0.75;
  float glint = pow(max(dot(r, SUN), 0.0), 220.0) - pow(max(dot(r0, SUN), 0.0), 220.0);
  c += vec3(1.0, 0.97, 0.9) * max(glint, 0.0) * 0.6;
  // Faces toward the sun a touch lighter, so the waves read from above too.
  c += vec3(0.55, 0.65, 0.75) * dot(vec2(-gx, -gy), normalize(SUN.xy)) * 0.18;
  c = mix(c, vec3(0.86, 0.9, 0.92), wave.z * 0.7);
  return max(c, vec3(0.0));
}
`;

const PROBE_FRAG = `
precision highp float;
uniform sampler2D u_state;
uniform vec2 u_corner;
const float N = ${WAVE_N.toFixed(1)};
const float DX = ${WAVE_CELL_M.toFixed(4)};
void main() {
  vec2 uv = (u_corner + floor(gl_FragCoord.xy) + 0.5) / N;
  float t = 1.0 / N;
  float gx = (texture2D(u_state, uv + vec2(t, 0.0)).r - texture2D(u_state, uv - vec2(t, 0.0)).r) / (2.0 * DX);
  float gy = (texture2D(u_state, uv + vec2(0.0, t)).r - texture2D(u_state, uv - vec2(0.0, t)).r) / (2.0 * DX);
  vec2 g = clamp(vec2(gx, gy) * ${WAVE_SLOPE_GAIN.toFixed(2)} / ${PROBE_SLOPE_MAX.toFixed(2)}, -1.0, 1.0);
  gl_FragColor = vec4(g * 0.5 + 0.5, 0.0, 1.0);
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

// A texture the GPU can both render into and filter, or null.
function makeTarget(gl, type) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, WAVE_N, WAVE_N, 0, gl.RGBA, type, null);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  if (!ok) {
    gl.deleteFramebuffer(fb);
    gl.deleteTexture(tex);
    return null;
  }
  return { tex, fb };
}

function pickFormat(gl) {
  const half = gl.getExtension('OES_texture_half_float');
  if (half) {
    gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_half_float_linear');
    const a = makeTarget(gl, half.HALF_FLOAT_OES);
    if (a) return { type: half.HALF_FLOAT_OES, first: a };
  }
  if (gl.getExtension('OES_texture_float')) {
    gl.getExtension('WEBGL_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    const a = makeTarget(gl, gl.FLOAT);
    if (a) return { type: gl.FLOAT, first: a };
  }
  return null;
}

/**
 * The wave square for the ground renderer's context, or null when the GPU
 * cannot hold it. step() once a frame before the ground is drawn; bind()
 * after the ground program is in use.
 */
export function createWaveSim(gl) {
  const fmt = pickFormat(gl);
  if (!fmt) return null;
  const second = makeTarget(gl, fmt.type);
  if (!second) return null;
  const targets = [fmt.first, second];
  let cur = 0;

  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, QUAD_VERT));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, STEP_FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link');
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const u = {};
  for (const name of ['u_state', 'u_shift', 'u_dt', 'u_c2', 'u_omega2', 'u_keep', 'u_foamKeep', 'u_srcA', 'u_srcB']) {
    u[name] = gl.getUniformLocation(prog, name);
  }
  const posLoc = gl.getAttribLocation(prog, 'a_pos');

  // The slope window for the board's reflection: bytes the CPU reads back.
  let probeProg = null;
  let probeTarget = null;
  let probeLoc = null;
  const probeBytes = new Uint8Array(PROBE_N * PROBE_N * 4);
  try {
    probeProg = gl.createProgram();
    gl.attachShader(probeProg, compile(gl, gl.VERTEX_SHADER, QUAD_VERT));
    gl.attachShader(probeProg, compile(gl, gl.FRAGMENT_SHADER, PROBE_FRAG));
    gl.linkProgram(probeProg);
    if (!gl.getProgramParameter(probeProg, gl.LINK_STATUS)) throw new Error('probe link');
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, PROBE_N, PROBE_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (!ok) throw new Error('probe target');
    probeTarget = { tex, fb };
    probeLoc = {
      state: gl.getUniformLocation(probeProg, 'u_state'),
      corner: gl.getUniformLocation(probeProg, 'u_corner'),
      pos: gl.getAttribLocation(probeProg, 'a_pos')
    };
  } catch (err) {
    probeProg = null;
    probeTarget = null;
  }
  const srcA = new Float32Array(WAVE_SOURCES * 4);
  const srcB = new Float32Array(WAVE_SOURCES * 4);

  // The square's corner in world cells (integers), and the cell size in
  // world px it was laid out with.
  let originX = 0;
  let originY = 0;
  let cellPx = 0;
  let carry = 0;
  let live = false;
  let active = false;

  function clear() {
    for (const t of targets) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    live = false;
  }
  clear();

  return {
    /**
     * `input`: { centerX, centerY (world px, the board), ppm, dt (seconds,
     * 0 while paused), sources: [{ x, y (world px), heading (radians),
     * halfLenM, halfBeamM, press (m/s² at the middle), foam (per second) }] }.
     * Pass null to let the water settle and switch the shading off.
     */
    step(input) {
      active = !!input;
      if (!input) {
        if (live) clear();
        return;
      }
      const px = WAVE_CELL_M * input.ppm;
      if (!(px > 0)) return;
      const wantX = Math.round(input.centerX / px) - WAVE_N / 2;
      const wantY = Math.round(input.centerY / px) - WAVE_N / 2;
      if (px !== cellPx || Math.abs(wantX - originX) >= WAVE_N || Math.abs(wantY - originY) >= WAVE_N) {
        cellPx = px;
        originX = wantX;
        originY = wantY;
        clear();
      }
      carry = Math.min(carry + Math.max(0, input.dt || 0), MAX_STEPS_PER_FRAME / SIM_HZ);
      const steps = Math.floor(carry * SIM_HZ + 1e-6);
      if (!steps) return;
      carry -= steps / SIM_HZ;
      let shiftX = wantX - originX;
      let shiftY = wantY - originY;
      originX = wantX;
      originY = wantY;

      srcA.fill(0);
      srcB.fill(0);
      const list = input.sources || [];
      for (let i = 0; i < Math.min(WAVE_SOURCES, list.length); i++) {
        const s = list[i];
        srcA[i * 4] = s.x / px - originX - 0.5;
        srcA[i * 4 + 1] = s.y / px - originY - 0.5;
        srcA[i * 4 + 2] = Math.cos(s.heading);
        srcA[i * 4 + 3] = Math.sin(s.heading);
        srcB[i * 4] = Math.max(0.75, s.halfLenM / WAVE_CELL_M);
        srcB[i * 4 + 1] = Math.max(0.75, s.halfBeamM / WAVE_CELL_M);
        srcB[i * 4 + 2] = s.press || 0;
        srcB[i * 4 + 3] = s.foam || 0;
      }

      const dt = 1 / SIM_HZ;
      gl.useProgram(prog);
      gl.uniform1i(u.u_state, 0);
      gl.uniform1f(u.u_dt, dt);
      gl.uniform1f(u.u_c2, WAVE_C_MS * WAVE_C_MS);
      gl.uniform1f(u.u_omega2, WAVE_OMEGA * WAVE_OMEGA);
      gl.uniform1f(u.u_keep, Math.pow(WAVE_KEEP_PER_S, dt));
      gl.uniform1f(u.u_foamKeep, Math.pow(0.5, dt / FOAM_HALF_LIFE_S));
      gl.uniform4fv(u.u_srcA, srcA);
      gl.uniform4fv(u.u_srcB, srcB);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      gl.viewport(0, 0, WAVE_N, WAVE_N);
      gl.activeTexture(gl.TEXTURE0);
      for (let k = 0; k < steps; k++) {
        const from = targets[cur];
        const to = targets[1 - cur];
        gl.uniform2f(u.u_shift, shiftX, shiftY);
        shiftX = 0;
        shiftY = 0;
        gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
        gl.bindTexture(gl.TEXTURE_2D, from.tex);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        cur = 1 - cur;
      }
      gl.disableVertexAttribArray(posLoc);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      live = true;
    },

    /**
     * The water's slope round world px (x, y): { bytes, x, y (world px of
     * the window's corner), sizePx, n, slopeMax }, or null. Each texel is
     * one cell; red is the slope along world x, green along world y, both
     * mapped from ±slopeMax to 0..255. Read back now, so call it once a
     * frame right after step(), before anything else is queued.
     */
    probe(x, y) {
      if (!probeTarget || !active || !live || !(cellPx > 0)) return null;
      const cx = Math.round(x / cellPx) - originX - PROBE_N / 2;
      const cy = Math.round(y / cellPx) - originY - PROBE_N / 2;
      gl.useProgram(probeProg);
      gl.uniform1i(probeLoc.state, 0);
      gl.uniform2f(probeLoc.corner, cx, cy);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(probeLoc.pos);
      gl.vertexAttribPointer(probeLoc.pos, 2, gl.FLOAT, false, 0, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, probeTarget.fb);
      gl.viewport(0, 0, PROBE_N, PROBE_N);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, targets[cur].tex);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, PROBE_N, PROBE_N, gl.RGBA, gl.UNSIGNED_BYTE, probeBytes);
      gl.disableVertexAttribArray(probeLoc.pos);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return {
        bytes: probeBytes,
        x: (originX + cx) * cellPx,
        y: (originY + cy) * cellPx,
        sizePx: PROBE_N * cellPx,
        n: PROBE_N,
        slopeMax: PROBE_SLOPE_MAX
      };
    },

    /** Set WAVE_GLSL's uniforms on `program` (in use), texture on `unit`. */
    bind(program, unit, eyeX, eyeY, eyeZ) {
      const loc = name => uniformLoc(gl, program, name);
      const on = active && live && cellPx > 0;
      gl.uniform1f(loc('u_waveOn'), on ? 1 : 0);
      if (!on) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, targets[cur].tex);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(loc('u_wave'), unit);
      gl.uniform3f(loc('u_waveRect'), originX * cellPx - eyeX, originY * cellPx - eyeY, cellPx);
      const wrap = v => ((v % 4096) + 4096) % 4096;
      gl.uniform2f(loc('u_waveCell'), wrap(originX), wrap(originY));
      gl.uniform1f(loc('u_waveEyeZ'), eyeZ);
    }
  };
}
