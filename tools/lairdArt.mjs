////////////////////////////////////////////////////////////
// lairdArt.mjs — the skin of the Lift5 Laird 5'2, from a product picture.
//
//   sips -s format bmp picture.webp --out picture.bmp
//   node tools/lairdArt.mjs picture.bmp art.bmp
//   sips -s format jpeg -s formatOptions 88 art.bmp --out art.jpg
//
// The picture (from Antti, 25 December 2026, 2000 × 2000) shows the deck and the
// hull straight on. Its blue has light and shadow painted in, which would turn
// with the board, so the blue is laid flat here and only what is printed or
// mounted on it is kept. The hull's three panels get a tone each, since the
// game's soft light hardly tells them apart.
////////////////////////////////////////////////////////////

import fs from 'node:fs';
import { ART, CHINE, halfBeam, padHalf } from './lairdShape.mjs';

const file = fs.readFileSync(process.argv[2]);
const start = file.readUInt32LE(10);
const W = file.readInt32LE(18);
const H = Math.abs(file.readInt32LE(22));
const up = file.readInt32LE(22) > 0;
const bytes = file.readUInt16LE(28) / 8;
const row = Math.ceil(W * bytes / 4) * 4;
const at = (x, y) => {
  const i = start + (up ? H - 1 - y : y) * row + x * bytes;
  return [file[i + 2], file[i + 1], file[i]];
};

const DECK = [92, 168, 214];
const HULL = [108, 178, 222];
const TONES = [1, 0.88, 0.74];     // centre panel, next, outer
const out = new Uint8Array(ART.w * ART.h * 3).fill(24);
const put = (x, y, c) => c.forEach((v, k) => { out[(y * ART.w + x) * 3 + k] = Math.max(0, Math.min(255, Math.round(v))); });
// How much of a pixel is the board's blue: print, pad and metal have none.
const blueness = c => Math.max(0, Math.min(1, (c[2] - c[0] - 8) / 72));
const lay = (paint, photo) => {
  const b = blueness(photo);
  if (b >= 0.97) return paint;
  // What is on the blue, without the blue that shines through at its edge.
  const own = photo.map((v, k) => b > 0.75 ? 36 : (v - b * paint[k] * 0.95) / (1 - b * 0.95));
  return paint.map((v, k) => v * b + Math.max(0, own[k]) * (1 - b));
};
// Thin ink is never fully dark in the picture, and nothing printed is brighter than the blue.
const ink = (paint, photo) => {
  const own = Math.max(0, 1 - (1 - blueness(photo)) * 1.6);
  return photo[1] > 175 ? paint : paint.map(v => v * own + 34 * (1 - own));
};
const inside = (x, y, boxes) => boxes.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
// Print on the deck, then the hand grips and two plugs. Print on the hull, then its mast plate.
const DECK_INK = [[370, 255, 550, 352], [492, 360, 640, 415]];
const DECK_PARTS = [[194, 955, 238, 1092], [680, 955, 724, 1092], [416, 1733, 502, 1768]];
const HULL_INK = [[1125, 418, 1310, 516], [990, 1296, 1056, 1568], [1360, 1315, 1466, 1556]];
const HULL_PARTS = [[1134, 1240, 1300, 1648]];

for (let y = 0; y < ART.h; y++) {
  const py = y + ART.top;
  const half = halfBeam(py);
  for (let x = -ART.half; x < ART.half; x++) {
    const deck = at(Math.round(ART.deckMid) + x, py);
    const dx = Math.round(ART.deckMid) + x;
    const solid = Math.abs(x) < padHalf(py) + 5 || inside(dx, py, DECK_PARTS);
    put(ART.deckX + x, y, solid ? lay(DECK, deck) : inside(dx, py, DECK_INK) ? ink(DECK, deck) : DECK);
    const f = Math.abs(x) / Math.max(1, half);
    const paint = HULL.map(v => v * TONES[f < CHINE[1] ? 0 : f < CHINE[0] ? 1 : 2]);
    const hx = Math.round(ART.hullMid) + x;
    put(ART.hullX + x, y, inside(hx, py, HULL_PARTS) ? lay(paint, at(hx, py)) : inside(hx, py, HULL_INK) ? ink(paint, at(hx, py)) : paint);
  }
  // The carbon rail: hexagons of a fine weave.
  for (let x = ART.railX - 6; x < ART.railX + ART.railW + 6; x++) {
    // How far to the nearest two hexagons' middles: alike on the line between them.
    const near = [9, 9];
    for (let k = -1; k <= 1; k++) {
      const line = Math.round((x - ART.railX - 8) / 13.9) + k;
      for (let n = -1; n <= 1; n++) {
        const shift = line & 1 ? 0.5 : 0;
        const spot = (Math.round(y / 16 - shift) + n + shift) * 16;
        near.push(Math.hypot(x - ART.railX - 8 - line * 13.9, y - spot));
      }
    }
    near.splice(0, 2);
    near.sort((a, b) => a - b);
    const line = near[1] - near[0] < 1.6;
    const weave = (x + y) % 4 < 2 ? 5 : 0;
    put(x, y, [40, 41, 43].map(c => c + weave + (line ? 16 : 0)));
  }
}

const line = Math.ceil(ART.w * 3 / 4) * 4;
const bmp = Buffer.alloc(54 + line * ART.h);
bmp.write('BM');
bmp.writeUInt32LE(bmp.length, 2);
bmp.writeUInt32LE(54, 10);
bmp.writeUInt32LE(40, 14);
bmp.writeInt32LE(ART.w, 18);
bmp.writeInt32LE(ART.h, 22);
bmp.writeUInt16LE(1, 26);
bmp.writeUInt16LE(24, 28);
bmp.writeUInt32LE(line * ART.h, 34);
for (let y = 0; y < ART.h; y++) {
  for (let x = 0; x < ART.w; x++) {
    for (let k = 0; k < 3; k++) bmp[54 + (ART.h - 1 - y) * line + x * 3 + 2 - k] = out[(y * ART.w + x) * 3 + k];
  }
}
fs.writeFileSync(process.argv[3], bmp);
