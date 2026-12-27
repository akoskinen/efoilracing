// PNG files for the bake tools, without any package.
import { deflateSync, inflateSync } from 'node:zlib';

function crc(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

/** 8-bit grey PNG. */
export function greyPng(bytes, n) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(n, 0);
  head.writeUInt32BE(n, 4);
  head[8] = 8;
  const raw = Buffer.alloc(n * (n + 1));
  for (let y = 0; y < n; y++) {
    raw[y * (n + 1)] = 2;
    for (let x = 0; x < n; x++) raw[y * (n + 1) + 1 + x] = bytes[y * n + x] - (y ? bytes[(y - 1) * n + x] : 0);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))
  ]);
}

/** Pixels of an 8-bit grey, RGB or RGBA PNG without interlacing, as terrain tiles are. */
export function readPng(buf) {
  let at = 8;
  let w = 0;
  let h = 0;
  let ch = 3;
  const idat = [];
  while (at < buf.length) {
    const len = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    const data = buf.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      if (data[8] !== 8 || ![0, 2, 6].includes(data[9]) || data[12]) throw new Error('unexpected PNG');
      ch = { 0: 1, 2: 3, 6: 4 }[data[9]];
    } else if (type === 'IDAT') idat.push(data);
    at += len + 12;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const row = w * ch;
  const px = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let i = 0; i < row; i++) {
      const a = i >= ch ? px[y * row + i - ch] : 0;
      const b = y ? px[(y - 1) * row + i] : 0;
      const c = y && i >= ch ? px[(y - 1) * row + i - ch] : 0;
      let p = 0;
      if (f === 1) p = a;
      else if (f === 2) p = b;
      else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) {
        const e = a + b - c;
        const [pa, pb, pc] = [Math.abs(e - a), Math.abs(e - b), Math.abs(e - c)];
        p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[y * row + i] = raw[y * (row + 1) + 1 + i] + p;
    }
  }
  return { w, h, ch, px };
}
