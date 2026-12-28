////////////////////////////////////////////////////////////
// qr.js — a QR code from a text (ISO/IEC 18004, byte mode).
//
// qrCode(text) gives the squares; what they look like is up to the caller, who must
// leave QUIET light squares free all round or a phone may not find it.
////////////////////////////////////////////////////////////

export const QUIET = 4;

// Error correction by version, from 1: codewords in each block, and blocks.
const LEVELS = {
  M: {
    bits: 0,
    ecc: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28],
    blocks: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21]
  },
  L: {
    bits: 1,
    ecc: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26],
    blocks: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12]
  }
};
const VERSIONS = 25;
// M stands more dirt and glare. Past this size, coarser squares help more.
const M_UP_TO = 10;

/** Squares for data and error correction together. */
function rawModules(v) {
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const align = Math.floor(v / 7) + 2;
    n -= (25 * align - 10) * align - 55;
    if (v >= 7) n -= 36;
  }
  return n;
}

const rawBytes = v => rawModules(v) >> 3;
const dataBytes = (v, level) => rawBytes(v) - level.ecc[v - 1] * level.blocks[v - 1];
const countBits = v => (v < 10 ? 8 : 16);

// --- Reed-Solomon over GF(2^8), polynomial 0x11D ---
function times(a, b) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((b >>> i) & 1) * a;
  }
  return z;
}

function divisor(degree) {
  const out = new Array(degree).fill(0);
  out[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      out[j] = times(out[j], root);
      if (j + 1 < degree) out[j] ^= out[j + 1];
    }
    root = times(root, 2);
  }
  return out;
}

function remainder(data, div) {
  const out = div.map(() => 0);
  for (const b of data) {
    const f = b ^ out.shift();
    out.push(0);
    div.forEach((c, i) => { out[i] ^= times(c, f); });
  }
  return out;
}

/** The text as codewords, padded to fill the code, with their error correction, interleaved. */
function codewords(bytes, v, level) {
  const room = dataBytes(v, level);
  const bits = [];
  const put = (value, n) => { for (let i = n - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  put(4, 4);
  put(bytes.length, countBits(v));
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, room * 8 - bits.length));
  put(0, (8 - bits.length % 8) % 8);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < room; pad ^= 0xec ^ 0x11) data.push(pad);

  const blocks = level.blocks[v - 1];
  const eccLen = level.ecc[v - 1];
  const raw = rawBytes(v);
  const short = blocks - raw % blocks;
  const shortLen = Math.floor(raw / blocks);
  const div = divisor(eccLen);
  const list = [];
  for (let i = 0, at = 0; i < blocks; i++) {
    const part = data.slice(at, at + shortLen - eccLen + (i < short ? 0 : 1));
    at += part.length;
    list.push({ part, ecc: remainder(part, div) });
  }
  const out = [];
  for (let i = 0; i <= shortLen - eccLen; i++) for (const b of list) if (i < b.part.length) out.push(b.part[i]);
  for (let i = 0; i < eccLen; i++) for (const b of list) out.push(b.ecc[i]);
  return out;
}

function alignSpots(v) {
  if (v === 1) return [];
  const n = Math.floor(v / 7) + 2;
  const step = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
  const out = [6];
  for (let at = v * 4 + 10; out.length < n; at -= step) out.splice(1, 0, at);
  return out;
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  x => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0,
  (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0
];

/** How hard a pattern is to read. The mask with the least is used. */
function penalty(m) {
  const size = m.length;
  let score = 0;
  let dark = 0;
  const finder = [1, 0, 1, 1, 1, 0, 1];
  for (const at of [(i, j) => m[i][j], (i, j) => m[j][i]]) {
    for (let i = 0; i < size; i++) {
      let run = 0;
      for (let j = 0; j < size; j++) {
        run = j && at(i, j) === at(i, j - 1) ? run + 1 : 1;
        if (run === 5) score += 3;
        else if (run > 5) score++;
        if (j + 7 > size || !finder.every((f, k) => at(i, j + k) === !!f)) continue;
        const light = (from, to) => {
          for (let k = from; k < to; k++) if (k >= 0 && k < size && at(i, k)) return false;
          return true;
        };
        if (light(j - 4, j) || light(j + 7, j + 11)) score += 40;
      }
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (m[y][x]) dark++;
      if (x && y && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x] && m[y][x] === m[y - 1][x - 1]) score += 3;
    }
  }
  return score + 10 * Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size));
}

/** The code for `text` as rows of true (dark) and false, or null if it is too long. */
export function qrCode(text) {
  const bytes = new TextEncoder().encode(text);
  const fits = (v, level) => 4 + countBits(v) + bytes.length * 8 <= dataBytes(v, level) * 8;
  let v = 1;
  let level = LEVELS.M;
  while (v <= M_UP_TO && !fits(v, level)) v++;
  if (v > M_UP_TO) {
    level = LEVELS.L;
    v = 1;
    while (v <= VERSIONS && !fits(v, level)) v++;
    if (v > VERSIONS) return null;
  }

  const size = v * 4 + 17;
  const grid = Array.from({ length: size }, () => new Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, on) => { grid[y][x] = !!on; fixed[y][x] = true; };

  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const far = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, far !== 2 && far !== 4);
      }
    }
  }
  const align = alignSpots(v);
  const last = align.length - 1;
  align.forEach((cx, i) => align.forEach((cy, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  if (v >= 7) {
    let rem = v;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (v << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + i % 3;
      const b = Math.floor(i / 3);
      set(a, b, (bits >>> i) & 1);
      set(b, a, (bits >>> i) & 1);
    }
  }
  const format = mask => {
    const data = (level.bits << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const bit = i => (bits >>> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, 1);
  };
  format(0);

  const words = codewords(bytes, v, level);
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (fixed[y][x] || i >= words.length * 8) continue;
        grid[y][x] = !!((words[i >> 3] >>> (7 - (i & 7))) & 1);
        i++;
      }
    }
  }

  const flip = mask => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[mask](x, y)) grid[y][x] = !grid[y][x];
  };
  let best = 0;
  let least = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    flip(mask);
    format(mask);
    const p = penalty(grid);
    if (p < least) { least = p; best = mask; }
    flip(mask);
  }
  flip(best);
  format(best);
  return grid;
}
