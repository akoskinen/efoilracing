////////////////////////////////////////////////////////////
// waterMask.js — where the water is, as a distance map.
//
// The water shapes in OpenStreetMap vector tiles (OpenFreeMap) become a
// square grid. Each cell holds the distance to the shore in metres:
// positive on water, negative on land or on a pier. The ground shader
// (chaseWater.js) reads it as a texture, so it can draw water on water only
// and let the photo show through at the edge.
//
// The grid lies on Web Mercator like the satellite tiles, north up, so it
// fits every course at a venue whatever way the course is turned.
//
// tools/bakeVenues.mjs runs this ahead of time for the shipped courses.
// venueScape.js runs it in the browser for a course somewhere else.
////////////////////////////////////////////////////////////

// A pier drawn as a single line is given this half width.
const PIER_HALF_M = 2;

/** Web Mercator, 0..1 across the world, y down like the tiles. */
export function mercator(lat, lng) {
  const s = Math.sin(lat * Math.PI / 180);
  return {
    x: (lng + 180) / 360,
    y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)
  };
}

/** How much of the 0..1 mercator square one metre covers at this latitude. */
export function mercatorPerMetre(lat) {
  return 1 / (40075016.686 * Math.cos(lat * Math.PI / 180));
}

/** A square window of `n` cells of `cellM` metres round a point. */
export function maskWindow(lat, lng, n, cellM) {
  const c = mercator(lat, lng);
  const size = n * cellM * mercatorPerMetre(lat);
  return { x: c.x - size / 2, y: c.y - size / 2, size, n, cellM };
}

/** The tiles { z, x, y } at zoom `z` that a window touches. */
export function windowTiles(win, z) {
  const k = 2 ** z;
  const out = [];
  for (let y = Math.floor(win.y * k); y <= Math.floor((win.y + win.size) * k); y++) {
    for (let x = Math.floor(win.x * k); x <= Math.floor((win.x + win.size) * k); x++) out.push({ z, x, y });
  }
  return out;
}

// --- Mapbox Vector Tiles: just enough protobuf to read shapes ---

function* fields(buf, at, end) {
  const varint = () => {
    let v = 0;
    let shift = 1;
    for (;;) {
      const b = buf[at++];
      v += (b & 127) * shift;
      if (b < 128) return v;
      shift *= 128;
    }
  };
  while (at < end) {
    const key = varint();
    const id = key >> 3;
    const wire = key & 7;
    if (wire === 0) yield { id, value: varint() };
    else if (wire === 2) {
      const len = varint();
      yield { id, from: at, to: at + len };
      at += len;
    } else if (wire === 5) at += 4;
    else if (wire === 1) at += 8;
    else throw new Error('vector tile');
  }
}

function varints(buf, at, end) {
  const out = [];
  while (at < end) {
    let v = 0;
    let shift = 1;
    let b;
    do {
      b = buf[at++];
      v += (b & 127) * shift;
      shift *= 128;
    } while (b > 127);
    out.push(v);
  }
  return out;
}

const text = (buf, f) => new TextDecoder().decode(buf.subarray(f.from, f.to));

/** The shapes of one tile's layer: [{ type, tags, parts: [[{x, y}]] }], x and y 0..1 across the tile. */
function readLayer(buf, from, to) {
  let extent = 4096;
  const keys = [];
  const values = [];
  const raw = [];
  for (const f of fields(buf, from, to)) {
    if (f.id === 5) extent = f.value;
    else if (f.id === 3) keys.push(text(buf, f));
    else if (f.id === 4) {
      let v = null;
      for (const g of fields(buf, f.from, f.to)) v = g.id === 1 ? text(buf, g) : g.value;
      values.push(v);
    } else if (f.id === 2) raw.push(f);
  }
  return raw.map(r => {
    const shape = { type: 0, tags: {}, parts: [] };
    for (const f of fields(buf, r.from, r.to)) {
      if (f.id === 3) shape.type = f.value;
      else if (f.id === 2) {
        const t = varints(buf, f.from, f.to);
        for (let i = 0; i + 1 < t.length; i += 2) shape.tags[keys[t[i]]] = values[t[i + 1]];
      } else if (f.id === 4) {
        const g = varints(buf, f.from, f.to);
        let x = 0;
        let y = 0;
        let part = null;
        for (let i = 0; i < g.length;) {
          const cmd = g[i] & 7;
          let count = Math.floor(g[i++] / 8);
          if (cmd === 7) continue;
          for (; count > 0; count--) {
            x += (g[i] >>> 1) ^ -(g[i] & 1);
            y += (g[i + 1] >>> 1) ^ -(g[i + 1] & 1);
            i += 2;
            if (cmd === 1) shape.parts.push(part = []);
            part.push({ x: x / extent, y: y / extent });
          }
        }
      }
    }
    return shape;
  });
}

/** Water and piers in one vector tile, in 0..1 world mercator. */
export function readWater(bytes, tile) {
  const k = 2 ** tile.z;
  const place = parts => parts.map(p => p.map(q => ({ x: (tile.x + q.x) / k, y: (tile.y + q.y) / k })));
  const waters = [];
  const piers = [];
  for (const f of fields(bytes, 0, bytes.length)) {
    if (f.id !== 3) continue;
    let name = '';
    for (const g of fields(bytes, f.from, f.to)) if (g.id === 1) name = text(bytes, g);
    if (name !== 'water' && name !== 'transportation') continue;
    for (const s of readLayer(bytes, f.from, f.to)) {
      if (name === 'water') {
        if (s.type === 3 && s.tags.class !== 'swimming_pool' && s.tags.brunnel !== 'tunnel') waters.push(place(s.parts));
      } else if (s.tags.class === 'pier') piers.push({ area: s.type === 3, parts: place(s.parts) });
    }
  }
  return { waters, piers };
}

/** Set the cells inside `rings` (even-odd, so holes work) to `value`. */
export function fillRings(grid, n, rings, value) {
  const rows = Array.from({ length: n }, () => []);
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      if (a.y === b.y) continue;
      const lo = Math.min(a.y, b.y);
      const hi = Math.max(a.y, b.y);
      for (let y = Math.max(0, Math.ceil(lo - 0.5)); y < n && y + 0.5 < hi; y++) {
        rows[y].push(a.x + (b.x - a.x) * (y + 0.5 - a.y) / (b.y - a.y));
      }
    }
  }
  for (let y = 0; y < n; y++) {
    const xs = rows[y].sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const x1 = Math.min(n, Math.ceil(xs[i + 1] - 0.5));
      for (let x = Math.max(0, Math.ceil(xs[i] - 0.5)); x < x1; x++) grid[y * n + x] = value;
    }
  }
}

/** Set the cells within `half` cells of a line. */
function strokeLine(grid, n, line, half, value) {
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i];
    const b = line[i + 1];
    const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - half));
    const x1 = Math.min(n - 1, Math.ceil(Math.max(a.x, b.x) + half));
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - half));
    const y1 = Math.min(n - 1, Math.ceil(Math.max(a.y, b.y) + half));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - a.x;
        const py = y + 0.5 - a.y;
        const t = len2 ? Math.max(0, Math.min(1, (px * (b.x - a.x) + py * (b.y - a.y)) / len2)) : 0;
        if ((px - (b.x - a.x) * t) ** 2 + (py - (b.y - a.y) * t) ** 2 <= half * half) grid[y * n + x] = value;
      }
    }
  }
}

/** Squared distance to the nearest cell equal to `value` (Felzenszwalb and Huttenlocher). */
function squaredDistance(grid, n, value) {
  const INF = 1e12;
  const d = new Float64Array(n * n);
  for (let i = 0; i < d.length; i++) d[i] = grid[i] === value ? 0 : INF;
  const f = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const pass = (start, stride) => {
    for (let q = 0; q < n; q++) f[q] = d[start + q * stride];
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s;
      do {
        const p = v[k];
        s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * (q - p));
      } while (s <= z[k] && --k >= 0);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      d[start + q * stride] = (q - v[k]) ** 2 + f[v[k]];
    }
  };
  for (let x = 0; x < n; x++) pass(x, n);
  for (let y = 0; y < n; y++) pass(y * n, 1);
  return d;
}

/**
 * One byte a cell: 128 is the shore, above is water, below is land, one step
 * per `stepM` metres. `tiles` are readWater() results that cover the window.
 * Null when there is no water in it.
 */
export function waterMask(tiles, win, stepM) {
  const { n } = win;
  const k = n / win.size;
  const toGrid = line => line.map(p => ({ x: (p.x - win.x) * k, y: (p.y - win.y) * k }));
  const grid = new Uint8Array(n * n);
  for (const t of tiles) for (const rings of t.waters) fillRings(grid, n, rings.map(toGrid), 1);
  if (!grid.includes(1)) return null;
  for (const t of tiles) {
    for (const pier of t.piers) {
      const parts = pier.parts.map(toGrid);
      if (pier.area) fillRings(grid, n, parts, 0);
      else for (const line of parts) strokeLine(grid, n, line, Math.max(0.5, PIER_HALF_M / win.cellM), 0);
    }
  }
  return distances(grid, win, stepM);
}

function distances(grid, win, stepM) {
  const { n } = win;
  const toLand = squaredDistance(grid, n, 0);
  const toWater = squaredDistance(grid, n, 1);
  const out = new Uint8Array(n * n);
  for (let i = 0; i < out.length; i++) {
    const m = (grid[i] ? Math.sqrt(toLand[i]) - 0.5 : 0.5 - Math.sqrt(toWater[i])) * win.cellM;
    out[i] = Math.max(0, Math.min(255, Math.round(128 + m / stepM)));
  }
  return out;
}

/**
 * A mask with its shore moved: `wetAt(lat, lng)` says true, false, or null where
 * it does not know and the mask stays as it is.
 */
export function reshore(bytes, win, stepM, wetAt) {
  const { n } = win;
  const grid = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) {
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (win.y + (y + 0.5) / n * win.size)))) * 180 / Math.PI;
    for (let x = 0; x < n; x++) {
      const wet = wetAt(lat, (win.x + (x + 0.5) / n * win.size) * 360 - 180);
      grid[y * n + x] = (wet ?? bytes[y * n + x] >= 128) ? 1 : 0;
    }
  }
  return distances(grid, win, stepM);
}

/** Metres from the shore at a lat/lng, or null outside the window. */
export function maskAt(bytes, win, stepM, lat, lng) {
  const m = mercator(lat, lng);
  const x = Math.floor((m.x - win.x) / win.size * win.n);
  const y = Math.floor((m.y - win.y) / win.size * win.n);
  if (x < 0 || y < 0 || x >= win.n || y >= win.n) return null;
  return (bytes[y * win.n + x] - 128) * stepM;
}
