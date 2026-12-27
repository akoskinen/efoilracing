// Makes a seamless picture of rock from tile0.bmp, a square cut from the film: tile.ppm.
// Opposite edges are blended, and what is larger than a third of it is evened out.
import { writeFileSync } from 'node:fs';
import { bmp } from './lib.mjs';
const t = bmp('tile0.bmp'),
  N = 1024,
  B = 0.16; // B: share blended at the edge
const W = t.w,
  S = W * (1 - B);
const im = new Float32Array(N * N * 3);
const at = (x, y, k) => {
  const X = Math.min(W - 1.001, Math.max(0, x)),
    Y = Math.min(t.h - 1.001, Math.max(0, y)),
    i = X | 0,
    j = Y | 0,
    a = X - i,
    b = Y - j;
  return (t.at(i, j)[k] * (1 - a) + t.at(i + 1, j)[k] * a) * (1 - b) + (t.at(i, j + 1)[k] * (1 - a) + t.at(i + 1, j + 1)[k] * a) * b;
};
const sm = x => x * x * (3 - 2 * x);
for (let y = 0; y < N; y++)
  for (let x = 0; x < N; x++)
    for (let k = 0; k < 3; k++) {
      const u = (x / N) * S,
        v = (y / N) * S,
        wx = u < W * B ? 1 - sm(u / (W * B)) : 0,
        wy = v < W * B ? 1 - sm(v / (W * B)) : 0;
      const row = vv => at(u, vv, k) * (1 - wx) + (wx ? at(u + S, vv, k) * wx : 0);
      im[(y * N + x) * 3 + k] = row(v) * (1 - wy) + (wy ? row(v + S) * wy : 0);
    }
// flatten what is larger than a third of the tile, or the repeats show
const G = 32,
  c = N / G;
let lo = new Float32Array(G * G * 3);
const mean = [0, 0, 0];
for (let y = 0; y < N; y++)
  for (let x = 0; x < N; x++)
    for (let k = 0; k < 3; k++) {
      const v = im[(y * N + x) * 3 + k];
      lo[(((y / c) | 0) * G + ((x / c) | 0)) * 3 + k] += v / (c * c);
      mean[k] += v / (N * N);
    }
for (let r = 0; r < 14; r++) {
  const n = new Float32Array(lo.length);
  for (let y = 0; y < G; y++)
    for (let x = 0; x < G; x++)
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (const [a, b] of [
          [0, 0],
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1]
        ])
          s += lo[(((y + b + G) % G) * G + ((x + a + G) % G)) * 3 + k];
        n[(y * G + x) * 3 + k] = s / 5;
      }
  lo = n;
}
const o = Buffer.alloc(N * N * 3);
for (let y = 0; y < N; y++)
  for (let x = 0; x < N; x++)
    for (let k = 0; k < 3; k++) {
      const X = x / c - 0.5,
        Y = y / c - 0.5,
        i = Math.floor(X),
        j = Math.floor(Y),
        a = X - i,
        b = Y - j,
        g = (p, q) => lo[(((q + G) % G) * G + ((p + G) % G)) * 3 + k];
      const l = (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
      o[(y * N + x) * 3 + k] = Math.max(0, Math.min(255, im[(y * N + x) * 3 + k] * (1 + 0.8 * (mean[k] / l - 1))));
    }
writeFileSync('tile.ppm', Buffer.concat([Buffer.from(`P6 ${N} ${N} 255\n`), o]));
console.log(
  'mean',
  mean.map(x => x.toFixed(0))
);
