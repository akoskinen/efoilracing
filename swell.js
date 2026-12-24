////////////////////////////////////////////////////////////
// swell.js — swell rolling in from the open sea.
//
// The water maps (waterMask.js) know every coast, pier and breakwater, so
// they also know where the sea can reach. Straight sight lines are swept
// over the maps from the directions the swell comes from; a cell gets the
// share of them that arrive. Behind a breakwater nothing does, round its
// end a little, and a lake gets no swell at all.
//
// The swell is a handful of long waves with slightly different headings and
// lengths, so they arrive in sets. One sum gives its height and slope, here
// for the ride (heightAt, slopeAt) and in SWELL_GLSL for the graphics chip.
// Keep the two the same.
//
// Close to the eye the water really is lifted: a fan of triangles round the
// eye, drawn far to near over the flat tiles (createSwellMesh). Everything
// else on the water asks the camera, whose `sea` is this height
// (chaseCam.js).
////////////////////////////////////////////////////////////

import { uniformLoc, attribLoc } from './glLocations.js';

const G = 9.81;
const TAU = Math.PI * 2;
export const SWELL_DEFAULT = { heightM: 1.2, periodS: 5.6 };
// Each wave: length as a share of the main one, heading off the swell's in
// degrees, share of the height, where it starts.
const WAVES = [
  [1.05, 0, 0.5, 0.3],
  [0.82, 9, 0.26, 2.1],
  [1.3, -7, 0.2, 4.4],
  [0.56, -17, 0.13, 1.2],
  [0.4, 21, 0.07, 5.3]
];
export const SWELL_WAVES = WAVES.length;
// Crests a little sharper than the troughs.
const SHARP = 0.18;
// Sight lines this far either side of the swell's heading still bring some.
const SPREAD_DEG = 18;
const SPREAD = [-45, -36, -27, -18, -9, 0, 9, 18, 27, 36, 45];
// The swell lies down over the last metres to the shore.
const SHORE_FROM_M = 3;
const SHORE_TO_M = 38;
// A high swell needs longer for it, this many of its heights.
const SHORE_TO_HEIGHTS = 14;
const GRID_N = 512;
// The lifted water reaches this far from the eye, flat again by the end.
export const SWELL_REACH_M = 650;
const REACH_FLAT_M = 430;
// A view from this high no longer needs the water lifted.
export const SWELL_EYE_M = [90, 160];

const clamp01 = v => Math.max(0, Math.min(1, v));
const smooth = (lo, hi, v) => {
  const t = clamp01((v - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};

/** Unit step the way a swell from `fromDeg` (compass) travels: x east, y south. */
export function travelDir(fromDeg) {
  const a = fromDeg * Math.PI / 180;
  return { x: -Math.sin(a), y: Math.cos(a) };
}

/**
 * How much of a swell is left this far from the shore. The nearer, the lower it
 * can be, but a higher swell is never the lower one at the same spot.
 */
export function shoreShare(heightM, shoreM) {
  const t = clamp01(shoreM / (SHORE_TO_HEIGHTS * heightM));
  return smooth(SHORE_FROM_M, SHORE_TO_M, shoreM) * t * (2 - t);
}

/** The swell on a usual day, by how wide the sea is open. A narrow opening lets less in. */
export const usualSwell = openDeg => SWELL_DEFAULT.heightM * Math.min(1, 0.4 + openDeg / 150);

/** The period of a wind sea this high: it grows with the root of the height, so a high one is long, not steep. */
export const swellPeriod = heightM => SWELL_DEFAULT.periodS * Math.sqrt(Math.max(1, heightM / SWELL_DEFAULT.heightM));

/** The waves of a swell. Lengths and speeds are those of deep water. */
export function swellWaves({ fromDeg, heightM = SWELL_DEFAULT.heightM, periodS = swellPeriod(heightM) }) {
  const mainM = G * periodS * periodS / TAU;
  // Significant height is four times the surface's standard deviation.
  const share = Math.sqrt(WAVES.reduce((s, w) => s + w[2] * w[2] / 2, 0));
  const amp = heightM / 4 / share;
  return WAVES.map(([len, off, part, at]) => {
    const k = TAU / (mainM * len);
    const d = travelDir(fromDeg + off);
    return { kx: d.x * k, ky: d.y * k, k, w: Math.sqrt(G * k), a: amp * part, at };
  });
}

/** Height (m) and slope of the full swell at a point in metres and a time. */
export function swellAt(waves, x, y, t, out = {}) {
  let h = 0;
  let sx = 0;
  let sy = 0;
  for (const w of waves) {
    const p = w.kx * x + w.ky * y - w.w * t + w.at;
    const c = Math.cos(p);
    const s = Math.sin(p);
    h += w.a * (c + SHARP * (2 * c * c - 1));
    const d = -w.a * (s + SHARP * 4 * s * c);
    sx += d * w.kx;
    sy += d * w.ky;
  }
  out.h = h;
  out.sx = sx;
  out.sy = sy;
  return out;
}

/**
 * One sweep of parallel sight lines over a wet/dry grid: 1 where open water
 * lies all the way back to the edge. `edge(x, y)` is what comes in there.
 */
export function sweep(wet, n, dir, edge, out = new Float32Array(n * n)) {
  const alongY = Math.abs(dir.y) >= Math.abs(dir.x);
  const main = alongY ? dir.y : dir.x;
  const step = main > 0 ? 1 : -1;
  const slip = (alongY ? dir.x : dir.y) / Math.abs(main);
  const at = alongY ? (i, j) => i * n + j : (i, j) => j * n + i;
  for (let r = 0; r < n; r++) {
    const i = step > 0 ? r : n - 1 - r;
    for (let j = 0; j < n; j++) {
      const c = at(i, j);
      if (!wet[c]) { out[c] = 0; continue; }
      const from = j - slip;
      if (r === 0 || from < 0 || from > n - 1) {
        out[c] = alongY ? edge(j, i) : edge(i, j);
        continue;
      }
      const j0 = Math.floor(from);
      const u = from - j0;
      const a = out[at(i - step, j0)];
      out[c] = u > 0 ? a + (out[at(i - step, Math.min(n - 1, j0 + 1))] - a) * u : a;
    }
  }
  return out;
}

/** A map's shore distances (metres) on a GRID_N grid, the driest cell of each block. */
function shoreGrid(m) {
  const n = m.win.n;
  const f = Math.max(1, Math.round(n / GRID_N));
  const g = Math.floor(n / f);
  const out = new Float32Array(g * g);
  for (let y = 0; y < g; y++) {
    for (let x = 0; x < g; x++) {
      let lo = 255;
      for (let b = 0; b < f; b++) for (let a = 0; a < f; a++) lo = Math.min(lo, m.bytes[(y * f + b) * n + x * f + a]);
      out[y * g + x] = (lo - 128) * m.stepM;
    }
  }
  return { n: g, shore: out, win: m.win };
}

/**
 * Where the open sea is seen from round the middle of the far map: the
 * middle of the widest open range of headings, and how wide it is.
 */
export function openSea(far) {
  const { n, win } = far;
  const cellM = win.cellM * win.n / n;
  const mid = n / 2;
  const reach = Math.floor(n * 0.45);
  const span = Math.round(900 / cellM);
  const count = new Array(36).fill(0);
  let best = 0;
  for (let oy = -span; oy <= span; oy += 6) {
    for (let ox = -span; ox <= span; ox += 6) {
      const x0 = mid + ox;
      const y0 = mid + oy;
      if (!(far.shore[Math.floor(y0) * n + Math.floor(x0)] > 0)) continue;
      const seen = [];
      for (let d = 0; d < 36; d++) {
        const dir = travelDir(d * 10);
        let open = true;
        for (let r = 1; r < reach; r++) {
          const x = Math.floor(x0 - dir.x * r);
          const y = Math.floor(y0 - dir.y * r);
          if (x < 0 || y < 0 || x >= n || y >= n) break;
          if (!(far.shore[y * n + x] > 0)) { open = false; break; }
        }
        if (open) seen.push(d);
      }
      if (seen.length > best) {
        best = seen.length;
        count.fill(0);
        for (const d of seen) count[d] = 1;
      }
    }
  }
  if (!best) return null;
  if (best === 36) return { fromDeg: 180, openDeg: 360 };
  let run = { at: 0, len: 0 };
  for (let s = 0; s < 36; s++) {
    let len = 0;
    while (len < 36 && count[(s + len) % 36]) len++;
    if (len > run.len) run = { at: s, len };
  }
  return { fromDeg: (run.at + (run.len - 1) / 2) * 10 % 360, openDeg: run.len * 10 };
}

/**
 * The swell of a place from its water maps: { waves, near, far } with the
 * share of the height that arrives, a byte a cell. Null where no sea is
 * near. Maps are { bytes, win, stepM }. `pause` lets the page breathe.
 */
export async function buildSwell(nearMap, farMap, wish = {}, pause = async () => {}) {
  const near = shoreGrid(nearMap);
  const far = shoreGrid(farMap);
  await pause();
  const sea = openSea(far);
  if (!sea || (sea.openDeg < 30 && wish.fromDeg == null)) return null;
  const fromDeg = wish.fromDeg ?? sea.fromDeg;
  const heightM = wish.heightM ?? usualSwell(sea.openDeg);
  if (!(heightM > 0)) return null;
  const grids = [far, near];
  for (const g of grids) {
    g.wet = Uint8Array.from(g.shore, v => v > 0 ? 1 : 0);
    g.sum = new Float32Array(g.n * g.n);
  }
  // From a near cell to the far grid.
  const k = near.win.size / near.n / far.win.size * far.n;
  const ox = (near.win.x - far.win.x) / far.win.size * far.n;
  const oy = (near.win.y - far.win.y) / far.win.size * far.n;
  const farRun = new Float32Array(far.n * far.n);
  const nearRun = new Float32Array(near.n * near.n);
  let all = 0;
  for (const off of SPREAD) {
    const weight = Math.exp(-off * off / (2 * SPREAD_DEG * SPREAD_DEG));
    all += weight;
    const dir = travelDir(fromDeg + off);
    sweep(far.wet, far.n, dir, () => 1, farRun);
    await pause();
    sweep(near.wet, near.n, dir, (x, y) => {
      const fx = Math.max(0, Math.min(far.n - 1, Math.floor(ox + (x + 0.5) * k)));
      const fy = Math.max(0, Math.min(far.n - 1, Math.floor(oy + (y + 0.5) * k)));
      return farRun[fy * far.n + fx];
    }, nearRun);
    for (let i = 0; i < farRun.length; i++) far.sum[i] += farRun[i] * weight;
    for (let i = 0; i < nearRun.length; i++) near.sum[i] += nearRun[i] * weight;
    await pause();
  }
  const finish = g => ({
    n: g.n,
    win: g.win,
    bytes: Uint8Array.from(g.sum, (v, i) => {
      // Energy adds up, so height is its square root.
      const share = Math.sqrt(v / all) * shoreShare(heightM, g.shore[i]);
      return share * heightM < 0.036 ? 0 : Math.round(share * 255);
    })
  });
  return { fromDeg, heightM, openDeg: sea.openDeg, waves: swellWaves({ fromDeg, heightM, periodS: wish.periodS }), near: finish(near), far: finish(far) };
}

function sampleMap(m, u, v) {
  const { n, bytes } = m;
  const x = Math.max(0, Math.min(n - 1, u * n - 0.5));
  const y = Math.max(0, Math.min(n - 1, v * n - 0.5));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(n - 1, x0 + 1);
  const y1 = Math.min(n - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const a = bytes[y0 * n + x0] * (1 - fx) + bytes[y0 * n + x1] * fx;
  const b = bytes[y1 * n + x0] * (1 - fx) + bytes[y1 * n + x1] * fx;
  return (a * (1 - fy) + b * fy) / 255;
}

/**
 * A built swell laid on one course. `toWorld` turns 0..1 mercator into world
 * px and `ppm` is world px a metre. shareAt, heightAt and slopeAt take world px.
 */
export function placeSwell(built, toWorld, ppm) {
  const rect = win => {
    const a = toWorld(win.x, win.y);
    const b = toWorld(win.x + win.size, win.y);
    return { x: a.x, y: a.y, size: b.x - a.x };
  };
  const nearRect = rect(built.near.win);
  const farRect = rect(built.far.win);
  const tmp = {};
  const s = {
    built, ppm, nearRect, farRect,
    waves: built.waves,
    shareAt(x, y) {
      const u = (x - nearRect.x) / nearRect.size;
      const v = (y - nearRect.y) / nearRect.size;
      const inside = smooth(0, 0.03, Math.min(u, v, 1 - u, 1 - v));
      const near = inside > 0 ? sampleMap(built.near, u, v) : 0;
      if (inside >= 1) return near;
      const p = (x - farRect.x) / farRect.size;
      const q = (y - farRect.y) / farRect.size;
      const far = sampleMap(built.far, p, q);
      return far + (near - far) * inside;
    },
    /** Metres above the still water. */
    heightAt(x, y, time) {
      const share = s.shareAt(x, y);
      return share > 0 ? share * swellAt(s.waves, x / ppm, y / ppm, time, tmp).h : 0;
    },
    /** How steeply the water rises along a heading, metres a metre. */
    slopeAlong(x, y, heading, time) {
      const share = s.shareAt(x, y);
      if (!(share > 0)) return 0;
      swellAt(s.waves, x / ppm, y / ppm, time, tmp);
      return share * (tmp.sx * Math.cos(heading) + tmp.sy * Math.sin(heading));
    }
  };
  return s;
}

/** How much of the lift is left `distM` from the eye. */
export const reachFade = distM => 1 - smooth(REACH_FLAT_M, SWELL_REACH_M, distM);

/** Push down (or up) a slope, in km/h a second along the heading. */
export const slopePush = slope => -G * slope * 3.6;

const f = v => v.toFixed(4);

/**
 * For vertex and fragment shaders. Needs `u_ppm`. `swellLift(delta)` is the
 * drawn height in metres; `swellSlope(delta, footM, lost)` the slope, with
 * waves shorter than a pixel's footprint blurred into `lost`.
 */
export const SWELL_GLSL = `
uniform float u_swellOn;   // how much of it is there, 0 none
uniform float u_swellUp;   // how much of the height is really lifted
uniform sampler2D u_swellNear;
uniform sampler2D u_swellFar;
uniform vec3 u_swellNearRect;
uniform vec3 u_swellFarRect;
uniform vec4 u_swellWave[${SWELL_WAVES}]; // kx, ky a metre, phase at the eye, height
float swellShare(vec2 delta) {
  if (u_swellOn <= 0.0) return 0.0;
  vec2 b = (delta - u_swellNearRect.xy) / u_swellNearRect.z;
  vec2 edge = min(b, 1.0 - b);
  float inside = smoothstep(0.0, 0.03, min(edge.x, edge.y));
  float far = texture2D(u_swellFar, (delta - u_swellFarRect.xy) / u_swellFarRect.z).r;
  return mix(far, texture2D(u_swellNear, b).r, inside);
}
float swellHeight(vec2 m) {
  float h = 0.0;
  for (int i = 0; i < ${SWELL_WAVES}; i++) {
    float c = cos(dot(u_swellWave[i].xy, m) + u_swellWave[i].z);
    h += u_swellWave[i].w * (c + ${f(SHARP)} * (2.0 * c * c - 1.0));
  }
  return h;
}
float swellLift(vec2 delta) {
  if (u_swellUp <= 0.0) return 0.0;
  vec2 m = delta / u_ppm;
  float reach = 1.0 - smoothstep(${f(REACH_FLAT_M)}, ${f(SWELL_REACH_M)}, length(m));
  if (reach <= 0.0) return 0.0;
  return swellShare(delta) * swellHeight(m) * u_swellUp * reach;
}
vec2 swellSlope(vec2 m, float footM, out float lost) {
  vec2 g = vec2(0.0);
  lost = 0.0;
  for (int i = 0; i < ${SWELL_WAVES}; i++) {
    vec2 k = u_swellWave[i].xy;
    float p = dot(k, m) + u_swellWave[i].z;
    float s = sin(p);
    float blur = length(k) * footM;
    float keep = exp(-0.25 * blur * blur);
    g -= u_swellWave[i].w * k * (s + ${f(SHARP * 4)} * s * cos(p)) * keep;
    lost += 0.5 * u_swellWave[i].w * u_swellWave[i].w * dot(k, k) * (1.0 - keep * keep);
  }
  return g;
}
`;

const RINGS = 176;
const SPOKES = 72;

/** The swell's textures, uniforms and fan of water in the ground renderer's context. */
export function createSwellGpu(gl) {
  // The lift reads the maps in the vertex shader. Without that the swell is
  // only shaded.
  const canLift = gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) >= 2;
  let held = null;
  let near = null;
  let far = null;
  let blank = null;
  const wave = new Float32Array(SWELL_WAVES * 4);

  function mapTexture(m) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, m.n, m.n, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, m.bytes);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  let fan = null;
  function makeFan() {
    const grid = new Float32Array((RINGS + 1) * (SPOKES + 1) * 2);
    let o = 0;
    for (let r = 0; r <= RINGS; r++) {
      // Far to near, evenly in the logarithm, and the last ring is the point
      // under the eye.
      const m = r === RINGS ? 0 : SWELL_REACH_M * Math.pow(0.8 / SWELL_REACH_M, r / (RINGS - 1));
      for (let s = 0; s <= SPOKES; s++) {
        grid[o++] = s / SPOKES * 2 - 1;
        grid[o++] = m;
      }
    }
    const index = new Uint16Array(RINGS * SPOKES * 6);
    o = 0;
    for (let r = 0; r < RINGS; r++) {
      for (let s = 0; s < SPOKES; s++) {
        const a = r * (SPOKES + 1) + s;
        const b = a + SPOKES + 1;
        index[o++] = a; index[o++] = a + 1; index[o++] = b;
        index[o++] = b; index[o++] = a + 1; index[o++] = b + 1;
      }
    }
    fan = { grid: gl.createBuffer(), index: gl.createBuffer(), count: index.length };
    gl.bindBuffer(gl.ARRAY_BUFFER, fan.grid);
    gl.bufferData(gl.ARRAY_BUFFER, grid, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, fan.index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  }

  return {
    canLift,
    /**
     * Set SWELL_GLSL's uniforms on `program` (in use), textures on `unit` and
     * the next. `sea`: { swell (placeSwell), time, amount, up }, or null for none.
     */
    bind(program, unit, sea, camera) {
      const loc = name => uniformLoc(gl, program, name);
      const on = !!sea;
      gl.uniform1f(loc('u_swellOn'), on ? sea.amount : 0);
      gl.uniform1f(loc('u_swellUp'), on && canLift ? sea.up : 0);
      if (!blank) blank = mapTexture({ n: 1, bytes: new Uint8Array(1) });
      if (on && held !== sea.swell.built) {
        if (near) gl.deleteTexture(near);
        if (far) gl.deleteTexture(far);
        near = mapTexture(sea.swell.built.near);
        far = mapTexture(sea.swell.built.far);
        held = sea.swell.built;
      }
      [['u_swellNear', near], ['u_swellFar', far]].forEach(([name, tex], i) => {
        gl.activeTexture(gl.TEXTURE0 + unit + i);
        gl.bindTexture(gl.TEXTURE_2D, on ? tex : blank);
        gl.uniform1i(loc(name), unit + i);
      });
      gl.activeTexture(gl.TEXTURE0);
      if (!on) return;
      const s = sea.swell;
      const rect = (name, r) => gl.uniform3f(loc(name), r.x - camera.eyeX, r.y - camera.eyeY, r.size);
      rect('u_swellNearRect', s.nearRect);
      rect('u_swellFarRect', s.farRect);
      const ex = camera.eyeX / s.ppm;
      const ey = camera.eyeY / s.ppm;
      s.waves.forEach((w, i) => {
        wave[i * 4] = w.kx;
        wave[i * 4 + 1] = w.ky;
        wave[i * 4 + 2] = (w.kx * ex + w.ky * ey - w.w * sea.time + w.at) % TAU;
        wave[i * 4 + 3] = w.a;
      });
      gl.uniform4fv(loc('u_swellWave'), wave);
    },
    /** Draw the fan with `program`, its a_fan set to spoke (-1..1) and metres. */
    drawFan(program, camera) {
      if (!fan) makeFan();
      // Half the angle the view covers on the water, seen from above.
      const tx = camera.viewW / 2 / camera.f;
      const ty = camera.viewH / 2 / camera.f;
      let half = 0;
      for (const sx of [-tx, tx]) {
        for (const sy of [-ty, ty]) {
          const x = camera.fx * camera.sp + camera.r3[0] * sx + camera.u3[0] * sy;
          const y = camera.fy * camera.sp + camera.r3[1] * sx + camera.u3[1] * sy;
          const ahead = x * camera.fx + y * camera.fy;
          half = ahead > 0.12 ? Math.max(half, Math.abs(Math.atan2(x * camera.rx + y * camera.ry, ahead))) : Math.PI;
          if (half === Math.PI) break;
        }
        if (half === Math.PI) break;
      }
      gl.uniform1f(uniformLoc(gl, program, 'u_fanHalf'), Math.min(Math.PI, half + 0.08));
      const at = attribLoc(gl, program, 'a_fan');
      gl.bindBuffer(gl.ARRAY_BUFFER, fan.grid);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, fan.index);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
      gl.drawElements(gl.TRIANGLES, fan.count, gl.UNSIGNED_SHORT, 0);
      gl.disableVertexAttribArray(at);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    }
  };
}
