////////////////////////////////////////////////////////////
// mastArt.mjs — clean up the scan's own picture, which the mast, motor and wings use.
//
//   node tools/mastArt.mjs scan.glb foil.jpg     (macOS: it calls sips)
//   node tools/fixFoil.mjs scan.glb '' foil.jpg
//
// - The scan has the small white label on the mast's trailing edge to starboard
//   but on its leading edge to port. On the real mast both are on the trailing
//   edge (Antti, 26 December 2026), so the starboard one is copied over and
//   turned round, which keeps it readable, and the other is painted out.
// - Specks of the old turquoise board along the mast's edges go black.
////////////////////////////////////////////////////////////

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [, , scan, out] = process.argv;
if (!scan || !out) throw new Error('give the scanned board and the picture to write');
const file = fs.readFileSync(scan);
const jsonLen = file.readUInt32LE(12);
const json = JSON.parse(file.subarray(20, 20 + jsonLen));
const bin = file.subarray(28 + jsonLen);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mast-'));
const jpg = path.join(dir, 'a.jpg');
const bmp = path.join(dir, 'a.bmp');
const image = json.bufferViews[json.images[0].bufferView];
fs.writeFileSync(jpg, bin.subarray(image.byteOffset || 0, (image.byteOffset || 0) + image.byteLength));
execFileSync('sips', ['-s', 'format', 'bmp', jpg, '--out', bmp], { stdio: 'ignore' });

const pic = fs.readFileSync(bmp);
const start = pic.readUInt32LE(10);
const W = pic.readInt32LE(18);
const H = Math.abs(pic.readInt32LE(22));
const down = pic.readInt32LE(22) < 0;
const step = pic.readUInt16LE(28) / 8;
const row = Math.ceil(W * step / 4) * 4;
const at = (x, y) => start + (down ? y : H - 1 - y) * row + x * step;
const get = (x, y) => [0, 1, 2].map(k => pic[at(x, y) + k]);
const put = (x, y, c) => c.forEach((v, k) => { pic[at(x, y) + k] = v; });

// Where the label is to starboard, and what is under it there: plain carbon beside it.
const FROM = { x0: 318, x1: 417, y0: 317, y1: 327 };
const label = [];
for (let y = FROM.y0; y <= FROM.y1; y++) label.push(Array.from({ length: FROM.x1 - FROM.x0 + 1 }, (_, i) => get(FROM.x0 + i, y)));

// The one on the leading edge to port, painted over with the carbon further back.
for (let y = 462; y <= 568; y++) for (let x = 680; x <= 704; x++) put(x, y, get(x + 30, y));

// And the copy. On both sides one pixel is as long, up the mast and along it. The
// height is turned over, how far back it is stays: half a turn, seen from that side.
const MID = 512.6 + 367.5;
label.forEach((line, j) => line.forEach((c, i) => {
  const x = FROM.y0 + j + 450;
  const y = Math.round(MID - (FROM.x0 + i));
  if (x < W && y >= 0 && y < H) put(x, y, c);
}));

// What the mast is painted with, and three pixels round it.
const read = i => {
  const a = json.accessors[i];
  const v = json.bufferViews[a.bufferView];
  const n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type];
  const [get_, size] = { 5126: ['readFloatLE', 4], 5125: ['readUInt32LE', 4], 5123: ['readUInt16LE', 2] }[a.componentType];
  const o = (v.byteOffset || 0) + (a.byteOffset || 0);
  return Array.from({ length: a.count }, (_, k) => Array.from({ length: n }, (_, c) => bin[get_](o + k * (v.byteStride || n * size) + c * size)));
};
const prim = json.meshes[0].primitives[0];
const pos = read(prim.attributes.POSITION);
const uv = read(prim.attributes.TEXCOORD_0);
const index = read(prim.indices).map(v => v[0]);
let specks = 0;
for (let i = 0; i < index.length; i += 3) {
  const t = [index[i], index[i + 1], index[i + 2]];
  if (!t.every(q => Math.abs(pos[q][0]) < 0.03 && pos[q][1] > 0.4 && pos[q][1] < 1.68 && Math.abs(pos[q][2]) < 0.17)) continue;
  const p = t.map(q => [uv[q][0] * W, uv[q][1] * H]);
  const area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
  const turn = Math.sign(area) || 1;
  const [xs, ys] = [0, 1].map(k => p.map(q => q[k]));
  for (let y = Math.max(0, Math.floor(Math.min(...ys)) - 3); y <= Math.min(H - 1, Math.max(...ys) + 3); y++) {
    for (let x = Math.max(0, Math.floor(Math.min(...xs)) - 3); x <= Math.min(W - 1, Math.max(...xs) + 3); x++) {
      const near = p.every((a, k) => {
        const b = p[(k + 1) % 3];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return len < 1e-6 || turn * ((b[0] - a[0]) * (y + 0.5 - a[1]) - (b[1] - a[1]) * (x + 0.5 - a[0])) / len > -3;
      });
      if (!near) continue;
      const c = get(x, y);
      if (Math.max(...c) - Math.min(...c) < 9) continue;
      put(x, y, [15, 15, 15]);
      specks++;
    }
  }
}
fs.writeFileSync(bmp, pic);
execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '92', bmp, '--out', out], { stdio: 'ignore' });
fs.rmSync(dir, { recursive: true });
console.log(`${specks} pixels of the old board gone from the mast, ${(fs.statSync(out).size / 1024).toFixed(0)} kB`);
