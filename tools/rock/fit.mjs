// Fits a model onto the laser scan: a similarity from a first guess, then a
// smooth warp, since a model from film alone bends a little.
//
//   cd <work folder>; node .../fit.mjs <model folder> [max east] [min east]
//
// Needs <model>/T.json, the first guess { s, R, t } from three or more places
// found in both (`fit` in lib.mjs), and writes every corner in venue metres.
import { readFileSync, writeFileSync } from 'node:fs';
import { f32, bmp, scanPoints, grid, fit, go } from './lib.mjs';
const D = process.argv[2],
  mxE = +(process.argv[3] || 620),
  mnE = +(process.argv[4] || 0);
const p = f32(D + '/p.f32'),
  u = f32(D + '/u.f32'),
  t = bmp(D + '/tex.bmp'),
  n = p.length / 3;
let T = JSON.parse(readFileSync(D + '/T.json'));
const all = [],
  rock = [];
for (let i = 0; i < n; i++) {
  const c = t.at(u[2 * i] * t.w, (1 - u[2 * i + 1]) * t.h);
  all.push([p[3 * i], -p[3 * i + 2], p[3 * i + 1]]);
  rock.push(!(c[2] >= c[0] - 4 || (c[0] > 150 && c[2] > 135)));
}
const S = scanPoints('MDS', 2).filter(p => p[0] < mxE && p[0] > mnE),
  nn = grid(S, 4);
const R = all.map((_, i) => i).filter(i => rock[i]);
const stat = (l, P) => {
  const e = R.filter((_, k) => k % 5 === 0)
    .map(i => nn(...P[i], 3)[1])
    .map(x => Math.min(x, 99))
    .sort((a, b) => a - b);
  console.log(l, [0.25, 0.5, 0.75, 0.9].map(q => e[Math.floor(q * e.length)].toFixed(2)).join(' '));
};
for (let it = 0; it < 150; it++) {
  const pr = [];
  for (let k = it % 4; k < R.length; k += 4) {
    const q = go(T, all[R[k]]);
    const [j, e] = nn(q[0], q[1], q[2], 2);
    if (j >= 0) pr.push([all[R[k]], S[j], e]);
  }
  pr.sort((a, b) => a[2] - b[2]);
  const K = pr.slice(0, Math.floor(pr.length * 0.8));
  T = fit(
    K.map(x => x[0]),
    K.map(x => x[1])
  );
}
let P = all.map(q => go(T, q));
console.log('scale', T.s.toFixed(2), 'up', T.R[2].map(x => x.toFixed(3)).join(' '));
stat('similarity', P);
// polynomial warp, least squares with ridge
function solve(A, b) {
  const n = A.length;
  for (let i = 0; i < n; i++) {
    let m = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[m][i])) m = j;
    [A[i], A[m]] = [A[m], A[i]];
    [b[i], b[m]] = [b[m], b[i]];
    for (let j = i + 1; j < n; j++) {
      const f = A[j][i] / A[i][i];
      for (let k = i; k < n; k++) A[j][k] -= f * A[i][k];
      for (let k = 0; k < 3; k++) b[j][k] -= f * b[i][k];
    }
  }
  const x = [];
  for (let i = n - 1; i >= 0; i--) {
    x[i] = [0, 1, 2].map(k => {
      let s = b[i][k];
      for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j][k];
      return s / A[i][i];
    });
  }
  return x;
}
const m = [0, 1, 2].map(k => R.reduce((s, i) => s + P[i][k], 0) / R.length);
const base = (q, deg) => {
  const a = (q[0] - m[0]) / 50,
    b = (q[1] - m[1]) / 50,
    c = (q[2] - m[2]) / 50;
  const o = [1, a, b, c];
  if (deg > 1) o.push(a * a, b * b, c * c, a * b, a * c, b * c);
  if (deg > 2) o.push(a * a * a, b * b * b, a * a * b, a * b * b, a * a * c, b * b * c, a * b * c);
  return o;
};
for (const [deg, its, ridge] of [
  [1, 15, 20],
  [2, 25, 20],
  [3, 30, 30]
]) {
  for (let it = 0; it < its; it++) {
    const N = base(P[0], deg).length;
    const A = Array.from({ length: N }, (_, i) => {
        const r = Array(N).fill(0);
        r[i] = i ? ridge : 1;
        return r;
      }),
      b = Array.from({ length: N }, () => [0, 0, 0]);
    for (let k = it % 3; k < R.length; k += 3) {
      const q = P[R[k]];
      const [j, e] = nn(q[0], q[1], q[2], 2);
      if (j < 0 || e > 5) continue;
      const w = 1 / (1 + (e / 1.2) ** 2),
        f = base(q, deg);
      for (let x = 0; x < N; x++) {
        for (let y = 0; y < N; y++) A[x][y] += w * f[x] * f[y];
        for (let d = 0; d < 3; d++) b[x][d] += w * f[x] * (S[j][d] - q[d]);
      }
    }
    const X = solve(A, b);
    P = P.map(q => {
      const f = base(q, deg);
      return q.map((v, d) => v + 0.7 * f.reduce((s, x, i) => s + x * X[i][d], 0));
    });
  }
  stat('warp ' + deg, P);
}
const o = new Float32Array(n * 3);
P.forEach((q, i) => o.set(q, 3 * i));
writeFileSync(D + '/w.f32', Buffer.from(o.buffer));
writeFileSync(D + '/T2.json', JSON.stringify(T));
let lo = [1e9, 1e9, 1e9],
  hi = [-1e9, -1e9, -1e9];
for (const i of R)
  P[i].forEach((v, k) => {
    lo[k] = Math.min(lo[k], v);
    hi[k] = Math.max(hi[k], v);
  });
console.log(
  'rock box',
  lo.map(x => x.toFixed(0)),
  hi.map(x => x.toFixed(0))
);
