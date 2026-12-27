// Bakes models fitted by fit.mjs into data/venues/<id>-rock.bin (chaseRock.js).
//
//   node tools/rock/bake.mjs tools/rock/nazare.mjs <work folder>
//
// It keeps what lies on the scan and is rock, not sea or sky, hangs a skirt
// from every open edge, works out sky and sun for each corner, and lists the
// cells of the 3 m ground the rock replaces.
import { writeFileSync } from 'node:fs';
import { f32, u32, bmp, W0, scanPoints, grid } from './lib.mjs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const { venue, parts, under } = await import(pathToFileURL(resolve(process.argv[2])));
process.chdir(process.argv[3]);
const OUT = new URL(`../../data/venues/${venue}-rock.bin`, import.meta.url);
const Z = f32('MDS.f32');
const { x0, y0, w, h, st } = W0;
const H = Float32Array.from(Z, v => (v > 0.4 ? v : -1)),
  cov = new Uint8Array(w * h);
const scan = scanPoints('MDS', 1),
  nn = grid(scan, 3);
const hAt = (x, y) => {
  const i = Math.round((x - x0) / st),
    j = Math.round((y - y0) / st);
  return i < 0 || j < 0 || i >= w || j >= h ? -1 : H[j * w + i];
};
const teal = c => c[1] > c[0] + 7 && c[2] > c[0] + 5,
  seaColour = (c, z, grey) =>
    teal(c) || (c[0] > (z < 9 || !grey ? 112 : 160) && c[2] > c[0] * 0.86) || ((z < 5 || !grey) && c[2] > c[0] + 2 && c[1] > c[0]);
const skyColour = c => teal(c) || (c[0] > 118 && c[2] > c[0] - 2 && c[1] > c[0] - 2);
const made = [],
  RED = [];
for (const q of parts) {
  const P = f32(q.dir + '/w.f32'),
    U = f32(q.dir + '/u.f32'),
    I = u32(q.dir + '/i.u32'),
    t = bmp(q.dir + '/tex.bmp'),
    n = P.length / 3;
  const wet = new Uint8Array(n);
  const near = new Float32Array(n).fill(-1);
  const dist = i => (near[i] < 0 ? (near[i] = Math.min(99, nn(P[3 * i], P[3 * i + 1], P[3 * i + 2], 2)[1])) : near[i]);
  const col = (a, b) => t.at(a * t.w, (1 - b) * t.h);
  const keep = [];
  const inBox = (x, y, z) => (q.boxes || []).some(b => x > b[0] && x < b[1] && y > b[2] && y < b[3] && z > b[4]);
  for (let k = 0; k < I.length; k += 3) {
    const v = [I[k], I[k + 1], I[k + 2]];
    const x = (P[3 * v[0]] + P[3 * v[1]] + P[3 * v[2]]) / 3,
      y = (P[3 * v[0] + 1] + P[3 * v[1] + 1] + P[3 * v[2] + 1]) / 3,
      z = (P[3 * v[0] + 2] + P[3 * v[1] + 2] + P[3 * v[2] + 2]) / 3;
    if (z < -1.5) continue;
    if (!q.where(x, y)) continue;
    let sea = 0,
      sky = 0;
    for (const [a, b, c] of [
      [0.34, 0.33, 0.33],
      [0.7, 0.15, 0.15],
      [0.15, 0.7, 0.15],
      [0.15, 0.15, 0.7]
    ]) {
      const C = col(a * U[2 * v[0]] + b * U[2 * v[1]] + c * U[2 * v[2]], a * U[2 * v[0] + 1] + b * U[2 * v[1] + 1] + c * U[2 * v[2] + 1]);
      if (seaColour(C, z, q.grey)) sea++;
      if (skyColour(C)) sky++;
      if (q.lamp && C[0] > 70 && C[0] > 1.9 * C[1] && Math.hypot(x - q.lamp[0], y - q.lamp[1]) < 7 && z > 44) {
        sky = 9;
        RED.push([x, y, z]);
      }
    }
    if ((z > (q.sky || 99) && sky >= 2) || sky >= 9 || (z > 14 && sky >= 4)) continue;
    const box = inBox(x, y, z);
    const up =
      Math.abs(
        (P[3 * v[1]] - P[3 * v[0]]) * (P[3 * v[2] + 1] - P[3 * v[0] + 1]) - (P[3 * v[2]] - P[3 * v[0]]) * (P[3 * v[1] + 1] - P[3 * v[0] + 1])
      ) /
      Math.hypot(
        (P[3 * v[1]] - P[3 * v[0]]) * (P[3 * v[2] + 1] - P[3 * v[0] + 1]) - (P[3 * v[2]] - P[3 * v[0]]) * (P[3 * v[1] + 1] - P[3 * v[0] + 1]),
        (P[3 * v[1] + 1] - P[3 * v[0] + 1]) * (P[3 * v[2] + 2] - P[3 * v[0] + 2]) -
          (P[3 * v[2] + 1] - P[3 * v[0] + 1]) * (P[3 * v[1] + 2] - P[3 * v[0] + 2]),
        (P[3 * v[1] + 2] - P[3 * v[0] + 2]) * (P[3 * v[2]] - P[3 * v[0]]) - (P[3 * v[2] + 2] - P[3 * v[0] + 2]) * (P[3 * v[1]] - P[3 * v[0]])
      );
    if (z < (q.foam || 14) && (sea >= 1 || (z < 17 && (q.plain || []).some(b => x > b[0] && x < b[1] && y > b[2] && y < b[3])))) {
      if ((!box && Math.max(...v.map(dist)) > 1.7) || (z < 2.5 && up > 0.8)) continue;
      for (const i of v) wet[i] = 1;
    }
    if (!box && Math.max(...v.map(dist)) > (q.tol || 3)) continue;
    keep.push(...v);
  }
  // drop scraps: keep connected pieces of 60 triangles and more
  const par = Int32Array.from({ length: n }, (_, i) => i),
    find = a => {
      while (par[a] !== a) a = par[a] = par[par[a]];
      return a;
    };
  const same = new Map();
  for (let k = 0; k < keep.length; k += 3) {
    for (const [a, b] of [
      [0, 1],
      [1, 2]
    ])
      par[find(keep[k + a])] = find(keep[k + b]);
  }
  for (const i of new Set(keep)) {
    const s = P[3 * i].toFixed(2) + ',' + P[3 * i + 1].toFixed(2) + ',' + P[3 * i + 2].toFixed(2);
    if (same.has(s)) par[find(i)] = find(same.get(s));
    else same.set(s, i);
  }
  const cnt = new Map();
  for (let k = 0; k < keep.length; k += 3) {
    const r = find(keep[k]);
    cnt.set(r, (cnt.get(r) || 0) + 1);
  }
  const K = [];
  for (let k = 0; k < keep.length; k += 3) if (cnt.get(find(keep[k])) >= (q.scrap || 60)) K.push(keep[k], keep[k + 1], keep[k + 2]);
  // top raster for shade and the hole in the ground
  for (let k = 0; k < K.length; k += 3) {
    const T = [0, 1, 2].map(a => [P[3 * K[k + a]], P[3 * K[k + a] + 1], P[3 * K[k + a] + 2]]),
      X = T.map(p => (p[0] - x0) / st),
      Y = T.map(p => (p[1] - y0) / st),
      A = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
    if (Math.abs(A) < 1e-6) continue;
    for (let y = Math.max(0, Math.ceil(Math.min(...Y) - 0.01)); y <= Math.min(h - 1, Math.max(...Y) + 0.01); y++)
      for (let x = Math.max(0, Math.ceil(Math.min(...X) - 0.01)); x <= Math.min(w - 1, Math.max(...X) + 0.01); x++) {
        const b = ((x - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (y - Y[0])) / A,
          c = ((X[1] - X[0]) * (y - Y[0]) - (x - X[0]) * (Y[1] - Y[0])) / A;
        if (b < -0.01 || c < -0.01 || b + c > 1.01) continue;
        const z = (1 - b - c) * T[0][2] + b * T[1][2] + c * T[2][2];
        cov[y * w + x] = 1;
        if (z > H[y * w + x]) H[y * w + x] = z;
      }
  }
  made.push({ q, P, U, K, n, t, wet: Array.from(wet) });
}
for (const m of made)
  for (const c of m.q.copies || []) {
    const [a, b, d, e] = c.from,
      cx = (a + b) / 2,
      cy = (d + e) / 2,
      co = Math.cos(c.turn),
      si = Math.sin(c.turn);
    const id = new Map(),
      P = [...m.P],
      U = [...m.U],
      add = [];
    for (let k = 0; k < m.K.length; k += 3) {
      const v = [m.K[k], m.K[k + 1], m.K[k + 2]];
      if (!v.every(i => m.P[3 * i] > a && m.P[3 * i] < b && m.P[3 * i + 1] > d && m.P[3 * i + 1] < e)) continue;
      for (const i of v) {
        if (!id.has(i)) {
          id.set(i, P.length / 3);
          const x = (m.P[3 * i] - cx) * c.size,
            y = (m.P[3 * i + 1] - cy) * c.size;
          P.push(c.at[0] + x * co - y * si, c.at[1] + x * si + y * co, m.P[3 * i + 2] * c.tall - (c.sink || 0));
          U.push(m.U[2 * i], m.U[2 * i + 1]);
          m.wet.push(m.wet[i]);
        }
        add.push(id.get(i));
      }
    }
    console.log('copy', add.length / 3, 'triangles');
    m.P = P;
    m.U = U;
    m.K = [...m.K, ...add];
  }
const SUN = [0.2624, -0.7209, 0.6414];
const RAYS = [];
for (const [e, wt] of [
  [8, 0.9],
  [28, 1],
  [50, 0.8],
  [75, 0.5]
])
  for (let a = 0; a < 12; a++) {
    const A = ((a + e / 40) * Math.PI) / 6,
      E = (e * Math.PI) / 180;
    RAYS.push([Math.cos(A) * Math.cos(E), Math.sin(A) * Math.cos(E), Math.sin(E), wt]);
  }
const clear = (p, d, far) => {
  for (let s = 1.6; s < far; s *= 1.28) {
    if (hAt(p[0] + d[0] * s, p[1] + d[1] * s) > p[2] + d[2] * s + 0.25) return 0;
  }
  return 1;
};
const O = [450, -230, 50],
  bufs = [];
const out = [];
for (const m of made) {
  const { P, U, K } = m;
  const id = new Map(),
    V = [],
    N = [];
  const ix = K.map(i => {
    if (!id.has(i)) {
      id.set(i, V.length);
      V.push(i);
      N.push([0, 0, 0]);
    }
    return id.get(i);
  });
  // normals shared across texture seams
  const key = i => Math.round(P[3 * i] * 50) + ',' + Math.round(P[3 * i + 1] * 50) + ',' + Math.round(P[3 * i + 2] * 50),
    acc = new Map();
  let flips = 0;
  for (let k = 0; k < K.length; k += 3) {
    const [a, b, c] = [0, 1, 2].map(e => [P[3 * K[k + e]], P[3 * K[k + e] + 1], P[3 * K[k + e] + 2]]);
    const u = b.map((v, i) => v - a[i]),
      v = c.map((x, i) => x - a[i]);
    const nrm = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (let e = 0; e < 3; e++) {
      const s = key(K[k + e]);
      let q = acc.get(s);
      if (!q) acc.set(s, (q = [0, 0, 0]));
      for (let i = 0; i < 3; i++) q[i] += nrm[i];
    }
  }
  let up = 0;
  for (const q of acc.values()) up += q[2];
  const sg = up < 0 ? -1 : 1;
  const pos = [],
    uv = [],
    lit = [],
    film = [];
  const wetAt = new Set(V.filter(i => m.wet[i]).map(key));
  V.forEach(i => {
    const p = [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
    let q = acc.get(key(i));
    const l = Math.hypot(...q) || 1;
    q = q.map(x => (sg * x) / l);
    const from = p.map((x, k) => x + q[k] * 0.9);
    let sky = 0,
      all = 0;
    for (const r of RAYS) {
      const d = r[0] * q[0] + r[1] * q[1] + r[2] * q[2];
      if (d <= 0) continue;
      sky += d * r[3] * clear(from, r, 60);
    }
    for (const r of RAYS) all += r[2] * r[3];
    const ndl = Math.max(0, SUN[0] * q[0] + SUN[1] * q[1] + SUN[2] * q[2]);
    let s = 0;
    if (ndl > 0) for (const j of [-0.05, 0, 0.05]) s += clear(from, [SUN[0] + j, SUN[1] + j * 0.4, SUN[2] + j * 0.6], 130) / 3;
    pos.push(...p);
    uv.push(U[2 * i], 1 - U[2 * i + 1]);
    lit.push(Math.min(1, sky / all), ndl * s);
    film.push(wetAt.has(key(i)) ? 0 : 255);
  });
  // skirts: every open edge gets a strip down, to under the sea or into the hill
  const edge = new Map();
  for (let k = 0; k < ix.length; k += 3)
    for (let e = 0; e < 3; e++) {
      const a = ix[k + e],
        b = ix[k + ((e + 1) % 3)],
        ka = key(V[a]),
        kb = key(V[b]);
      const s = ka < kb ? ka + '|' + kb : kb + '|' + ka;
      if (ka === kb) continue;
      edge.set(s, edge.get(s) ? null : [a, b]);
    }
  let sk = 0;
  for (const e of edge.values()) {
    if (!e) continue;
    const [a, b] = e;
    const put = (i, z, l) => {
      const j = pos.length / 3;
      pos.push(pos[3 * i], pos[3 * i + 1], z);
      uv.push(uv[2 * i], uv[2 * i + 1]);
      lit.push(lit[2 * i] * l, lit[2 * i + 1] * l);
      film.push(0);
      return j;
    };
    const T = [a, b].map(i => put(i, pos[3 * i + 2], 1)),
      lo = [a, b].map(i => put(i, pos[3 * i + 2] < 27 ? -7 : pos[3 * i + 2] - 2.5, 0.8));
    ix.push(T[0], T[1], lo[1], T[0], lo[1], lo[0]);
    sk++;
  }
  const nv = pos.length / 3;
  console.log(m.q.dir, 'vertices', nv, 'triangles', ix.length / 3, 'skirts', sk);
  if (nv > 65535) throw new Error('too many');
  const b = Buffer.alloc(8 + nv * 16 + Math.ceil(ix.length / 2) * 4);
  b.writeUInt32LE(nv, 0);
  b.writeUInt32LE(ix.length, 4);
  for (let i = 0; i < nv; i++) {
    const o = 8 + i * 16;
    for (let k = 0; k < 3; k++) b.writeInt16LE(Math.round((pos[3 * i + k] - O[k]) * 50), o + 2 * k);
    b.writeUInt16LE(Math.round(Math.max(0, Math.min(1, uv[2 * i])) * 65535), o + 6);
    b.writeUInt16LE(Math.round(Math.max(0, Math.min(1, uv[2 * i + 1])) * 65535), o + 8);
    b[o + 10] = Math.round(255 * lit[2 * i]);
    b[o + 11] = Math.round(255 * Math.min(1, lit[2 * i + 1]));
    b[o + 12] = film[i];
  }
  for (let i = 0; i < ix.length; i++) b.writeUInt16LE(ix[i], 8 + nv * 16 + 2 * i);
  bufs.push(b);
}
// cells of the 3 m ground the models replace
const NG = { x: 156, y: -576, cell: 3, n: 400 },
  runs = [],
  gone = new Uint8Array(NG.n * NG.n),
  land = new Uint8Array(NG.n * NG.n);
let on = -1,
  holes = 0;
for (let c = 0; c < NG.n * NG.n; c++) {
  let hole = false;
  if (c < NG.n * NG.n) {
    const X = NG.x + (c % NG.n) * 3,
      Y = NG.y + Math.floor(c / NG.n) * 3;
    let any = 0,
      bad = 0,
      zl = 1e9,
      zh = -1e9;
    for (let a = 0; a <= 6; a++)
      for (let b = 0; b <= 6; b++) {
        const i = Math.round((X + a / 2 - x0) / st),
          j = Math.round((Y + b / 2 - y0) / st);
        if (i < 0 || j < 0 || i >= w || j >= h) {
          bad = 99;
          continue;
        }
        zl = Math.min(zl, Z[j * w + i]);
        zh = Math.max(zh, Z[j * w + i]);
        if (cov[j * w + i]) any++;
        else if (Z[j * w + i] > 0.4) bad++;
      }
    hole = (any > 0 && (bad <= 3 || (zh - Math.max(0, zl) > 6 && bad <= 24))) || under(X + 1.5, Y + 1.5);
    gone[c] = hole ? 1 : 0;
    land[c] = !hole && zh > 0.4 ? 1 : 0;
  }
}
// islands of old ground left standing between the holes go too
const seen = new Uint8Array(NG.n * NG.n);
for (let c = 0; c < gone.length; c++) {
  if (!land[c] || seen[c]) continue;
  const st = [c],
    all = [];
  seen[c] = 1;
  while (st.length) {
    const k = st.pop();
    all.push(k);
    for (const d of [1, -1, NG.n, -NG.n]) {
      const e = k + d;
      if (e >= 0 && e < gone.length && land[e] && !seen[e]) {
        seen[e] = 1;
        st.push(e);
      }
    }
  }
  if (all.length < 120) for (const k of all) gone[k] = 1;
}
for (let c = 0; c <= NG.n * NG.n; c++) {
  const hole = c < NG.n * NG.n && gone[c] === 1;
  if (hole) {
    holes++;
    if (on < 0) on = c;
  } else if (on >= 0) {
    runs.push(on, c - on);
    on = -1;
  }
}
if (RED.length)
  console.log(
    'red lantern at',
    [0, 1, 2].map(k => (RED.reduce((s, p) => s + p[k], 0) / RED.length).toFixed(1)),
    RED.length
  );
console.log('ground cells replaced', holes, 'runs', runs.length / 2);
const head = Buffer.alloc(8 + runs.length * 4);
head.writeUInt32LE(bufs.length, 0);
head.writeUInt32LE(runs.length / 2, 4);
runs.forEach((r, i) => head.writeUInt32LE(r, 8 + 4 * i));
writeFileSync(OUT, Buffer.concat([head, ...bufs]));
