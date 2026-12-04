////////////////////////////////////////////////////////////
// shoreGeom.js — meshes for the chase-view shore.
//
// OpenStreetMap ways become a few plain meshes: building boxes for the
// skyline, a solid canopy for woods, and a row of simple trees where
// that wood meets the water. The coast itself is not a wall. It is a
// height field: sea level on the water, then the short bank inland. A
// caller may pass an elevation function instead of that bank. Coordinates
// stay in track meters (x east, y north, z up).
////////////////////////////////////////////////////////////

import { latLngToMeters } from './trackSchema.js';

// How the land leaves the water. A strip just inland of the line stays at
// sea level, so the water in the photo is not pulled up onto the bank.
// The run after that is long enough for several samples.
const BANK_H = 4.5;
const BANK_RUN = 26;
const BANK_INSET = 8;
const WATER_BAND = 36;
const ISLAND_MAX_AREA = 1.2e6;
const WATER_MIN_AREA = 400;
const FOREST_H = 14;
const SCRUB_H = 6;
const TREE_REACH = 42;
const TREE_STEP = 16;
const TREE_MAX = 640;
const BUILDING_MAX = 1500;
const FOREST_MAX = 260;
const LOAD_RADIUS = 1500;

const FOREST = [0.10, 0.26, 0.16];
const FOREST_TOP = [0.16, 0.38, 0.22];
const BUILDING = [0.64, 0.61, 0.56];
const BUILDING_TOP = [0.76, 0.73, 0.67];
const LANDMARK = [0.84, 0.78, 0.68];
const LANDMARK_TOP = [0.91, 0.86, 0.76];

function dist2(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function polyLength(line) {
  let total = 0;
  for (let i = 1; i < line.length; i++) total += dist(line[i - 1], line[i]);
  return total;
}

export function shoelace(pts) {
  let a = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

function centroid(pts) {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p.x;
    y += p.y;
  }
  const n = pts.length || 1;
  return { x: x / n, y: y / n };
}

function ringOpen(pts) {
  const open = pts.slice();
  if (open.length >= 2 && dist(open[0], open[open.length - 1]) < 0.4) open.pop();
  return open;
}

function isClosed(pts) {
  return pts.length >= 4 && dist(pts[0], pts[pts.length - 1]) < 1;
}

/** Douglas–Peucker. Endpoints stay. */
export function simplifyPolyline(pts, eps) {
  if (pts.length < 3) return pts.map(p => ({ x: p.x, y: p.y }));
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  const e2 = eps * eps;
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0;
    let idx = -1;
    const ax = pts[a].x;
    const ay = pts[a].y;
    const bx = pts[b].x;
    const by = pts[b].y;
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy || 1;
    for (let i = a + 1; i < b; i++) {
      const t = ((pts[i].x - ax) * dx + (pts[i].y - ay) * dy) / l2;
      const qx = ax + dx * t;
      const qy = ay + dy * t;
      const d = (pts[i].x - qx) ** 2 + (pts[i].y - qy) ** 2;
      if (d > max) {
        max = d;
        idx = i;
      }
    }
    if (idx >= 0 && max > e2) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) out.push({ x: pts[i].x, y: pts[i].y });
  }
  return out;
}

function simplifyRing(pts, eps, maxPts) {
  const open = ringOpen(pts);
  if (open.length < 3) return open;
  const c = centroid(open);
  let far = -1;
  let fi = 0;
  for (let i = 0; i < open.length; i++) {
    const d = dist2(open[i], c);
    if (d > far) {
      far = d;
      fi = i;
    }
  }
  let e = eps;
  let simplified = open;
  for (let pass = 0; pass < 5; pass++) {
    const rot = open.slice(fi).concat(open.slice(0, fi));
    rot.push({ x: rot[0].x, y: rot[0].y });
    simplified = simplifyPolyline(rot, e);
    if (simplified.length >= 2 && dist(simplified[0], simplified[simplified.length - 1]) < 0.4) {
      simplified.pop();
    }
    if (simplified.length <= maxPts) break;
    e *= 1.8;
  }
  return simplified;
}

function pointInTri(p, a, b, c) {
  const c1 = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  const c2 = (c.x - b.x) * (p.y - b.y) - (c.y - b.y) * (p.x - b.x);
  const c3 = (a.x - c.x) * (p.y - c.y) - (a.y - c.y) * (p.x - c.x);
  return (c1 >= -1e-8 && c2 >= -1e-8 && c3 >= -1e-8) ||
    (c1 <= 1e-8 && c2 <= 1e-8 && c3 <= 1e-8);
}

/** Ear clip. Returns a flat list of {x,y} in threes, CCW. */
export function triangulate(ring) {
  const src = ringOpen(ring);
  if (src.length < 3) return [];
  const pts = shoelace(src) < 0 ? src.slice().reverse() : src.slice();
  if (pts.length === 3) return pts.slice();
  const idx = pts.map((_, i) => i);
  const tris = [];
  let guard = idx.length * idx.length;
  while (idx.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const i0 = idx[(i + idx.length - 1) % idx.length];
      const i1 = idx[i];
      const i2 = idx[(i + 1) % idx.length];
      const a = pts[i0];
      const b = pts[i1];
      const c = pts[i2];
      const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (cross <= 1e-8) continue;
      let inside = false;
      for (let k = 0; k < idx.length; k++) {
        const j = idx[k];
        if (j === i0 || j === i1 || j === i2) continue;
        if (pointInTri(pts[j], a, b, c)) {
          inside = true;
          break;
        }
      }
      if (inside) continue;
      tris.push(a, b, c);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3) tris.push(pts[idx[0]], pts[idx[1]], pts[idx[2]]);
  return tris;
}

function Mesh() {
  this.pos = [];
  this.nrm = [];
  this.col = [];
}

function triNormal(a, b, c) {
  const ux = b.x - a.x;
  const uy = b.y - a.y;
  const uz = b.z - a.z;
  const vx = c.x - a.x;
  const vy = c.y - a.y;
  const vz = c.z - a.z;
  const x = uy * vz - uz * vy;
  const y = uz * vx - ux * vz;
  const z = ux * vy - uy * vx;
  const len = Math.hypot(x, y, z);
  if (len < 1e-8) return null;
  return { x: x / len, y: y / len, z: z / len };
}

Mesh.prototype.add = function (a, b, c, color) {
  const n = triNormal(a, b, c);
  if (!n) return;
  for (const p of [a, b, c]) {
    this.pos.push(p.x, p.y, p.z);
    this.nrm.push(n.x, n.y, n.z);
    this.col.push(color[0], color[1], color[2]);
  }
};

Mesh.prototype.up = function (a, b, c, color) {
  const n = triNormal(a, b, c);
  if (!n) return;
  if (n.z < 0) this.add(a, c, b, color);
  else this.add(a, b, c, color);
};

function v3(x, y, z) {
  return { x, y, z };
}

/** Wall whose base and top follow the land at each end. */
function wallLifted(mesh, a, b, za0, zb0, za1, zb1, color, outX, outY) {
  const a0 = v3(a.x, a.y, za0);
  const b0 = v3(b.x, b.y, zb0);
  const a1 = v3(a.x, a.y, za1);
  const b1 = v3(b.x, b.y, zb1);
  const n = triNormal(a0, b0, b1);
  if (!n) return;
  if (n.x * outX + n.y * outY < 0) {
    mesh.add(a0, a1, b1, color);
    mesh.add(a0, b1, b0, color);
  } else {
    mesh.add(a0, b0, b1, color);
    mesh.add(a0, b1, a1, color);
  }
}

/** Box sitting on the land height, so a house stands on the slope. */
function extrudeOnLand(mesh, ring, height, color, top, field) {
  const open = ringOpen(ring);
  if (open.length < 3) return;
  const ccw = shoelace(open) > 0;
  // A hair above the draped surface, so the wall meets the photo
  // instead of cutting through it or hovering.
  const baseAt = p => {
    const h = field.sample(p.x, p.y);
    return h > 0.05 ? h + 0.35 : 0;
  };
  for (let i = 0; i < open.length; i++) {
    const a = open[i];
    const b = open[(i + 1) % open.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const sign = ccw ? 1 : -1;
    const parts = Math.max(1, Math.ceil(len / 8));
    let prev = a;
    let zPrev = baseAt(a);
    for (let s = 1; s <= parts; s++) {
      const t = s / parts;
      const cur = s === parts ? b : { x: a.x + dx * t, y: a.y + dy * t };
      const zCur = baseAt(cur);
      wallLifted(mesh, prev, cur, zPrev, zCur, zPrev + height, zCur + height, color, sign * dy / len, sign * -dx / len);
      prev = cur;
      zPrev = zCur;
    }
  }
  const tris = triangulate(open);
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i];
    const b = tris[i + 1];
    const c = tris[i + 2];
    mesh.up(
      v3(a.x, a.y, baseAt(a) + height),
      v3(b.x, b.y, baseAt(b) + height),
      v3(c.x, c.y, baseAt(c) + height),
      top
    );
  }
}

function clipRuns(pts, cx, cy, radius) {
  const r2 = radius * radius;
  const inside = p => (p.x - cx) ** 2 + (p.y - cy) ** 2 <= r2;
  const hit = (a, b) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const fx = a.x - cx;
    const fy = a.y - cy;
    const A = dx * dx + dy * dy || 1;
    const B = 2 * (fx * dx + fy * dy);
    const C = fx * fx + fy * fy - r2;
    const disc = B * B - 4 * A * C;
    if (disc < 0) return null;
    const s = Math.sqrt(disc);
    let t = (-B - s) / (2 * A);
    if (t < 0 || t > 1) t = (-B + s) / (2 * A);
    if (t < 0 || t > 1) return null;
    return { x: a.x + dx * t, y: a.y + dy * t };
  };
  const runs = [];
  let cur = null;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const inn = inside(p);
    if (inn) {
      if (!cur) {
        cur = [];
        if (i > 0) {
          const edge = hit(pts[i - 1], p);
          if (edge) cur.push(edge);
        }
      }
      cur.push(p);
    } else if (cur) {
      const edge = hit(pts[i - 1], p);
      if (edge) cur.push(edge);
      if (cur.length >= 2) runs.push(cur);
      cur = null;
    }
  }
  if (cur && cur.length >= 2) runs.push(cur);
  return runs;
}

function wayPoints(el, geo) {
  const g = el.geometry;
  if (!g || g.length < 2) return null;
  const pts = [];
  for (const n of g) {
    const lat = n.lat;
    const lng = n.lon != null ? n.lon : n.lng;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    pts.push(latLngToMeters(geo, lat, lng));
  }
  return pts.length >= 2 ? pts : null;
}

function parseHeight(tags) {
  const raw = tags.height != null ? String(tags.height) : '';
  const h = parseFloat(raw.replace(',', '.'));
  if (h > 1) return Math.min(180, h);
  const levels = parseFloat(tags['building:levels']);
  if (levels > 0) return Math.min(180, levels * 3.2);
  return 0;
}

function isLandmark(tags) {
  if (tags.amenity === 'place_of_worship') return true;
  if (tags.historic) return true;
  if (tags.tourism === 'attraction' || tags.man_made === 'tower' || tags.man_made === 'lighthouse') return true;
  const kind = tags.building;
  return kind === 'church' || kind === 'cathedral' || kind === 'civic' || kind === 'tower';
}

function jitter(color, x, y, amount) {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  const f = (n - Math.floor(n)) * 2 - 1;
  const k = 1 + f * amount;
  return [color[0] * k, color[1] * k, color[2] * k];
}

function hash01(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function ShoreIndex(points, cell) {
  this.cell = cell;
  this.grid = new Map();
  for (const p of points) this.add(p);
}

ShoreIndex.prototype.add = function (p) {
  const k = `${Math.floor(p.x / this.cell)},${Math.floor(p.y / this.cell)}`;
  let bucket = this.grid.get(k);
  if (!bucket) {
    bucket = [];
    this.grid.set(k, bucket);
  }
  bucket.push(p);
};

ShoreIndex.prototype.nearest = function (p, maxD) {
  const r = Math.ceil(maxD / this.cell);
  const cx = Math.floor(p.x / this.cell);
  const cy = Math.floor(p.y / this.cell);
  const max2 = maxD * maxD;
  let best = null;
  let bestD = max2;
  for (let ix = cx - r; ix <= cx + r; ix++) {
    for (let iy = cy - r; iy <= cy + r; iy++) {
      const bucket = this.grid.get(`${ix},${iy}`);
      if (!bucket) continue;
      for (const q of bucket) {
        const d = dist2(p, q);
        if (d <= bestD) {
          bestD = d;
          best = q;
        }
      }
    }
  }
  return best;
};

function sampleLine(line, step, into) {
  if (line.length < 2) return;
  let carry = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const len = dist(a, b);
    if (len < 1e-3) continue;
    let d = step - carry;
    while (d <= len) {
      const t = d / len;
      into.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      d += step;
    }
    carry = len - (d - step);
    if (carry < 0) carry = 0;
  }
}

function nearCenter(pts, cx, cy) {
  const c = centroid(ringOpen(pts));
  return (c.x - cx) ** 2 + (c.y - cy) ** 2;
}

function smoothstep01(t) {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

function insideRing(p, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i].y;
    const yj = ring[j].y;
    if ((yi > p.y) !== (yj > p.y)) {
      const x = (ring[j].x - ring[i].x) * (p.y - yi) / (yj - yi) + ring[i].x;
      if (p.x < x) c = !c;
    }
  }
  return c;
}

/**
 * Land height in meters. Water stays at 0. The nearest shoreline decides
 * which side a cell is on, so a bay stays flat even when a harbor wiggle
 * would claim it as land. Where a worldwide elevation sample is present
 * and above the water, that height replaces the short bank, so a cliff
 * stands at its real height. A flat shore with no sample keeps the bank.
 */
function buildLandField(coasts, islands, waters, cx, cy, radius, flats = [], elevationAt = null) {
  if (!coasts.length && !islands.length && !waters.length) {
    return { sample() { return 0; }, isLand() { return null; } };
  }
  let cell = 5;
  const span = radius + 56;
  let n = Math.ceil((span * 2) / cell) + 1;
  if (n > 520) {
    cell = (span * 2) / 500;
    n = Math.ceil((span * 2) / cell) + 1;
  }
  const originX = cx - span;
  const originY = cy - span;
  const height = new Float32Array(n * n);
  const mask = new Uint8Array(n * n);
  const ixOf = x => Math.floor((x - originX) / cell);
  const iyOf = y => Math.floor((y - originY) / cell);
  const at = (ix, iy) => (ix < 0 || iy < 0 || ix >= n || iy >= n) ? -1 : iy * n + ix;

  function paintWater(x, y) {
    const i = at(ixOf(x), iyOf(y));
    if (i < 0 || mask[i] === 2 || mask[i] === 3) return;
    mask[i] = 1;
  }

  function paintBothSides(line, band) {
    const step = cell * 0.45;
    const open = line;
    for (let i = 0; i < open.length - 1; i++) {
      const a = open[i];
      const b = open[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 0.2) continue;
      const lx = -dy / len;
      const ly = dx / len;
      const steps = Math.max(1, Math.ceil(len / step));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = a.x + dx * t;
        const y = a.y + dy * t;
        for (let off = 0; off <= band; off += step) {
          paintWater(x + lx * off, y + ly * off);
          paintWater(x - lx * off, y - ly * off);
        }
      }
    }
  }

  const lines = [];
  for (const line of coasts) lines.push({ line, closed: false, landLeft: true });
  for (const ring of islands) {
    if (ring.length >= 3) lines.push({ line: ring, closed: true, landLeft: shoelace(ring) > 0 });
  }
  for (const ring of waters) {
    if (ring.length >= 3) lines.push({ line: ring, closed: true, landLeft: shoelace(ring) < 0 });
  }

  function eachSample(fn) {
    const step = cell * 0.45;
    for (const item of lines) {
      const line = item.line;
      const count = item.closed ? line.length : line.length - 1;
      for (let i = 0; i < count; i++) {
        const a = line[i];
        const b = line[(i + 1) % line.length];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 0.2) continue;
        const lx = -dy / len;
        const ly = dx / len;
        const landSign = item.landLeft ? 1 : -1;
        const steps = Math.max(1, Math.ceil(len / step));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          fn(a.x + dx * t, a.y + dy * t, lx, ly, landSign);
        }
      }
    }
  }

  // Lock the sea side first, including the shoreline itself.
  eachSample((x, y, lx, ly, landSign) => {
    const step = cell * 0.45;
    for (let off = 0; off <= WATER_BAND; off += step) {
      paintWater(x - lx * landSign * off, y - ly * landSign * off);
    }
  });
  // Breakwaters and piers sit in the water. A buffer on both sides keeps
  // the slips between them from being read as land.
  for (const line of flats) paintBothSides(line, 16);

  function fillWater(ring) {
    if (ring.length < 3) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of ring) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const ix0 = Math.max(0, ixOf(minX));
    const iy0 = Math.max(0, iyOf(minY));
    const ix1 = Math.min(n - 1, ixOf(maxX));
    const iy1 = Math.min(n - 1, iyOf(maxY));
    for (let iy = iy0; iy <= iy1; iy++) {
      const y = originY + (iy + 0.5) * cell;
      for (let ix = ix0; ix <= ix1; ix++) {
        const x = originX + (ix + 0.5) * cell;
        if (!insideRing({ x, y }, ring)) continue;
        const i = iy * n + ix;
        mask[i] = 1;
        height[i] = 0;
      }
    }
  }
  for (const ring of waters) fillWater(ring);
  for (const line of flats) {
    if (line.length > 3 && dist(line[0], line[line.length - 1]) < 1) fillWater(line);
  }
  for (const ring of islands) fillIsland(ring);

  function fillIsland(ring) {
    if (ring.length < 3) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of ring) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const ix0 = Math.max(0, ixOf(minX));
    const iy0 = Math.max(0, iyOf(minY));
    const ix1 = Math.min(n - 1, ixOf(maxX));
    const iy1 = Math.min(n - 1, iyOf(maxY));
    for (let iy = iy0; iy <= iy1; iy++) {
      const y = originY + (iy + 0.5) * cell;
      for (let ix = ix0; ix <= ix1; ix++) {
        const x = originX + (ix + 0.5) * cell;
        const i = iy * n + ix;
        if (mask[i] === 1) continue;
        if (!insideRing({ x, y }, ring)) continue;
        mask[i] = 3;
      }
    }
  }

  // The nearest bit of shoreline wins. Water side stays sea, including
  // where a harbor wiggle's land side points across the basin. A short
  // fragment (a dock drawn as coastline) only claims a few meters.
  const nearest = new Float32Array(n * n);
  nearest.fill(1e9);
  const claim = new Uint8Array(n * n);
  const alongHalf = cell * 0.75;
  const plateau = Math.min(span, 320);
  const sampleStep = cell * 0.45;
  for (const item of lines) {
    const line = item.line;
    const count = item.closed ? line.length : line.length - 1;
    let lenSum = 0;
    for (let i = 0; i < count; i++) lenSum += dist(line[i], line[(i + 1) % line.length]);
    const reach = lenSum < 120 ? 48 : plateau;
    for (let i = 0; i < count; i++) {
      const a = line[i];
      const b = line[(i + 1) % line.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 0.2) continue;
      const ux = dx / len;
      const uy = dy / len;
      const landSign = item.landLeft ? 1 : -1;
      const lx = -uy * landSign;
      const ly = ux * landSign;
      const steps = Math.max(1, Math.ceil(len / sampleStep));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        stampSide(a.x + dx * t, a.y + dy * t, ux, uy, lx, ly, reach);
      }
    }
  }

  function stampSide(x, y, ux, uy, lx, ly, reach) {
    const ax = ux * alongHalf;
    const ay = uy * alongHalf;
    const px = lx * reach;
    const py = ly * reach;
    const xs = [x - ax - px, x - ax + px, x + ax - px, x + ax + px];
    const ys = [y - ay - py, y - ay + py, y + ay - py, y + ay + py];
    let minX = xs[0];
    let maxX = xs[0];
    let minY = ys[0];
    let maxY = ys[0];
    for (let k = 1; k < 4; k++) {
      if (xs[k] < minX) minX = xs[k];
      if (xs[k] > maxX) maxX = xs[k];
      if (ys[k] < minY) minY = ys[k];
      if (ys[k] > maxY) maxY = ys[k];
    }
    const ix0 = Math.max(0, ixOf(minX - cell));
    const ix1 = Math.min(n - 1, ixOf(maxX + cell));
    const iy0 = Math.max(0, iyOf(minY - cell));
    const iy1 = Math.min(n - 1, iyOf(maxY + cell));
    for (let iy = iy0; iy <= iy1; iy++) {
      const cy = originY + (iy + 0.5) * cell;
      for (let ix = ix0; ix <= ix1; ix++) {
        const i = iy * n + ix;
        if (mask[i] === 1 || mask[i] === 3) continue;
        const cx = originX + (ix + 0.5) * cell;
        const vx = cx - x;
        const vy = cy - y;
        const along = vx * ux + vy * uy;
        if (along > alongHalf || along < -alongHalf) continue;
        const side = vx * lx + vy * ly;
        if (side > reach || side < -reach) continue;
        const perp = side < 0 ? -side : side;
        if (perp > nearest[i]) continue;
        if (perp === nearest[i] && !(claim[i] === 2 && side <= BANK_INSET)) continue;
        nearest[i] = perp;
        claim[i] = side > BANK_INSET ? 2 : 0;
      }
    }
  }
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] === 1 || mask[i] === 3) continue;
    if (claim[i] === 2) mask[i] = 2;
  }

  // A tongue of land with water on both sides is a slip or a mole.
  // Put it back at sea level. Real land has water on one side only.
  const reach = Math.max(2, Math.round(34 / cell));
  const demote = [];
  function hitsWater(ix, iy, dx, dy) {
    for (let s = 1; s <= reach; s++) {
      const idx = at(ix + dx * s, iy + dy * s);
      if (idx < 0) return false;
      if (mask[idx] === 1) return true;
    }
    return false;
  }
  for (let iy = 0; iy < n; iy++) {
    for (let ix = 0; ix < n; ix++) {
      const i = iy * n + ix;
      if (mask[i] !== 2) continue;
      const across = (hitsWater(ix, iy, 1, 0) && hitsWater(ix, iy, -1, 0))
        || (hitsWater(ix, iy, 0, 1) && hitsWater(ix, iy, 0, -1));
      if (across) demote.push(i);
    }
  }
  for (const i of demote) {
    mask[i] = 0;
    height[i] = 0;
  }

  // Fill pinholes in the plateau. A basin is not a pinhole: it touches water
  // or open sea, not land on three sides, so it stays at sea level.
  for (let pass = 0; pass < 2; pass++) {
    const fill = [];
    for (let iy = 1; iy < n - 1; iy++) {
      for (let ix = 1; ix < n - 1; ix++) {
        const i = iy * n + ix;
        if (mask[i] !== 0) continue;
        let landNbr = 0;
        if (mask[i - 1] === 2 || mask[i - 1] === 3) landNbr++;
        if (mask[i + 1] === 2 || mask[i + 1] === 3) landNbr++;
        if (mask[i - n] === 2 || mask[i - n] === 3) landNbr++;
        if (mask[i + n] === 2 || mask[i + n] === 3) landNbr++;
        if (landNbr >= 3) fill.push(i);
      }
    }
    for (const i of fill) mask[i] = 2;
  }

  // Height follows distance to the water, so crossing rays cannot wrinkle it.
  const distGrid = new Int16Array(n * n);
  distGrid.fill(-1);
  const dq = [];
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] === 2 || mask[i] === 3) continue;
    distGrid[i] = 0;
    dq.push(i);
  }
  let head = 0;
  while (head < dq.length) {
    const cur = dq[head++];
    const next = distGrid[cur] + 1;
    const cx0 = cur % n;
    const cy0 = (cur / n) | 0;
    if (cx0 > 0) grow(cur - 1, next);
    if (cx0 + 1 < n) grow(cur + 1, next);
    if (cy0 > 0) grow(cur - n, next);
    if (cy0 + 1 < n) grow(cur + n, next);
  }
  function grow(idx, next) {
    if (distGrid[idx] >= 0) return;
    if (mask[idx] !== 2 && mask[idx] !== 3) return;
    distGrid[idx] = next;
    dq.push(idx);
  }
  let usedElevation = false;
  const fromDem = new Uint8Array(n * n);
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] !== 2 && mask[i] !== 3) {
      height[i] = 0;
      continue;
    }
    const metres = distGrid[i] * cell;
    const bank = metres <= BANK_INSET
      ? 0
      : BANK_H * smoothstep01(Math.min(1, (metres - BANK_INSET) / BANK_RUN));
    const ix = i % n;
    const iy = (i / n) | 0;
    // One reading at the cell. A neighbourhood max pulled cliff tops onto
    // the shoreline and turned a hill into a wall of shards.
    let dem = null;
    if (elevationAt) {
      const h = elevationAt(originX + (ix + 0.5) * cell, originY + (iy + 0.5) * cell);
      if (h >= 1 && h <= 9000) dem = h;
    }
    if (dem != null) {
      height[i] = dem;
      fromDem[i] = 1;
      usedElevation = true;
    } else height[i] = bank;
  }
  if (usedElevation) {
    smoothDem(height, fromDem, n, at);
    smoothDem(height, fromDem, n, at);
  }

  function heightAt(ix, iy) {
    const i = at(ix, iy);
    if (i < 0 || (mask[i] !== 2 && mask[i] !== 3)) return 0;
    return height[i];
  }

  function sample(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
    // A point on a water cell is exactly sea level. Blending it with the
    // bank would tilt the water in the photo.
    const here = at(ixOf(x), iyOf(y));
    if (here < 0 || (mask[here] !== 2 && mask[here] !== 3) || !(height[here] > 0)) return 0;
    const gx = (x - originX) / cell - 0.5;
    const gy = (y - originY) / cell - 0.5;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const tx = gx - x0;
    const ty = gy - y0;
    const h00 = heightAt(x0, y0);
    const h10 = heightAt(x0 + 1, y0);
    const h01 = heightAt(x0, y0 + 1);
    const h11 = heightAt(x0 + 1, y0 + 1);
    let v = (h00 * (1 - tx) + h10 * tx) * (1 - ty) + (h01 * (1 - tx) + h11 * tx) * ty;
    const edge = Math.min(x - originX, originX + n * cell - x, y - originY, originY + n * cell - y);
    if (edge < 48) v *= smoothstep01(Math.max(0, edge) / 48);
    return v > 0.05 ? v : 0;
  }

  // Land cells and the painted water band only cover a strip along the
  // coast. Everything past that is classified by which of those is closer,
  // so open water stays water and the ground inland of the strip stays land.
  const distL = new Int32Array(n * n);
  const distW = new Int32Array(n * n);
  distL.fill(1e9);
  distW.fill(1e9);
  const qL = [];
  const qW = [];
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] === 2 || mask[i] === 3) {
      distL[i] = 0;
      qL.push(i);
    } else if (mask[i] === 1) {
      distW[i] = 0;
      qW.push(i);
    }
  }
  function spread(queue, dist) {
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      const next = dist[cur] + 1;
      const cx0 = cur % n;
      const cy0 = (cur / n) | 0;
      const stepTo = (idx) => {
        if (dist[idx] <= next) return;
        dist[idx] = next;
        queue.push(idx);
      };
      if (cx0 > 0) stepTo(cur - 1);
      if (cx0 + 1 < n) stepTo(cur + 1);
      if (cy0 > 0) stepTo(cur - n);
      if (cy0 + 1 < n) stepTo(cur + n);
    }
  }
  spread(qL, distL);
  spread(qW, distW);

  // true on land, false on water, null outside this field.
  function isLand(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const i = at(ixOf(x), iyOf(y));
    if (i < 0) return null;
    if (distL[i] === 1e9 && distW[i] === 1e9) return null;
    return distL[i] < distW[i];
  }

  return {
    sample,
    isLand,
    elevation: usedElevation,
    bounds: { minX: originX, minY: originY, maxX: originX + n * cell, maxY: originY + n * cell }
  };
}

// Two light passes hide the steps of a 30 m elevation pixel without
// pulling a cliff down onto a flat bank or out over the water.
function smoothDem(height, fromDem, n, at) {
  const src = height.slice();
  for (let iy = 0; iy < n; iy++) {
    for (let ix = 0; ix < n; ix++) {
      const i = iy * n + ix;
      if (!fromDem[i]) continue;
      let sum = 0;
      let w = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const j = at(ix + dx, iy + dy);
          if (j < 0 || !fromDem[j]) continue;
          const weight = dx === 0 && dy === 0 ? 2 : 1;
          sum += src[j] * weight;
          w += weight;
        }
      }
      if (w > 0) height[i] = sum / w;
    }
  }
}

/**
 * Turn Overpass `way` elements into mesh buffers and tree positions.
 * `center` is track meters. Anything outside `radius` is dropped.
 */
export function buildShoreModel(elements, geo, center, radius = LOAD_RADIUS, elevationAt = null) {
  const shore = new Mesh();
  const pads = new Mesh();
  const woods = new Mesh();
  const blocks = new Mesh();
  const trees = [];
  const shorePts = [];
  const cx = center.x;
  const cy = center.y;

  const coasts = [];
  const islands = [];
  const waters = [];
  const flats = [];
  const forests = [];
  const buildings = [];

  for (const el of elements || []) {
    if (el.type && el.type !== 'way') continue;
    const tags = el.tags || {};
    const pts = wayPoints(el, geo);
    if (!pts) continue;
    const mole = tags.man_made === 'breakwater' || tags.man_made === 'groyne'
      || tags.man_made === 'pier' || tags.waterway === 'dock';
    if (mole) {
      flats.push(pts);
      continue;
    }
    if (tags.natural === 'coastline' || tags.place === 'island' || tags.place === 'islet') {
      if (isClosed(pts) && Math.abs(shoelace(ringOpen(pts))) < ISLAND_MAX_AREA) islands.push(pts);
      else if (tags.natural === 'coastline') coasts.push(pts);
    } else if (tags.natural === 'water') {
      if (tags.water === 'wastewater' || tags.leisure === 'swimming_pool') continue;
      if (isClosed(pts)) waters.push(pts);
    } else if (tags.landuse === 'forest' || tags.natural === 'wood' || tags.natural === 'scrub') {
      if (isClosed(pts)) forests.push({ pts, scrub: tags.natural === 'scrub' });
    } else if (tags.building && tags.building !== 'no') {
      if (tags.location === 'underground') continue;
      if (isClosed(pts)) buildings.push({ pts, tags });
    }
  }

  const coastLines = [];
  const islandRings = [];
  const waterRings = [];

  for (const pts of islands) {
    const ring = simplifyRing(pts, 8, 80);
    if (ring.length < 3) continue;
    if (nearCenter(ring, cx, cy) > (radius + 80) ** 2) continue;
    islandRings.push(ring);
    sampleLine(ring.concat(ring[0]), 18, shorePts);
  }

  const folded = [];
  for (const pts of coasts) {
    for (const run of clipRuns(pts, cx, cy, radius + 40)) {
      const line = simplifyPolyline(run, 10);
      if (line.length < 2) continue;
      const len = polyLength(line);
      const span = dist(line[0], line[line.length - 1]);
      // Out and back along a mole or a traced harbor: land-on-the-left
      // points into the sea for half the stroke. Treat it as a breakwater.
      if (len > 180 && span < 130 && span < len * 0.45) {
        folded.push(line);
        continue;
      }
      coastLines.push(line);
      sampleLine(line, 18, shorePts);
    }
  }

  for (const pts of waters) {
    const area = Math.abs(shoelace(ringOpen(pts)));
    if (area < WATER_MIN_AREA || area > 8e6) continue;
    const ring = simplifyRing(pts, 10, 100);
    if (ring.length < 3) continue;
    waterRings.push(ring);
    sampleLine(ring.concat(ring[0]), 18, shorePts);
  }

  const flatLines = [];
  for (const line of folded) flatLines.push(line);
  for (const pts of flats) {
    const line = isClosed(pts) ? simplifyRing(pts, 6, 80) : simplifyPolyline(pts, 6);
    if (line.length >= 2) flatLines.push(line.length > 2 && isClosed(pts) ? line.concat(line[0]) : line);
  }

  const field = buildLandField(coastLines, islandRings, waterRings, cx, cy, radius, flatLines, elevationAt);
  const index = new ShoreIndex(shorePts, 36);

  const forestKept = forests
    .map(f => ({ ...f, d: nearCenter(f.pts, cx, cy) }))
    .filter(f => f.d < (radius + 60) ** 2)
    .sort((a, b) => a.d - b.d)
    .slice(0, FOREST_MAX);

  for (const f of forestKept) {
    const ring = simplifyRing(f.pts, f.scrub ? 16 : 14, 70);
    if (ring.length < 3) continue;
    const h = f.scrub ? SCRUB_H : FOREST_H;
    const tint = jitter(FOREST, ring[0].x, ring[0].y, 0.08);
    const top = jitter(FOREST_TOP, ring[0].x, ring[0].y, 0.08);
    extrudeOnLand(woods, ring, h, tint, top, field);
    if (f.scrub || trees.length >= TREE_MAX) continue;
    const edge = ring.concat(ring[0]);
    const samples = [];
    sampleLine(edge, TREE_STEP, samples);
    for (const p of samples) {
      if (trees.length >= TREE_MAX) break;
      const shoreP = index.nearest(p, TREE_REACH);
      if (!shoreP) continue;
      const dx = shoreP.x - p.x;
      const dy = shoreP.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      // Stand the pine just in front of the canopy, on the water side,
      // so the crown clears the green mass instead of sitting inside it.
      const stand = { x: p.x + dx / len * 7, y: p.y + dy / len * 7 };
      if ((stand.x - cx) ** 2 + (stand.y - cy) ** 2 > radius ** 2) continue;
      const ground = field.sample(stand.x, stand.y);
      trees.push({
        x: stand.x,
        y: stand.y,
        z: ground > 0.05 ? ground + 0.2 : 0,
        scale: 0.82 + hash01(p.x, p.y) * 0.4,
        shade: 0.85 + hash01(p.y, p.x) * 0.3
      });
    }
  }

  const blocksKept = buildings
    .map(b => ({ ...b, d: nearCenter(b.pts, cx, cy) }))
    .filter(b => b.d < radius ** 2)
    .sort((a, b) => a.d - b.d)
    .slice(0, BUILDING_MAX);

  for (const b of blocksKept) {
    const ring = simplifyRing(b.pts, 1.2, 24);
    if (ring.length < 3) continue;
    const area = Math.abs(shoelace(ring));
    if (area < 12 || area > 20000) continue;
    const mark = isLandmark(b.tags);
    let h = parseHeight(b.tags);
    if (!(h > 0)) h = mark ? 16 : 8;
    else if (mark && h < 16) h = 16;
    const c = centroid(ring);
    const wallColor = jitter(mark ? LANDMARK : BUILDING, c.x, c.y, 0.06);
    const roofColor = jitter(mark ? LANDMARK_TOP : BUILDING_TOP, c.x, c.y, 0.05);
    extrudeOnLand(blocks, ring, h, wallColor, roofColor, field);
  }

  return {
    shore, pads, woods, blocks, trees, field,
    counts: {
      islands: islands.length,
      coasts: coasts.length,
      waters: waters.length,
      forests: forestKept.length,
      buildings: blocksKept.length,
      trees: trees.length,
      elevation: !!field.elevation
    }
  };
}

export const SHORE_RADIUS_M = LOAD_RADIUS;

const KEEP_NATURAL = new Set(['coastline', 'water', 'wood', 'scrub']);

function xmlAttr(head, name) {
  const needle = name + '="';
  const at = head.indexOf(needle);
  if (at < 0) return '';
  const start = at + needle.length;
  const end = head.indexOf('"', start);
  return end < 0 ? '' : head.slice(start, end);
}

function xmlUnescape(value) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function keepTags(tags) {
  if (KEEP_NATURAL.has(tags.natural)) return true;
  if (tags.place === 'island' || tags.place === 'islet') return true;
  if (tags.landuse === 'forest') return true;
  if (tags.man_made === 'breakwater' || tags.man_made === 'groyne' || tags.man_made === 'pier') return true;
  if (tags.waterway === 'dock') return true;
  return !!(tags.building && tags.building !== 'no');
}

/**
 * The OSM map call returns every object in a box. Keep the ways the shore
 * mesh can draw, in the same shape an Overpass `out geom` element has.
 */
export function osmMapToElements(xml) {
  const nodes = new Map();
  const elements = [];
  const tagRe = /<tag\b([^>]*?)\/>/g;
  const ndRe = /<nd\b([^>]*?)\/>/g;
  let i = 0;
  while (i < xml.length) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) break;
    const kind = xml.slice(lt + 1, lt + 5);
    if (kind === 'node') {
      const gt = xml.indexOf('>', lt);
      if (gt < 0) break;
      const head = xml.slice(lt, gt);
      const id = xmlAttr(head, 'id');
      const lat = xmlAttr(head, 'lat');
      const lon = xmlAttr(head, 'lon');
      if (id && lat && lon) nodes.set(id, { lat: Number(lat), lon: Number(lon) });
      i = gt + 1;
      continue;
    }
    if (kind === 'way ') {
      const end = xml.indexOf('</way>', lt);
      if (end < 0) break;
      const body = xml.slice(lt, end);
      const tags = {};
      tagRe.lastIndex = 0;
      let tag;
      while ((tag = tagRe.exec(body))) {
        const k = xmlUnescape(xmlAttr(tag[1], 'k'));
        const v = xmlUnescape(xmlAttr(tag[1], 'v'));
        if (k) tags[k] = v;
      }
      if (keepTags(tags)) {
        const geometry = [];
        ndRe.lastIndex = 0;
        let nd;
        while ((nd = ndRe.exec(body))) {
          const node = nodes.get(xmlAttr(nd[1], 'ref'));
          if (node) geometry.push(node);
        }
        if (geometry.length >= 2) elements.push({ type: 'way', id: xmlAttr(body, 'id'), tags, geometry });
      }
      i = end + 6;
      continue;
    }
    i = lt + 1;
  }
  return elements;
}
