////////////////////////////////////////////////////////////
// chaseGround.js — Esri tiles on the water plane when the camera is tilted.
// Positions are camera-relative so city-scale mercator pixels stay precise.
////////////////////////////////////////////////////////////

import { depthAt, viewDepth } from './chaseCam.js';
import { AIR_GLSL } from './chaseAir.js';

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
varying vec2 v_uv;
varying vec2 v_delta;
void main() {
  vec2 dl = a_delta + u_shift;
  vec3 d = vec3(dl, a_z - u_eyeZ);
  float vx = dot(d, u_r3);
  float vu = dot(d, u_u3);
  float vd = (d.x * u_f.x + d.y * u_f.y) * u_sp - d.z * u_cp;
  float sx = u_view.x * 0.5 + u_focal * vx / vd;
  float sy = u_view.y * 0.5 - u_focal * vu / vd;
  float clipX = (sx / u_view.x) * 2.0 - 1.0;
  float clipY = 1.0 - (sy / u_view.y) * 2.0;
  gl_Position = vec4(clipX * vd, clipY * vd, 0.0, vd);
  v_uv = a_uv;
  v_delta = dl;
}
`;

// The game's dark wash and the haze are applied here, per pixel, so the
// far water fades into exactly the colour the sky has at the horizon.
const FRAG = `
precision highp float;
varying vec2 v_uv;
varying vec2 v_delta;
uniform sampler2D u_tex;
uniform float u_ppm;
uniform float u_dim;
${AIR_GLSL}
void main() {
  vec3 c = texture2D(u_tex, v_uv).rgb;
  c = mix(c, WASH, u_dim);
  c = mix(c, HAZE, hazeAmount(length(v_delta) / u_ppm));
  gl_FragColor = vec4(c, 1.0);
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
uniform vec3 u_eyeM;
uniform float u_time;
${AIR_GLSL}
const float CLOUD_M = 1600.0;
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int k = 0; k < 5; k++) {
    s += a * noise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return s;
}
void main() {
  float vx = gl_FragCoord.x - u_view.x * 0.5;
  float vu = gl_FragCoord.y - u_view.y * 0.5;
  vec3 fwd = vec3(u_f.x * u_sp, u_f.y * u_sp, -u_cp);
  vec3 dir = normalize(u_r3 * vx + u_u3 * vu + fwd * u_focal);
  float up = max(dir.z, 0.0);
  vec3 col = mix(HAZE, ZENITH, pow(smoothstep(0.0, 0.6, up), 0.6));
  if (up > 0.003) {
    float t = max(CLOUD_M - u_eyeM.z, 100.0) / up;
    vec2 q = (u_eyeM.xy + dir.xy * t) / 2200.0 + vec2(u_time * 0.004, u_time * 0.0015);
    float cover = smoothstep(0.52, 0.78, fbm(q));
    float lit = smoothstep(0.45, 0.9, fbm(q * 1.9 + 3.7));
    vec3 cloud = mix(vec3(0.78, 0.81, 0.86), vec3(0.99, 0.99, 1.0), lit);
    // Far clouds sink into the haze along with everything else.
    col = mix(col, cloud, cover * 0.92 * exp(-t / 30000.0));
  }
  gl_FragColor = vec4(col, 1.0);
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
    depth: false,
    premultipliedAlpha: false
  });
  if (!gl) return null;

  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || 'link');
  }

  const sky = gl.createProgram();
  gl.attachShader(sky, compile(gl, gl.VERTEX_SHADER, SKY_VERT));
  gl.attachShader(sky, compile(gl, gl.FRAGMENT_SHADER, SKY_FRAG));
  gl.linkProgram(sky);
  if (!gl.getProgramParameter(sky, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(sky) || 'link');
  }
  const skyBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  function drawSky(camera, air) {
    gl.useProgram(sky);
    const loc = name => gl.getUniformLocation(sky, name);
    gl.uniform3f(loc('u_r3'), camera.r3[0], camera.r3[1], camera.r3[2]);
    gl.uniform3f(loc('u_u3'), camera.u3[0], camera.u3[1], camera.u3[2]);
    gl.uniform2f(loc('u_f'), camera.fx, camera.fy);
    gl.uniform1f(loc('u_sp'), camera.sp);
    gl.uniform1f(loc('u_cp'), camera.cp);
    gl.uniform1f(loc('u_focal'), camera.f);
    gl.uniform2f(loc('u_view'), camera.viewW, camera.viewH);
    gl.uniform3f(loc('u_eyeM'), air.eyeM[0], air.eyeM[1], air.eyeM[2]);
    gl.uniform1f(loc('u_time'), air.time);
    gl.uniform1f(loc('u_hazeThin'), air.thin);
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
    const posLoc = gl.getAttribLocation(sky, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(posLoc);
  }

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

  return {
    /**
     * `air` (optional) draws the sky first and hazes and washes the ground:
     * { ppm, dim, thin, eyeM: [x, y, z] metres, time: seconds }.
     */
    draw(camera, quads, clear, air) {
      const w = canvas.width;
      const h = canvas.height;
      if (!w || !h) return;
      frame++;
      gl.viewport(0, 0, w, h);
      gl.clearColor(clear[0], clear[1], clear[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (air) drawSky(camera, air);
      if (!quads.length) return;

      gl.useProgram(program);
      const loc = name => gl.getUniformLocation(program, name);
      gl.uniform1f(loc('u_eyeZ'), camera.eyeZ);
      gl.uniform2f(loc('u_f'), camera.fx, camera.fy);
      gl.uniform3f(loc('u_r3'), camera.r3[0], camera.r3[1], camera.r3[2]);
      gl.uniform3f(loc('u_u3'), camera.u3[0], camera.u3[1], camera.u3[2]);
      gl.uniform1f(loc('u_sp'), camera.sp);
      gl.uniform1f(loc('u_cp'), camera.cp);
      gl.uniform1f(loc('u_focal'), camera.f);
      gl.uniform2f(loc('u_view'), camera.viewW, camera.viewH);
      gl.uniform1f(loc('u_ppm'), air ? air.ppm : 1);
      gl.uniform1f(loc('u_dim'), air ? air.dim : 0);
      gl.uniform1f(loc('u_hazeThin'), air ? air.thin : 0);
      const shiftLoc = loc('u_shift');
      let shifted = false;

      const posLoc = gl.getAttribLocation(program, 'a_delta');
      const zLoc = gl.getAttribLocation(program, 'a_z');
      const uvLoc = gl.getAttribLocation(program, 'a_uv');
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
      forgetUnused(live);
      forgetStill();
    }
  };
}

/** Split a tile until every corner is in front of the camera. */
export function groundQuads(camera, blits) {
  const out = [];
  const near = 2;
  function push(img, dest, u0, v0, u1, v1, level, behind) {
    const pts = [
      { x: dest.x, y: dest.y, u: u0, v: v0 },
      { x: dest.x + dest.w, y: dest.y, u: u1, v: v0 },
      { x: dest.x + dest.w, y: dest.y + dest.h, u: u1, v: v1 },
      { x: dest.x, y: dest.y + dest.h, u: u0, v: v1 }
    ];
    const depths = pts.map(p => viewDepth(camera, p.x, p.y));
    if (depths.every(d => d > near)) {
      // Backdrop tiles span the sharp view too. Sort them behind so the
      // higher zoom paints over them and only the empty horizon shows through.
      out.push({ img, pts, depth: behind ? 1e9 : Math.min(...depths), behind: !!behind });
      return;
    }
    if (depths.every(d => d <= near) || level >= 6) return;
    const hw = dest.w / 2;
    const hh = dest.h / 2;
    const mu = (u0 + u1) / 2;
    const mv = (v0 + v1) / 2;
    const mx = dest.x + hw;
    const my = dest.y + hh;
    push(img, { x: dest.x, y: dest.y, w: hw, h: hh }, u0, v0, mu, mv, level + 1, behind);
    push(img, { x: mx, y: dest.y, w: hw, h: hh }, mu, v0, u1, mv, level + 1, behind);
    push(img, { x: dest.x, y: my, w: hw, h: hh }, u0, mv, mu, v1, level + 1, behind);
    push(img, { x: mx, y: my, w: hw, h: hh }, mu, mv, u1, v1, level + 1, behind);
  }
  for (const b of blits) push(b.img, b.dest, b.u0, b.v0, b.u1, b.v1, 0, !!b.behind);
  out.sort((a, b) => b.depth - a.depth);
  return out;
}

function mixFront(a, b, near) {
  const t = (near - a.d) / ((b.d - a.d) || 1);
  const p = a.p;
  const q = b.p;
  return {
    x: p.x + (q.x - p.x) * t,
    y: p.y + (q.y - p.y) * t,
    z: (p.z || 0) + ((q.z || 0) - (p.z || 0)) * t,
    u: p.u + (q.u - p.u) * t,
    v: p.v + (q.v - p.v) * t
  };
}

/** Keep the part of a triangle that sits in front of the camera. */
function emitClipped(camera, soup, a, b, c) {
  const near = 1.5;
  const src = [a, b, c].map(p => ({ p, d: depthAt(camera, p.x, p.y, p.z || 0) }));
  if (src.every(s => s.d <= near)) return;
  let poly;
  if (src.every(s => s.d > near)) poly = [a, b, c];
  else {
    poly = [];
    for (let i = 0; i < src.length; i++) {
      const s = src[i];
      const t = src[(i + 1) % src.length];
      const sin = s.d > near;
      const tin = t.d > near;
      if (sin && tin) poly.push(t.p);
      else if (sin && !tin) poly.push(mixFront(s, t, near));
      else if (!sin && tin) {
        poly.push(mixFront(s, t, near));
        poly.push(t.p);
      }
    }
  }
  for (let i = 1; i < poly.length - 1; i++) soup.push(poly[0], poly[i], poly[i + 1]);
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
function emitBankTri(camera, soup, a, b, c, clip) {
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
    for (let i = 1; i < poly.length - 1; i++) {
      if (clip) emitClipped(camera, soup, poly[0], poly[i], poly[i + 1]);
      else soup.push(poly[0], poly[i], poly[i + 1]);
    }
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
 * a phone. Make a new one when the land field or the course changes.
 */
export function createLiftCache() {
  return { frame: 0, map: new Map() };
}

function liftKey(q, ppm) {
  const p = q.pts;
  let k = `${q.behind ? 1 : 0}|${ppm.toFixed(5)}`;
  for (let i = 0; i < 4; i++) {
    k += `|${p[i].x.toFixed(2)},${p[i].y.toFixed(2)},${p[i].u.toFixed(5)},${p[i].v.toFixed(5)}`;
  }
  return k;
}

/**
 * Break in-front tiles into a few-metre grid and lift the land side.
 * `heightAt(x, y)` is metres above the water at a world pixel.
 * Water samples stay at 0, so the sea in the photo stays flat.
 * With `cache` (createLiftCache) each tile is lifted once; tiles that need
 * no clipping come back with `still: true` and the same `pts` array every
 * frame, which the ground renderer keeps on the GPU.
 */
export function liftGroundQuads(camera, quads, ppm, heightAt, cache) {
  if (!camera || !heightAt || !(ppm > 0)) return quads;
  const out = [];
  if (cache) cache.frame++;
  for (const q of quads) {
    const p = q.pts;
    if (!p || p.length !== 4) {
      out.push(q);
      continue;
    }
    const clip = !q.behind && q.depth < 500;
    let byImg = null;
    let key = null;
    if (cache) {
      byImg = cache.map.get(q.img);
      if (!byImg) {
        byImg = new Map();
        cache.map.set(q.img, byImg);
      }
      key = liftKey(q, ppm);
      const hit = byImg.get(key);
      if (hit) {
        hit.used = cache.frame;
        if (!hit.tris) out.push(q);
        else if (!clip) out.push({ img: q.img, pts: hit.tris, depth: q.depth, soup: true, behind: q.behind, still: true });
        else {
          const soup = [];
          for (let i = 0; i < hit.tris.length; i += 3) {
            emitClipped(camera, soup, hit.tris[i], hit.tris[i + 1], hit.tris[i + 2]);
          }
          if (soup.length >= 3) out.push({ img: q.img, pts: soup, depth: q.depth, soup: true, behind: q.behind });
        }
        continue;
      }
    }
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
    if (!hit) {
      if (byImg) byImg.set(key, { tris: null, used: cache.frame });
      out.push(q);
      continue;
    }
    // A cliff needs the fine grid even on a distant tile, or the face
    // becomes one ramp. Flat land keeps the coarser backdrop.
    const steep = hi - lo > 18;
    const stepM = (q.behind && !steep) ? 16 : 4;
    const capN = q.behind ? (steep ? 20 : 12) : (steep ? 36 : 28);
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
    // Unclipped triangles go in the cache; the clip against the near plane
    // depends on the camera and runs every frame for the close tiles only.
    const tris = [];
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = grid[j * cols + i];
        const b = grid[j * cols + i + 1];
        const c = grid[(j + 1) * cols + i + 1];
        const d = grid[(j + 1) * cols + i];
        emitBankTri(camera, tris, a, b, c, false);
        emitBankTri(camera, tris, a, c, d, false);
      }
    }
    if (byImg) byImg.set(key, { tris: tris.length >= 3 ? tris : null, used: cache.frame });
    let soup = tris;
    if (clip) {
      soup = [];
      for (let i = 0; i < tris.length; i += 3) emitClipped(camera, soup, tris[i], tris[i + 1], tris[i + 2]);
    }
    if (soup.length >= 3) {
      out.push({ img: q.img, pts: soup, depth: q.depth, soup: true, behind: q.behind, still: !!byImg && !clip });
    }
  }
  if (cache && cache.frame % 120 === 0) forgetLifted(cache);
  return out;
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
