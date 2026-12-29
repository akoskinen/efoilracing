// Shared by the scripts here: files, the scan as points, nearest neighbours, a similarity fit.
import { existsSync, readFileSync } from 'node:fs';
// The scan's window: Nazaré's, or the one in the work folder's window.json.
export const W0 = existsSync('window.json') ? JSON.parse(readFileSync('window.json')) : { x0: 180, y0: -480, w: 1500, h: 1000, st: 0.5 };
export const f32 = f => {
  const b = readFileSync(f);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
export const u32 = f => {
  const b = readFileSync(f);
  return new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
export function bmp(f) {
  const b = readFileSync(f),
    o = b.readUInt32LE(10),
    w = b.readInt32LE(18),
    hh = b.readInt32LE(22),
    h = Math.abs(hh),
    bp = b.readUInt16LE(28) / 8,
    row = Math.ceil((w * bp) / 4) * 4;
  return {
    w,
    h,
    at: (x, y) => {
      x = Math.max(0, Math.min(w - 1, x | 0));
      y = Math.max(0, Math.min(h - 1, y | 0));
      const p = o + (hh > 0 ? h - 1 - y : y) * row + x * bp;
      return [b[p + 2], b[p + 1], b[p]];
    }
  };
}
// the scan as points, walls filled in
export function scanPoints(k = 'MDS', st = 1) {
  const z = f32(k + '.f32'),
    { x0, y0, w, h, st: s } = W0,
    P = [];
  for (let j = 0; j < h - 1; j += st)
    for (let i = 0; i < w - 1; i += st) {
      const a = z[j * w + i];
      if (!(a > 0.4)) continue;
      P.push([x0 + i * s, y0 + j * s, a]);
      for (const [di, dj] of [
        [st, 0],
        [0, st]
      ]) {
        const b = z[Math.min(h - 1, j + dj) * w + Math.min(w - 1, i + di)],
          n = Math.floor(Math.abs(b - a) / (s * st * 1.2));
        for (let q = 1; q < n; q++) P.push([x0 + (i + (di * q) / n) * s, y0 + (j + (dj * q) / n) * s, a + ((Math.max(b, 0) - a) * q) / n]);
      }
    }
  return P;
}
export function grid(P, c) {
  const m = new Map(),
    k = (a, b, d) => (a + 500) * 4e6 + (b + 1000) * 2000 + d + 500;
  P.forEach((p, i) => {
    const q = k(Math.floor(p[0] / c), Math.floor(p[1] / c), Math.floor(p[2] / c));
    const l = m.get(q);
    l ? l.push(i) : m.set(q, [i]);
  });
  return (x, y, z, R = 1) => {
    let bd = 1e9,
      bi = -1;
    const A = Math.floor(x / c),
      B = Math.floor(y / c),
      C = Math.floor(z / c);
    for (let r = 0; r <= R; r++) {
      for (let a = A - r; a <= A + r; a++)
        for (let b = B - r; b <= B + r; b++)
          for (let d = C - r; d <= C + r; d++) {
            if (Math.max(Math.abs(a - A), Math.abs(b - B), Math.abs(d - C)) !== r) continue;
            const l = m.get(k(a, b, d));
            if (l)
              for (const i of l) {
                const p = P[i],
                  e = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2;
                if (e < bd) {
                  bd = e;
                  bi = i;
                }
              }
          }
      if (bi >= 0 && bd <= (r * c) ** 2) break;
    }
    return [bi, Math.sqrt(bd)];
  };
}
// similarity src->dst (Horn, power iteration on the 4x4)
export function fit(S, D) {
  const n = S.length,
    ms = [0, 0, 0],
    md = [0, 0, 0];
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      ms[k] += S[i][k] / n;
      md[k] += D[i][k] / n;
    }
  const M = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0]
  ];
  let v = 0;
  for (let i = 0; i < n; i++) {
    const a = S[i].map((x, k) => x - ms[k]),
      b = D[i].map((x, k) => x - md[k]);
    for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) M[p][q] += a[p] * b[q];
    v += a[0] ** 2 + a[1] ** 2 + a[2] ** 2;
  }
  const [[a, b, c], [d, e, f], [g, h, i]] = M,
    N = [
      [a + e + i, f - h, g - c, b - d],
      [f - h, a - e - i, b + d, g + c],
      [g - c, b + d, -a + e - i, f + h],
      [b - d, g + c, f + h, -a - e + i]
    ];
  const sh = Math.max(...N.map(r => r.reduce((s, x) => s + Math.abs(x), 0)));
  let q = [1, 0.1, 0.2, 0.3];
  for (let t = 0; t < 3000; t++) {
    const r = N.map((R, k) => R.reduce((s, x, j) => s + x * q[j], 0) + sh * q[k]);
    const l = Math.hypot(...r);
    q = r.map(x => x / l);
  }
  const [w, x, y, z] = q,
    R = [
      [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
      [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
      [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]
    ];
  let num = 0;
  for (let p = 0; p < 3; p++) for (let k = 0; k < 3; k++) num += R[k][p] * M[p][k];
  const s = num / v;
  const t = md.map((m, k) => m - s * (R[k][0] * ms[0] + R[k][1] * ms[1] + R[k][2] * ms[2]));
  return { s, R, t };
}
export const go = ({ s, R, t }, p) => [0, 1, 2].map(k => s * (R[k][0] * p[0] + R[k][1] * p[1] + R[k][2] * p[2]) + t[k]);
