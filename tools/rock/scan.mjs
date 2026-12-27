// Cuts the 50 cm laser scan (DGT) down to Nazaré's headland, for fit.mjs and bake.mjs.
//
//   cd <work folder>; node .../scan.mjs <folder with the MDS-50cm and MDT-50cm files>
import { readFileSync, writeFileSync } from 'node:fs';
import { readGeoTiff, ptTm06 } from '../townSources.mjs';
const C = process.argv[2] + '/',
  V = { lat: 39.6065, lng: -9.0895 },
  M = 111320,
  c = Math.cos((V.lat * Math.PI) / 180);
for (const k of ['MDS', 'MDT']) {
  const s = readGeoTiff(readFileSync(C + k + '-50cm-118294-06-2024.tif'));
  const [e0, n0] = ptTm06(V.lat, V.lng);
  console.log(
    k,
    s.w,
    s.h,
    s.step,
    'covers E',
    (s.x0 - e0).toFixed(0),
    (s.x0 - e0 + s.w * s.step).toFixed(0),
    'N',
    (s.y1 - n0 - s.h * s.step).toFixed(0),
    (s.y1 - n0).toFixed(0)
  );
  const x0 = 180,
    y0 = -480,
    w = 1500,
    h = 1000,
    st = 0.5,
    o = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = x0 + i * st,
        y = y0 + j * st;
      const [e, n] = ptTm06(V.lat + y / M, V.lng + x / (M * c));
      const u = Math.floor((e - s.x0) / s.step),
        v = Math.floor((s.y1 - n) / s.step);
      o[j * w + i] = u >= 0 && v >= 0 && u < s.w && v < s.h ? s.z[v * s.w + u] : NaN;
    }
  writeFileSync(k + '.f32', Buffer.from(o.buffer));
  let mx = -1e9,
    mn = 1e9,
    na = 0;
  for (const z of o) {
    if (!(z > -100)) {
      na++;
      continue;
    }
    mx = Math.max(mx, z);
    mn = Math.min(mn, z);
  }
  console.log(mn, mx, 'none', na);
}
