////////////////////////////////////////////////////////////
// shoreGeom.js — meshes for the chase-view shore.
//
// OpenStreetMap ways become a few plain meshes: a low wall along the
// coast, building boxes for the skyline, a solid canopy for woods, and
// a row of simple trees where that wood meets the water. Coordinates
// stay in track meters (x east, y north, z up) so the renderer can
// project them with the same geo transform as the board.
////////////////////////////////////////////////////////////

import { latLngToMeters } from './trackSchema.js';

const SHORE_H = 5.5;
const SHORE_W = 14;
const ISLAND_H = 4.5;
const ISLAND_MAX_AREA = 1.2e6;
const WATER_H = 4.5;
const WATER_W = 10;
const WATER_MIN_AREA = 400;
const FOREST_H = 14;
const SCRUB_H = 6;
const TREE_REACH = 42;
const TREE_STEP = 16;
const TREE_MAX = 640;
const BUILDING_MAX = 1500;
const FOREST_MAX = 260;
const LOAD_RADIUS = 1500;

const SHORE = [0.62, 0.57, 0.48];
const SHORE_TOP = [0.76, 0.71, 0.60];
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

/** Vertical quad. `out` is the horizontal normal that should face outward. */
function wall(mesh, a, b, z0, z1, color, outX, outY) {
  const a0 = v3(a.x, a.y, z0);
  const b0 = v3(b.x, b.y, z0);
  const a1 = v3(a.x, a.y, z1);
  const b1 = v3(b.x, b.y, z1);
  const n = triNormal(a0, b0, b1);
  if (!n) return;
  if (n.x * outX + n.y * outY < 0) mesh.add(a0, a1, b1, color), mesh.add(a0, b1, b0, color);
  else mesh.add(a0, b0, b1, color), mesh.add(a0, b1, a1, color);
}

function cap(mesh, ring, z, color) {
  const tris = triangulate(ring);
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i];
    const b = tris[i + 1];
    const c = tris[i + 2];
    mesh.up(v3(a.x, a.y, z), v3(b.x, b.y, z), v3(c.x, c.y, z), color);
  }
}

function wallsAround(mesh, ring, z0, z1, color) {
  const open = ringOpen(ring);
  const ccw = shoelace(open) > 0;
  for (let i = 0; i < open.length; i++) {
    const a = open[i];
    const b = open[(i + 1) % open.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    // CCW interior is on the left, so the outward normal points right.
    const sign = ccw ? 1 : -1;
    wall(mesh, a, b, z0, z1, color, sign * dy / len, sign * -dx / len);
  }
}

function offsetSide(pts, closed, dist, left) {
  const n = pts.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const next = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    let dx = next.x - prev.x;
    let dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const sx = left ? -dy : dy;
    const sy = left ? dx : -dx;
    out.push({ x: pts[i].x + sx * dist, y: pts[i].y + sy * dist });
  }
  return out;
}

function ribbon(mesh, line, width, height, color, top, landOnLeft) {
  if (line.length < 2) return;
  const land = offsetSide(line, false, width, landOnLeft);
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i];
    const b = line[i + 1];
    const oa = land[i];
    const ob = land[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    // Water-facing normal points away from the land offset.
    const wx = landOnLeft ? dy / len : -dy / len;
    const wy = landOnLeft ? -dx / len : dx / len;
    wall(mesh, a, b, 0, height, color, wx, wy);
    const lx = -wx;
    const ly = -wy;
    wall(mesh, oa, ob, 0, height, color, lx, ly);
    mesh.up(v3(a.x, a.y, height), v3(oa.x, oa.y, height), v3(ob.x, ob.y, height), top);
    mesh.up(v3(a.x, a.y, height), v3(ob.x, ob.y, height), v3(b.x, b.y, height), top);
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

/**
 * Turn Overpass `way` elements into mesh buffers and tree positions.
 * `center` is track meters. Anything outside `radius` is dropped.
 */
export function buildShoreModel(elements, geo, center, radius = LOAD_RADIUS) {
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
  const forests = [];
  const buildings = [];

  for (const el of elements || []) {
    if (el.type && el.type !== 'way') continue;
    const tags = el.tags || {};
    const pts = wayPoints(el, geo);
    if (!pts) continue;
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

  for (const pts of islands) {
    const ring = simplifyRing(pts, 8, 80);
    if (ring.length < 3) continue;
    if (nearCenter(ring, cx, cy) > (radius + 80) ** 2) continue;
    wallsAround(shore, ring, 0, ISLAND_H, SHORE);
    cap(pads, ring, ISLAND_H, SHORE_TOP);
    sampleLine(ring.concat(ring[0]), 18, shorePts);
  }

  for (const pts of coasts) {
    for (const run of clipRuns(pts, cx, cy, radius + 40)) {
      const line = simplifyPolyline(run, 10);
      if (line.length < 2) continue;
      ribbon(shore, line, SHORE_W, SHORE_H, SHORE, SHORE_TOP, true);
      sampleLine(line, 18, shorePts);
    }
  }

  for (const pts of waters) {
    const area = Math.abs(shoelace(ringOpen(pts)));
    if (area < WATER_MIN_AREA || area > 8e6) continue;
    const ring = simplifyRing(pts, 10, 100);
    if (ring.length < 3) continue;
    // A counter-clockwise water ring has the water on the left, so the
    // land — and the wall — sits on the right.
    const landOnLeft = shoelace(ring) < 0;
    for (const run of clipRuns(ring.concat(ring[0]), cx, cy, radius + 40)) {
      const line = simplifyPolyline(run, 10);
      if (line.length < 2) continue;
      ribbon(shore, line, WATER_W, WATER_H, SHORE, SHORE_TOP, landOnLeft);
      sampleLine(line, 18, shorePts);
    }
  }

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
    wallsAround(woods, ring, 0, h, tint);
    cap(woods, ring, h, top);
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
      trees.push({
        x: stand.x,
        y: stand.y,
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
    wallsAround(blocks, ring, 0, h, wallColor);
    cap(blocks, ring, h, roofColor);
  }

  return {
    shore, pads, woods, blocks, trees,
    counts: {
      islands: islands.length,
      coasts: coasts.length,
      waters: waters.length,
      forests: forestKept.length,
      buildings: blocksKept.length,
      trees: trees.length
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
