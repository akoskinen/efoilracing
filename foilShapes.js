////////////////////////////////////////////////////////////
// foilShapes.js — the wings and the fixed propeller, in 3D.
//
// Each wing's outline was read off Lift's own picture of it from above
// (26 December 2026), and its span worked out from that outline and its area,
// so the sizes are real: the 105 Havoc is 69 cm across, the 90 Vario 80. The
// 120 High Aspect has its area and aspect ratio printed on it, which make 89
// (28 December 2026, as the Florence 21 X). The rest is by eye from the
// pictures: how thick they are, how far the tips hang down, and the small
// turned-down tips of the 31 Flow and the 33 Carve.
//
// A front wing is one piece with the fuselage under the mast. The back wing's
// own stem plugs into that, so its length belongs to the back wing.
//
// In the model of the board (chaseBoard3d.js): units of half a metre, +X to
// starboard, +Y up, +Z to the nose, the mast's middle at z = 0.
////////////////////////////////////////////////////////////

import { PROP } from './propeller.js';

const CM = 0.02;               // model units in a centimetre
const NOSE = 0.5;              // the front wing's leading edge
const JOINT = -0.31;           // where the back wing's stem goes in
const WING_Y = 0.019;

// Out from the middle (0..1), then the leading and trailing edge, in spans.
const U = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.975, 1];
const OUTLINES = {
  havoc105: [[0, 0.0047, 0.012, 0.0219, 0.0333, 0.0458, 0.0598, 0.076, 0.0947, 0.1165, 0.1311, 0.141, 0.1608],
    [0.2024, 0.2003, 0.1998, 0.1993, 0.1972, 0.1961, 0.1946, 0.1956, 0.1956, 0.1935, 0.1883, 0.1831, 0.1681]],
  surf100: [[0, 0.0048, 0.0138, 0.0261, 0.0394, 0.0561, 0.0746, 0.0946, 0.1179, 0.1454, 0.163, 0.1744, 0.192],
    [0.2252, 0.224, 0.2229, 0.2224, 0.2229, 0.2248, 0.2267, 0.2296, 0.2329, 0.2338, 0.2305, 0.2258, 0.2129]],
  lcx72: [[0, 0.0037, 0.0105, 0.0195, 0.0292, 0.0412, 0.0555, 0.0705, 0.087, 0.1079, 0.1207, 0.1304, 0.1462],
    [0.1544, 0.1544, 0.1544, 0.1544, 0.1559, 0.1574, 0.1589, 0.1627, 0.1664, 0.1679, 0.1664, 0.1634, 0.1529]],
  vario90: [[0, 0.0033, 0.0081, 0.0147, 0.0225, 0.0311, 0.0406, 0.0517, 0.0634, 0.0779, 0.087, 0.0934, 0.1032],
    [0.1258, 0.1254, 0.1249, 0.1251, 0.1251, 0.1254, 0.126, 0.1274, 0.1288, 0.1285, 0.126, 0.1229, 0.1151]],
  high120: [[0, 0.003, 0.0082, 0.0148, 0.0226, 0.0322, 0.0422, 0.0544, 0.067, 0.0831, 0.0935, 0.1005, 0.1109],
    [0.141, 0.141, 0.1405, 0.1397, 0.1392, 0.1388, 0.1388, 0.1397, 0.1401, 0.1388, 0.1349, 0.131, 0.124]],
  flo21x: [[0, 0.004, 0.0103, 0.0205, 0.0307, 0.0428, 0.0559, 0.0705, 0.0874, 0.1083, 0.1214, 0.1302, 0.1438],
    [0.1785, 0.1782, 0.1773, 0.1763, 0.1763, 0.1768, 0.1777, 0.1792, 0.1802, 0.1792, 0.1763, 0.1729, 0.1622]],
  glide25: [[0, 0.0038, 0.0118, 0.0223, 0.0342, 0.0471, 0.0625, 0.0789, 0.0987, 0.1216, 0.1365, 0.1464, 0.1633],
    [0.201, 0.2005, 0.1995, 0.1985, 0.198, 0.1985, 0.2, 0.2015, 0.2035, 0.2035, 0.199, 0.1931, 0.1792]],
  flow31: [[0, 0.0028, 0.0085, 0.015, 0.0243, 0.0326, 0.0437, 0.0558, 0.0706, 0.0891, 0.1002, 0.1095, 0.128],
    [0.1835, 0.1835, 0.1817, 0.1798, 0.1789, 0.1789, 0.1789, 0.1789, 0.1798, 0.1808, 0.1761, 0.1696, 0.1585]],
  carve33: [[0, 0.0039, 0.0129, 0.0249, 0.0382, 0.0535, 0.0709, 0.0902, 0.1135, 0.1422, 0.1602, 0.1729, 0.1915],
    [0.2322, 0.2309, 0.2295, 0.2282, 0.2275, 0.2269, 0.2262, 0.2269, 0.2289, 0.2315, 0.2295, 0.2262, 0.2135]],
  glide36: [[0, 0.0031, 0.0094, 0.0174, 0.0265, 0.037, 0.0485, 0.0626, 0.0786, 0.0982, 0.1107, 0.1202, 0.1388],
    [0.183, 0.184, 0.186, 0.1864, 0.1885, 0.1885, 0.19, 0.191, 0.192, 0.1935, 0.191, 0.1874, 0.1749]],
  surf38: [[0, 0.0032, 0.0095, 0.0185, 0.028, 0.0382, 0.0504, 0.0631, 0.0784, 0.0982, 0.111, 0.1199, 0.139],
    [0.1856, 0.1856, 0.1849, 0.1843, 0.1843, 0.1843, 0.1856, 0.1868, 0.1894, 0.1894, 0.1862, 0.1817, 0.1652]]
};

/**
 * Span and how far the tips hang (cm), how thick against its chord, `stem`
 * from the joint to the back wing's leading edge, and `fold`, the height of
 * bent tips (cm). With `up` the whole wing is the other way up and they are
 * winglets, as on the 31 Flow and 33 Carve (Antti).
 */
export const WING_SIZES = {
  havoc105: { span: 68.9, droop: 4.2, thick: 0.115 },
  surf100: { span: 63.5, droop: 5, thick: 0.135 },
  lcx72: { span: 65.1, droop: 3.6, thick: 0.1 },
  vario90: { span: 80.5, droop: 3.6, thick: 0.115 },
  high120: { span: 88.9, droop: 4.5, thick: 0.12 },
  flo21x: { span: 32.6, droop: 1, thick: 0.09, stem: 21.3 },
  glide25: { span: 33.5, droop: 1, thick: 0.09, stem: 18.2 },
  flow31: { span: 37.9, droop: 0.8, thick: 0.09, stem: 23.7, fold: 1.3, up: true },
  carve33: { span: 36, droop: 0.8, thick: 0.09, stem: 16.2, fold: 1.3, up: true },
  glide36: { span: 40.3, droop: 1.1, thick: 0.09, stem: 21.9 },
  surf38: { span: 41.8, droop: 1.3, thick: 0.095, stem: 20.4 }
};

/** Half a front wing's span, how far its tip hangs, and how far ahead of the mast it is, metres. */
export function wingTip(id) {
  const { span, droop } = WING_SIZES[id];
  const [lead, trail] = OUTLINES[id];
  const mid = (lead[lead.length - 1] + trail[trail.length - 1]) / 2;
  return { id, halfM: span / 200, droopM: droop / 100, aheadM: NOSE / 2 - mid * span / 100 };
}

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (lo, hi, v) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };

// Between the measured spots a smooth curve, level across the middle.
function along(list, u) {
  let i = 1;
  while (i < U.length - 1 && u > U[i]) i++;
  const [a, b] = [U[i - 1], U[i]];
  const w = b - a;
  const t = (u - a) / w;
  const rise = (list[i] - list[i - 1]) / w;
  const slope = k => k <= 0 ? 0 : k >= U.length - 1 ? rise : ((list[k + 1] - list[k]) / (U[k + 1] - U[k]) + (list[k] - list[k - 1]) / (U[k] - U[k - 1])) / 2;
  const [m, n] = [slope(i - 1) * w, slope(i) * w];
  return (2 * t ** 3 - 3 * t * t + 1) * list[i - 1] + (t ** 3 - 2 * t * t + t) * m + (3 * t * t - 2 * t ** 3) * list[i] + (t ** 3 - t * t) * n;
}

/**
 * Where a front wing leaned over cuts the surface, or null with its high tip
 * still under. `rise` { out, up, ahead } is how much higher a metre toward that
 * tip, a metre of mast and a metre toward the nose are, and `depthM` how far the
 * middle of the wing is under. In metres from there: `outM` along the wing, `upM`,
 * and the cut from `leadM` back to `trailM`, both ahead of the mast. `tipM` is
 * how far the tip stands out of the water, and `downM` how much wing is left
 * between the cut and the middle.
 */
export function wingCut(id, rise, depthM) {
  const { span, droop } = WING_SIZES[id];
  const [lead, trail] = OUTLINES[id];
  const size = span / 100;
  const at = u => {
    const leadM = NOSE / 2 - along(lead, u) * size;
    const trailM = NOSE / 2 - along(trail, u) * size;
    const outM = u * size / 2;
    const upM = WING_Y / 2 - droop / 100 * u ** 2.2;
    return { outM, upM, leadM, trailM, z: outM * rise.out + upM * rise.up + (leadM + trailM) / 2 * rise.ahead - depthM };
  };
  const end = at(1);
  if (!(end.z > 0)) return null;
  // The cut nearest the tip, then halved down to less than a millimetre.
  let wet = 1;
  let dry = 1;
  while (wet > 0 && at(wet).z > 0) { dry = wet; wet -= 0.05; }
  if (wet <= 0) return null;
  for (let i = 0; i < 8; i++) {
    const mid = (wet + dry) / 2;
    if (at(mid).z > 0) dry = mid;
    else wet = mid;
  }
  const { outM, upM, leadM, trailM } = at(dry);
  return { outM, upM, leadM, trailM, tipM: end.z, downM: outM };
}

// The weave: this many squares of the carbon picture to a model unit.
const WEAVE = 48;

function shape() {
  const out = { pos: [], nor: [], uv: [], index: [] };
  /** A closed skin over rings of points, all alike in number, with flat ends. */
  out.loft = rings => {
    const n = rings[0].length;
    const first = out.pos.length / 3;
    const tris = [];
    const push = p => {
      out.pos.push(...p);
      out.uv.push(p[0] * WEAVE, (p[2] + p[1]) * WEAVE);
      return out.pos.length / 3 - 1;
    };
    rings.forEach(ring => ring.forEach(push));
    const at = (i, k) => first + i * n + k % n;
    for (let i = 1; i < rings.length; i++) {
      for (let k = 0; k < n; k++) tris.push([at(i - 1, k), at(i - 1, k + 1), at(i, k)], [at(i - 1, k + 1), at(i, k + 1), at(i, k)]);
    }
    for (const i of [0, rings.length - 1]) {
      const mine = rings[i].map(push);
      const hub = push([0, 1, 2].map(c => rings[i].reduce((s, p) => s + p[c], 0) / n));
      for (let k = 0; k < n; k++) {
        const t = [hub, mine[k], mine[(k + 1) % n]];
        tris.push(i ? t : t.reverse());
      }
    }
    const P = i => [out.pos[i * 3], out.pos[i * 3 + 1], out.pos[i * 3 + 2]];
    const cross = ([a, b, c]) => {
      const [p, q, r] = [P(a), P(b), P(c)];
      const [x, y] = [[q[0] - p[0], q[1] - p[1], q[2] - p[2]], [r[0] - p[0], r[1] - p[1], r[2] - p[2]]];
      return [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    };
    // Which way round is outside: by the volume it holds.
    const o = P(first);
    const volume = tris.reduce((s, t) => { const f = cross(t); const p = P(t[0]); return s + f[0] * (p[0] - o[0]) + f[1] * (p[1] - o[1]) + f[2] * (p[2] - o[2]); }, 0);
    if (volume < 0) tris.forEach(t => t.reverse());
    while (out.nor.length < out.pos.length) out.nor.push(0);
    for (const t of tris) {
      const f = cross(t);
      for (const i of t) for (let c = 0; c < 3; c++) out.nor[i * 3 + c] += f[c];
      out.index.push(...t);
    }
    for (let i = first * 3; i < out.nor.length; i += 3) {
      const l = Math.hypot(out.nor[i], out.nor[i + 1], out.nor[i + 2]) || 1;
      for (let c = 0; c < 3; c++) out.nor[i + c] /= l;
    }
  };
  return out;
}

const done = s => ({
  pos: new Float32Array(s.pos), nor: new Float32Array(s.nor), uv: new Float32Array(s.uv), index: new Uint16Array(s.index)
});

// One wing section, from the trailing edge over the top to the nose and back under.
const SIDE = 13;
function section(chord, thick, camber) {
  const ring = [];
  for (let k = 0; k < SIDE * 2; k++) {
    const a = k / (SIDE * 2) * 2 * Math.PI;
    const c = (1 + Math.cos(a)) / 2;       // 1 at the trailing edge, 0 at the nose
    const half = 5 * thick * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4) + 0.0035;
    const bend = camber * 4 * c * (1 - c);
    ring.push([c * chord, (bend + Math.sign(Math.sin(a) || 0) * half) * chord]);
  }
  return ring;
}

const HALF_STEPS = 26;
function wing(s, id, nose, y) {
  const { span, droop, thick, fold = 0, up = false } = WING_SIZES[id];
  const way = up ? 1 : -1;
  const [lead, trail] = OUTLINES[id];
  const size = span * CM;
  const rings = [];
  for (let i = -HALF_STEPS; i <= HALF_STEPS; i++) {
    // Closer together toward the tips, where the outline turns.
    const u = Math.sin(Math.abs(i) / HALF_STEPS * Math.PI / 2);
    const [a, b] = [along(lead, u), along(trail, u)];
    // Rounded off to nothing over the last bit.
    const end = Math.sqrt(Math.max(0, 1 - Math.max(0, (u - 0.965) / 0.035) ** 2));
    const mid = mix(a, b, 0.55);
    const chord = (b - a) * mix(0.35, 1, end) * size;
    const front = nose - mix(mid, a, mix(0.35, 1, end)) * size;
    // Fuller where it meets the fuselage.
    const t = thick * (1 + 0.35 * Math.exp(-((u * span / 2.6) ** 2))) * mix(0.25, 1, end) * mix(1, 0.8, u);
    const f = fold ? smooth(0.86, 1, u) ** 1.5 : 0;
    const side = Math.sign(i) * (u * size / 2 - f * fold * CM * 0.45);
    const high = y + way * (droop * CM * u ** 2.2 + f * fold * CM);
    rings.push(section(chord, t, -way * 0.018).map(([c, h]) => [side, high + h, front - c]));
  }
  s.loft(rings);
}

// A stem of rounded boxes: [z, top, bottom, half the width].
const ROUND = 24;
const stem = (s, spots) => s.loft(spots.map(([z, top, bottom, half]) => Array.from({ length: ROUND }, (_, k) => {
  const a = k / ROUND * 2 * Math.PI;
  const soft = v => Math.sign(v) * Math.abs(v) ** 0.75;
  return [soft(Math.cos(a)) * half, (top + bottom) / 2 + soft(Math.sin(a)) * (top - bottom) / 2, z];
})));

export function frontWingShape(id) {
  const s = shape();
  wing(s, id, NOSE, WING_Y);
  stem(s, [[0.455, 0.030, 0.014, 0.004], [0.43, 0.036, 0.008, 0.010], [0.38, 0.047, 0.001, 0.018], [0.31, 0.060, -0.003, 0.025], [0.22, 0.072, -0.005, 0.030],
    [0.13, 0.080, -0.006, 0.031], [-0.05, 0.081, -0.005, 0.031], [-0.15, 0.079, -0.004, 0.031], [JOINT + 0.002, 0.067, -0.001, 0.0285], [JOINT, 0.066, 0, 0.0275]]);
  return done(s);
}

export function backWingShape(id) {
  const s = shape();
  const { stem: long, span } = WING_SIZES[id];
  const nose = JOINT - long * CM;
  const chord = OUTLINES[id][1][0] * span * CM;
  const y = 0.02;
  wing(s, id, nose, y);
  const spots = [[JOINT + 0.03, 0.056, 0.008, 0.02], [JOINT - 0.001, 0.056, 0.008, 0.02], [JOINT - 0.0015, 0.065, 0.001, 0.027]];
  for (let i = 1; i <= 8; i++) {
    const t = i / 8;
    spots.push([mix(JOINT, nose, t), mix(0.065, 0.038, t ** 1.2), mix(0.001, 0.010, t), mix(0.027, 0.0125, t ** 0.8)]);
  }
  // It runs out on top of the wing.
  spots.push([nose - chord * 0.3, 0.034, 0.012, 0.009], [nose - chord * 0.62, 0.026, 0.014, 0.003]);
  stem(s, spots);
  return done(s);
}

// --- The fixed propeller: three wide blades, their tips swept back ---
export const FIXED_BLADES = 3;
const HUB_R = 0.0405;
const CHORD = [[0.28, 0.066], [0.4, 0.083], [0.52, 0.093], [0.64, 0.096], [0.76, 0.090], [0.86, 0.076], [0.93, 0.057], [0.97, 0.037], [0.99, 0.02], [1, 0.006]];
const PITCH = 0.35;            // way per turn, as the folding one's
/** A fixed blade's width at `f` of the way from the shaft to the tip, model units. */
export function fixedChord(f) {
  if (f <= CHORD[0][0]) return CHORD[0][1];
  for (let i = 1; i < CHORD.length; i++) {
    const [b, w] = CHORD[i];
    const [a, v] = CHORD[i - 1];
    if (f <= b) return v + (w - v) * (f - a) / (b - a);
  }
  return 0;
}
/** How far the blade is turned out of its way round there, radians. */
export const fixedSet = f => Math.atan(PITCH / (2 * Math.PI * Math.max(0.42, f) * PROP.radius));

/** Hub and blades about the shaft, blade 1 up, or the hub alone. It turns counterclockwise seen from behind. */
export function fixedPropShape(blades = true) {
  const s = shape();
  const turned = list => s.loft(list.map(([r, z]) => Array.from({ length: 40 }, (_, k) => {
    const a = k / 40 * 2 * Math.PI;
    return [PROP.x + Math.cos(a) * r, PROP.y + Math.sin(a) * r, z];
  })));
  turned([[0.0395, -0.4755], [HUB_R + 0.001, -0.4768], [HUB_R, -0.49], [0.0385, -0.515], [0.0368, -0.532], [0.0355, -0.5365], [0.0325, -0.5388]]);
  turned([[0.0052, -0.538], [0.0052, -0.5394], [0.0046, -0.5398]]);
  const around = 24;
  const steps = 22;
  for (let b = 0; b < (blades ? FIXED_BLADES : 0); b++) {
    const rings = [];
    for (let i = 0; i <= steps; i++) {
      const f = mix(0.27, 1, 1 - (1 - i / steps) ** 1.6);
      const r = f * PROP.radius;
      const chord = fixedChord(f);
      const thick = mix(0.0085, 0.0022, smooth(0.27, 0.8, f)) * Math.min(1, chord / 0.03);
      const set = fixedSet(f);
      // The tips lie behind in the turn.
      const back = 0.75 * smooth(0.3, 1.25, f) - 0.08;
      rings.push(Array.from({ length: around }, (_, k) => {
        const a = k / around * 2 * Math.PI;
        const u = Math.cos(a) * chord / 2;
        const v = Math.sin(a) * thick / 2 + 0.04 * chord * (1 - (2 * u / chord) ** 2);
        // Wrapped round the shaft, or so wide a blade would be cut off square.
        const at = b * 2 * Math.PI / FIXED_BLADES + (u * Math.cos(set) - v * Math.sin(set)) / r - back;
        return [PROP.x - Math.sin(at) * r, PROP.y + Math.cos(at) * r, -0.505 + u * Math.sin(set) * 0.8 + v * Math.cos(set) - 0.012 * (f - 0.27)];
      }));
    }
    s.loft(rings);
  }
  return done(s);
}
