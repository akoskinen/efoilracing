// Bakes a filmed seafront into data/venues/<id>-front.bin (townFront.js).
//
//   node tools/rock/front.mjs tools/rock/menton.mjs <work folder>
//
// Keeps what lies on the scan and inside the part's own area, hangs a skirt
// from every open edge, works out sun and sky per corner, and lists the cells
// of the 3 m ground the models cover.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FRONT_ORIGIN as O, FRONT_STEP_M as STEP } from '../../townFront.js';
import { NEAR_GRID as NG } from '../../townFile.js';
import { SUN_DIR } from '../../chaseAir.js';
import { bmp, f32, grid, scanPoints, u32, W0 } from './lib.mjs';

const { venue, parts } = await import(pathToFileURL(resolve(process.argv[2])));
process.chdir(process.argv[3]);
const { x0, y0, w, h, st } = W0;
const top = f32('MDS.f32');
const nn = grid(scanPoints('MDS', 1), 3);
const cov = new Uint8Array(w * h);
const hAt = (x, y) => {
  const i = Math.round((x - x0) / st);
  const j = Math.round((y - y0) / st);
  return i < 0 || j < 0 || i >= w || j >= h ? -1 : top[j * w + i];
};
const SUN = [SUN_DIR[0], -SUN_DIR[1], SUN_DIR[2]];
const RAYS = [];
for (const [e, wt] of [[10, 0.9], [32, 1], [60, 0.7]]) {
  for (let a = 0; a < 10; a++) {
    const A = (a + e / 40) * Math.PI / 5;
    const E = e * Math.PI / 180;
    RAYS.push([Math.cos(A) * Math.cos(E), Math.sin(A) * Math.cos(E), Math.sin(E), wt]);
  }
}
const clear = (p, d, far) => {
  for (let s = 2; s < far; s *= 1.25) if (hAt(p[0] + d[0] * s, p[1] + d[1] * s) > p[2] + d[2] * s + 0.4) return 0;
  return 1;
};

const bufs = [];
for (const q of parts) {
  const P = f32(`${q.dir}/w.f32`);
  const U = f32(`${q.dir}/u.f32`);
  const I = u32(`${q.dir}/i.u32`);
  const n = P.length / 3;
  const off = new Float32Array(n).fill(-1);
  const dist = i => (off[i] < 0 ? (off[i] = Math.min(99, nn(P[3 * i], P[3 * i + 1], P[3 * i + 2], 3)[1])) : off[i]);
  const at = i => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
  const free = (x, y) => (q.free || []).some(([a, b, r]) => Math.hypot(x - a, y - b) < r);
  // Behind a tower the film shows the far hill, which hangs on its edge.
  const film = q.free ? bmp(`${q.dir}/tex.bmp`) : null;
  const hill = (v, x, y) => {
    const u = [0, 1].map(d => (U[2 * v[0] + d] + U[2 * v[1] + d] + U[2 * v[2] + d]) / 3);
    const [r, g, b] = film.at(u[0] * film.w, (1 - u[1]) * film.h);
    const [cx, cy] = q.free.reduce((a, f) => (Math.hypot(x - f[0], y - f[1]) < Math.hypot(x - a[0], y - a[1]) ? f : a));
    return (g > r - 6 && b < g + 25) || (r < 105 && r - b < 45 && Math.hypot(x - cx, y - cy) > 2.6);
  };
  let keep = [];
  for (let k = 0; k < I.length; k += 3) {
    const v = [I[k], I[k + 1], I[k + 2]];
    const c = [0, 1, 2].map(d => (P[3 * v[0] + d] + P[3 * v[1] + d] + P[3 * v[2] + d]) / 3);
    if (!q.where(...c)) continue;
    const loose = free(c[0], c[1]);
    if (Math.max(...v.map(dist)) > (loose ? 5 : q.tol) || (loose && c[2] > 52 && hill(v, c[0], c[1]))) continue;
    keep.push(...v);
  }
  // Scraps go: pieces under `scrap` triangles, joined across texture seams.
  const key = i => `${Math.round(P[3 * i] * 50)},${Math.round(P[3 * i + 1] * 50)},${Math.round(P[3 * i + 2] * 50)}`;
  const par = new Map();
  const find = a => {
    while (par.get(a) !== a) { par.set(a, par.get(par.get(a))); a = par.get(a); }
    return a;
  };
  const keys = keep.map(key);
  for (const s of keys) par.set(s, s);
  for (let k = 0; k < keys.length; k += 3) { par.set(find(keys[k]), find(keys[k + 1])); par.set(find(keys[k + 1]), find(keys[k + 2])); }
  const many = new Map();
  for (let k = 0; k < keys.length; k += 3) many.set(find(keys[k]), (many.get(find(keys[k])) || 0) + 1);
  keep = keep.filter((_, k) => many.get(find(keys[k - k % 3])) >= (q.scrap || 80));

  for (let k = 0; k < keep.length; k += 3) {
    const T = [0, 1, 2].map(a => at(keep[k + a]));
    const X = T.map(p => (p[0] - x0) / st);
    const Y = T.map(p => (p[1] - y0) / st);
    const A = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
    if (Math.abs(A) < 1e-6) continue;
    for (let y = Math.max(0, Math.ceil(Math.min(...Y))); y <= Math.min(h - 1, Math.max(...Y)); y++) {
      for (let x = Math.max(0, Math.ceil(Math.min(...X))); x <= Math.min(w - 1, Math.max(...X)); x++) {
        const b = ((x - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (y - Y[0])) / A;
        const c = ((X[1] - X[0]) * (y - Y[0]) - (x - X[0]) * (Y[1] - Y[0])) / A;
        if (b >= -0.01 && c >= -0.01 && b + c <= 1.01) cov[y * w + x] = 1;
      }
    }
  }
  const acc = new Map();
  let up = 0;
  for (let k = 0; k < keep.length; k += 3) {
    const [a, b, c] = [0, 1, 2].map(e => at(keep[k + e]));
    const u = b.map((v, i) => v - a[i]);
    const v = c.map((x, i) => x - a[i]);
    const nrm = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    up += nrm[2];
    for (let e = 0; e < 3; e++) {
      const s = key(keep[k + e]);
      const to = acc.get(s) || acc.set(s, [0, 0, 0]).get(s);
      for (let i = 0; i < 3; i++) to[i] += nrm[i];
    }
  }
  const sign = up < 0 ? -1 : 1;
  const id = new Map();
  const pos = [];
  const uv = [];
  const lit = [];
  const names = [];
  const all = RAYS.reduce((s, r) => s + r[2] * r[3], 0);
  const index = keep.map(i => {
    if (id.has(i)) return id.get(i);
    const p = at(i);
    const m = acc.get(key(i));
    const l = Math.hypot(...m) || 1;
    const nrm = m.map(x => sign * x / l);
    const from = p.map((x, k) => x + nrm[k] * 1.2);
    let sky = 0;
    for (const r of RAYS) {
      const d = r[0] * nrm[0] + r[1] * nrm[1] + r[2] * nrm[2];
      if (d > 0) sky += d * r[3] * clear(from, r, 50);
    }
    const face = Math.max(0, SUN[0] * nrm[0] + SUN[1] * nrm[1] + SUN[2] * nrm[2]);
    let s = 0;
    if (face > 0) for (const j of [-0.06, 0, 0.06]) s += clear(from, [SUN[0] + j, SUN[1] + j * 0.4, SUN[2] + j * 0.6], 110) / 3;
    const to = pos.length / 3;
    id.set(i, to);
    pos.push(...p);
    uv.push(U[2 * i], 1 - U[2 * i + 1]);
    lit.push(Math.max(0, nrm[2]), face * s, Math.min(1, sky / all));
    names.push(key(i));
    return to;
  });
  // Every open edge gets a strip down into the ground, so no gap shows below it.
  const edge = new Map();
  for (let k = 0; k < index.length; k += 3) {
    for (let e = 0; e < 3; e++) {
      const a = index[k + e];
      const b = index[k + (e + 1) % 3];
      if (names[a] === names[b]) continue;
      const s = names[a] < names[b] ? `${names[a]}|${names[b]}` : `${names[b]}|${names[a]}`;
      edge.set(s, edge.has(s) ? null : [a, b]);
    }
  }
  for (const e of edge.values()) {
    if (!e) continue;
    const low = e.map(i => {
      pos.push(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2] - (q.skirt || 4));
      uv.push(uv[2 * i], uv[2 * i + 1]);
      lit.push(...lit.slice(3 * i, 3 * i + 3));
      return pos.length / 3 - 1;
    });
    index.push(e[0], e[1], low[1], e[0], low[1], low[0]);
  }
  const nv = pos.length / 3;
  if (nv > 65535) throw new Error('too many corners for a Uint16 index');
  console.log(q.dir, nv, 'corners', index.length / 3, 'triangles');
  const b = Buffer.alloc(8 + nv * 16 + Math.ceil(index.length / 2) * 4);
  b.writeUInt32LE(nv, 0);
  b.writeUInt32LE(index.length, 4);
  for (let i = 0; i < nv; i++) {
    const o = 8 + i * 16;
    for (let k = 0; k < 3; k++) b.writeInt16LE(Math.round((pos[3 * i + k] - O[k]) / STEP), o + 2 * k);
    for (let k = 0; k < 2; k++) b.writeUInt16LE(Math.round(Math.max(0, Math.min(1, uv[2 * i + k])) * 65535), o + 6 + 2 * k);
    for (let k = 0; k < 3; k++) b[o + 10 + k] = Math.round(255 * Math.min(1, lit[3 * i + k]));
  }
  index.forEach((v, i) => b.writeUInt16LE(v, 8 + nv * 16 + 2 * i));
  bufs.push(b);
}

const runs = [];
let on = -1;
let holes = 0;
for (let c = 0; c <= NG.n * NG.n; c++) {
  let hid = 0;
  if (c < NG.n * NG.n) {
    const X = NG.x + c % NG.n * NG.cell;
    const Y = NG.y + Math.floor(c / NG.n) * NG.cell;
    for (let b = 0; b <= 6; b++) for (let a = 0; a <= 6; a++) {
      const i = Math.round((X + a / 2 - x0) / st);
      const j = Math.round((Y + b / 2 - y0) / st);
      if (i >= 0 && j >= 0 && i < w && j < h && cov[j * w + i]) hid++;
    }
  }
  if (hid >= 47) {
    holes++;
    if (on < 0) on = c;
  } else if (on >= 0) {
    runs.push(on, c - on);
    on = -1;
  }
}
console.log('ground cells covered', holes, 'runs', runs.length / 2);
const head = Buffer.alloc(8 + runs.length * 4);
head.writeUInt32LE(bufs.length, 0);
head.writeUInt32LE(runs.length / 2, 4);
runs.forEach((r, i) => head.writeUInt32LE(r, 8 + 4 * i));
writeFileSync(new URL(`../../data/venues/${venue}-front.bin`, import.meta.url), Buffer.concat([head, ...bufs]));
