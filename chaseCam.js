////////////////////////////////////////////////////////////
// chaseCam.js — pitched follow camera over the flat water plane.
// Pitch 0 and bearing -π/2 match the existing top-down camera.
////////////////////////////////////////////////////////////

/** Top-down bearing: canvas +x is screen right, canvas +y is screen down. */
export const FLAT_BEARING = -Math.PI / 2;

/** Tilt at a walking pace, down from straight overhead (~56°). */
export const CHASE_PITCH = 56 * Math.PI / 180;

/**
 * Chase camera at the two speed thresholds, blended linearly between them.
 * Height is the eye above the board (which itself lifts at speed), behind
 * is measured from the middle of the board along its heading, and look-down
 * is the tilt below the horizon. The defaults are the framing the chase
 * view always had: a high wide look when slow, 15 m back when fast.
 */
/** The slow camera until 26 December 2026. From so high up every start looked slow (Antti). */
export const CHASE_FAR = Object.freeze({ slowHeightM: 80, slowBehindM: 90, slowLookDownDeg: 34 });

export const CHASE_DEFAULTS = Object.freeze({
  slowKmh: 10,
  fastKmh: 45,
  slowHeightM: 10,
  slowBehindM: 19,
  slowLookDownDeg: 19,
  fastHeightM: 8.4,
  fastBehindM: 15,
  fastLookDownDeg: 17
});

/**
 * The same on a phone. A small screen fills little of the eye's view, so the
 * high wide look reads as slow. Low and close, the water streams past. Slow and
 * fast are nearly alike: the first swipe holds the camera where it is at every
 * speed, and from up high that made the whole ride slow.
 */
export const CHASE_PHONE = Object.freeze({
  slowKmh: 6,
  fastKmh: 32,
  slowHeightM: 3.4,
  slowBehindM: 10.5,
  slowLookDownDeg: 14,
  fastHeightM: 2.6,
  fastBehindM: 9,
  fastLookDownDeg: 12
});

/** And on a tablet, which is bigger, so a little higher. */
export const CHASE_TABLET = Object.freeze({
  slowKmh: 6,
  fastKmh: 32,
  slowHeightM: 4,
  slowBehindM: 12,
  slowLookDownDeg: 14.5,
  fastHeightM: 3,
  fastBehindM: 10.5,
  fastLookDownDeg: 12
});

/** How the phone and the tablet started until 28 December 2026. */
const PHONE_WAS = Object.freeze({
  slowKmh: 6, fastKmh: 32,
  slowHeightM: 11, slowBehindM: 21, slowLookDownDeg: 23,
  fastHeightM: 3.6, fastBehindM: 11.5, fastLookDownDeg: 13
});

/**
 * Saved settings without what the rider never moved. The camera panel saves
 * every slider, so one left at an old start would hold back the new one.
 */
export function ownChase(saved, start = CHASE_DEFAULTS) {
  if (!saved) return saved;
  const out = { ...saved };
  const olds = [CHASE_FAR, start === CHASE_PHONE ? PHONE_WAS : start === CHASE_TABLET ? CHASE_DEFAULTS : null];
  for (const old of olds) {
    for (const end of ['slow', 'fast']) {
      const pose = [`${end}HeightM`, `${end}BehindM`, `${end}LookDownDeg`];
      if (!old || !pose.every(k => k in old && saved[k] === old[k])) continue;
      for (const k of pose) delete out[k];
      if (saved[`${end}Kmh`] === old[`${end}Kmh`]) delete out[`${end}Kmh`];
    }
  }
  return out;
}

/**
 * At rest at a surf spot. From high up the waves are above the picture, and
 * watching them stand up is what the rider waits there for.
 */
export const CHASE_SURF = Object.freeze({ slowHeightM: 7, slowBehindM: 19, slowLookDownDeg: 9 });

/** The settings to use at a surf spot. A rider's own slow camera stays. */
export function surfChase(settings, start = CHASE_DEFAULTS) {
  return Object.keys(CHASE_SURF).some(k => settings[k] !== start[k]) ? settings : { ...settings, ...CHASE_SURF };
}

/** Eye on the middle of the board, crouched at 1.5 m. */
export const CHASE_FIRST_PERSON = Object.freeze({
  fastHeightM: 1.5,
  fastBehindM: 0,
  fastLookDownDeg: 14
});

// Low down the chase camera turns about the board, at the same pace all the
// way, on through the surface. By e-folds alone it would crawl toward the water.
const TURN_PER_CLIMB = 0.45;

/** The chase camera's height after `climb` e-folds, metres; below 0 it is under water. */
export function climbTo(heightM, climb, reachM) {
  const pace = TURN_PER_CLIMB * reachM;
  return heightM > pace ? heightM * Math.exp(climb) : heightM + climb * pace;
}

export const CHASE_LIMITS = Object.freeze({
  kmh: [0, 80],
  heightM: [0.3, 150],
  behindM: [0, 150],
  lookDownDeg: [2, 89]
});

const clampTo = (v, [lo, hi], fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

/** `d` fills in what `raw` lacks. */
export function clampChaseSettings(raw, d = CHASE_DEFAULTS) {
  const L = CHASE_LIMITS;
  const s = raw || {};
  const out = {
    slowKmh: clampTo(s.slowKmh, L.kmh, d.slowKmh),
    fastKmh: clampTo(s.fastKmh, L.kmh, d.fastKmh),
    slowHeightM: clampTo(s.slowHeightM, L.heightM, d.slowHeightM),
    slowBehindM: clampTo(s.slowBehindM, L.behindM, d.slowBehindM),
    slowLookDownDeg: clampTo(s.slowLookDownDeg, L.lookDownDeg, d.slowLookDownDeg),
    fastHeightM: clampTo(s.fastHeightM, L.heightM, d.fastHeightM),
    fastBehindM: clampTo(s.fastBehindM, L.behindM, d.fastBehindM),
    fastLookDownDeg: clampTo(s.fastLookDownDeg, L.lookDownDeg, d.fastLookDownDeg)
  };
  if (out.fastKmh < out.slowKmh + 1) out.fastKmh = Math.min(L.kmh[1], out.slowKmh + 1);
  if (out.fastKmh < out.slowKmh + 1) out.slowKmh = out.fastKmh - 1;
  return out;
}

/**
 * The lens, in screen px. Its view is 58° from top to bottom, but never
 * narrower than 53° across: held upright, a phone saw only 35° across, a
 * telephoto look that makes the board big and the ride slow.
 */
export function focalLength(viewH, viewW = Infinity) {
  return Math.max(1, Math.min(0.9 * Math.max(viewH, 1), viewW || Infinity));
}

/**
 * Chase has a wide lens, the same at every speed (Antti, 26 December 2026), so
 * the water near the edges always streams past. It opened with the speed for two
 * days, and looked slow until it was open. `wide` is against the usual lens, and
 * the camera stands closer by that to the power `dolly`, so the board stays as
 * big. The longer side of the screen never sees more than `widestDeg`, past
 * which things stretch at the edges.
 */
export const CHASE_LENS = Object.freeze({ wide: 0.72, dolly: 1.5, widestDeg: 106 });

/**
 * The lens on a phone or a tablet. Held in the hand the screen is small, and at
 * 106° a phone hardly got the wide lens at all, held either way.
 */
export const CHASE_LENS_TOUCH = Object.freeze({ wide: 0.62, dolly: 1.5, widestDeg: 112 });

/** The lens in screen px, opened by `open` (0 the usual one, 1 chase's, below 0 a long one: -1 magnifies twice). */
export function lensAt(viewH, viewW, open = 0, lens = CHASE_LENS) {
  const f = focalLength(viewH, viewW);
  if (!(open > 0)) return f * (1 - (open || 0));
  const long = Math.max(viewH, Number.isFinite(viewW) ? viewW : 0);
  const least = Math.min(f, long / 2 / Math.tan(lens.widestDeg * Math.PI / 360));
  return Math.max(least, f * (1 - (1 - lens.wide) * open));
}

export function angleDelta(from, to) {
  let d = to - from;
  const pi2 = Math.PI * 2;
  while (d > Math.PI) d -= pi2;
  while (d < -Math.PI) d += pi2;
  return d;
}

export function easeAngle(current, target, dt, tau) {
  const a = 1 - Math.exp(-dt / Math.max(tau, 1e-4));
  return current + angleDelta(current, target) * a;
}

export function isFlatView(pitch, bearing) {
  return Math.abs(pitch) < 0.004 && Math.abs(angleDelta(bearing, FLAT_BEARING)) < 0.004;
}

/** 0 at or below the slow threshold, 1 at or above the fast one. */
export function chaseSpeedBlend(kmh, settings = CHASE_DEFAULTS) {
  const lo = settings.slowKmh;
  const hi = settings.fastKmh;
  if (!(kmh > lo)) return 0;
  if (kmh >= hi) return 1;
  return (kmh - lo) / (hi - lo);
}

/**
 * Grow a tile index rectangle so a pitched view can see past the flat
 * viewport. The original indices always stay, and the zoom level is never
 * changed here — a wider view must not swap in a coarser tile set.
 */
export function expandTileIndexRange(range, extras, { pad = 2, cap = 150 } = {}) {
  const baseCount = (range.tx1 - range.tx0 + 1) * (range.ty1 - range.ty0 + 1);
  let tx0 = range.tx0 - pad;
  let tx1 = range.tx1 + pad;
  let ty0 = range.ty0 - pad;
  let ty1 = range.ty1 + pad;
  for (const e of extras || []) {
    if (!Number.isFinite(e.tx) || !Number.isFinite(e.ty)) continue;
    const tx = Math.floor(e.tx);
    const ty = Math.floor(e.ty);
    if (tx < tx0) tx0 = tx;
    if (tx > tx1) tx1 = tx;
    if (ty < ty0) ty0 = ty;
    if (ty > ty1) ty1 = ty;
  }
  const limit = Math.max(baseCount, cap);
  while ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) > limit) {
    const growL = range.tx0 - tx0;
    const growR = tx1 - range.tx1;
    const growT = range.ty0 - ty0;
    const growB = ty1 - range.ty1;
    const m = Math.max(growL, growR, growT, growB);
    if (m <= 0) break;
    if (m === growL) tx0 += 1;
    else if (m === growR) tx1 -= 1;
    else if (m === growT) ty0 += 1;
    else ty1 -= 1;
  }
  return { z: range.z, tx0, tx1, ty0, ty1 };
}

/**
 * Pitch, ray distance and look-ahead (world pixels) that put the eye
 * `behind` meters back from the board's middle and `height` meters above
 * it. `liftM` is how high the board rides above the water. `wide` is the lens
 * against the usual one: under 1 the eye moves in along its line to the board.
 * A first-person eye stays where it is.
 */
export function chaseFraming(kmh, ppm, settings = CHASE_DEFAULTS, liftM = 0, wide = 1) {
  const t = chaseSpeedBlend(kmh, settings);
  const mix = (a, b) => a + (b - a) * t;
  const setBehindM = mix(settings.slowBehindM, settings.fastBehindM);
  const near = 1 + (Math.pow(wide, CHASE_LENS.dolly) - 1) * Math.min(1, setBehindM / 15) ** 2;
  const heightM = mix(settings.slowHeightM, settings.fastHeightM) * near;
  const behindM = setBehindM * near;
  const lookDown = mix(settings.slowLookDownDeg, settings.fastLookDownDeg);
  const k = Math.max(ppm, 0.25);
  const pitch = (90 - lookDown) * Math.PI / 180;
  const eyeZ = (heightM + Math.max(0, liftM)) * k;
  const distance = eyeZ / Math.cos(pitch);
  return {
    pitch,
    distance,
    ahead: distance * Math.sin(pitch) - behindM * k,
    blend: t,
    behindM
  };
}

/**
 * `roll` tilts the eye about its view axis in radians. Positive drops the
 * right ear, so the horizon rises on the right of the screen. `lift` (world
 * px) raises the whole view, and `sea(x, y)` is the water's height there.
 * `open` widens the lens (lensAt). `eye` { x, y, z } puts the eye itself there,
 * whatever it looks at: with it the pitch can go past level, looking up.
 */
export function makeCamera({ lx, ly, scale, pitch, bearing, viewW, viewH, distance, roll = 0, lift = 0, sea = null, open = 0, lens = CHASE_LENS, eye = null }) {
  const f = lensAt(viewH, viewW, open, lens);
  const D = distance > 0 ? distance : f / Math.max(scale, 1e-4);
  const fx = Math.cos(bearing);
  const fy = Math.sin(bearing);
  const rx = -fy;
  const ry = fx;
  const sp = Math.sin(pitch);
  const cp = Math.cos(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const ux = fx * cp;
  const uy = fy * cp;
  const uz = sp;
  return {
    lx, ly, scale, pitch, bearing, roll, f, D,
    viewW, viewH,
    cx: viewW / 2,
    cy: viewH / 2,
    fx, fy, rx, ry, sp, cp,
    // Screen right and screen up in world space, after the roll.
    r3: [rx * cr - ux * sr, ry * cr - uy * sr, -uz * sr],
    u3: [ux * cr + rx * sr, uy * cr + ry * sr, uz * cr],
    eyeX: eye ? eye.x : lx - fx * (D * sp),
    eyeY: eye ? eye.y : ly - fy * (D * sp),
    eyeZ: eye ? eye.z : D * cp + lift,
    sea
  };
}

function viewRay(cam, x, y, z) {
  const dx = x - cam.eyeX;
  const dy = y - cam.eyeY;
  // Heights are above the water, and on a swell the water has its own.
  const dz = (cam.sea ? z + cam.sea(x, y) : z) - cam.eyeZ;
  const along = dx * cam.fx + dy * cam.fy;
  const r = cam.r3;
  const u = cam.u3;
  return {
    vx: dx * r[0] + dy * r[1] + dz * r[2],
    vu: dx * u[0] + dy * u[1] + dz * u[2],
    vd: along * cam.sp - dz * cam.cp
  };
}

/**
 * The same camera for things drawn in one go at (x, y), with the water there
 * as its zero. For the 3D boards and buoys, which know nothing of a swell.
 */
export function cameraAt(cam, x, y) {
  return cam.sea ? { ...cam, eyeZ: cam.eyeZ - cam.sea(x, y), sea: null } : cam;
}

export function viewDepth(cam, x, y) {
  return viewRay(cam, x, y, 0).vd;
}

/** Distance in front of the camera for a point at height z (world pixels, up). */
export function depthAt(cam, x, y, z) {
  return viewRay(cam, x, y, z).vd;
}

function screenPoint(cam, ray) {
  if (ray.vd < 1) return null;
  return {
    x: cam.cx + cam.f * ray.vx / ray.vd,
    y: cam.cy - cam.f * ray.vu / ray.vd,
    depth: ray.vd
  };
}

/** Screen point for a ground point, or null when it is behind the camera. */
export function project(cam, x, y) {
  return screenPoint(cam, viewRay(cam, x, y, 0));
}

/** Screen point for a point at height z (world pixels above the water). */
export function projectHeight(cam, x, y, z) {
  return screenPoint(cam, viewRay(cam, x, y, z));
}

/**
 * Project a polygon that may cross the near plane. Points are
 * `{ x, y, z }` in world pixels. Returns screen points, or null.
 */
export function projectClipped(cam, points, near = 1.25) {
  const rays = points.map(p => viewRay(cam, p.x, p.y, p.z || 0));
  const clipped = [];
  for (let i = 0; i < rays.length; i++) {
    const a = rays[i];
    const b = rays[(i + 1) % rays.length];
    const aIn = a.vd >= near;
    const bIn = b.vd >= near;
    const hit = () => {
      const t = (near - a.vd) / (b.vd - a.vd);
      return {
        vx: a.vx + (b.vx - a.vx) * t,
        vu: a.vu + (b.vu - a.vu) * t,
        vd: near
      };
    };
    if (aIn && bIn) clipped.push(b);
    else if (aIn && !bIn) clipped.push(hit());
    else if (!aIn && bIn) {
      clipped.push(hit());
      clipped.push(b);
    }
  }
  if (clipped.length < 3) return null;
  return clipped.map(r => ({
    x: cam.cx + cam.f * r.vx / r.vd,
    y: cam.cy - cam.f * r.vu / r.vd,
    depth: r.vd
  }));
}

/**
 * Ground point under a screen pixel. Rays that miss the water (above the
 * horizon) are clamped to maxDist world pixels from the look-at point.
 */
export function unproject(cam, sx, sy, maxDist) {
  const vx = sx - cam.cx;
  const vu = cam.cy - sy;
  const r = cam.r3;
  const u = cam.u3;
  const f = cam.f;
  const dirX = r[0] * vx + u[0] * vu + cam.fx * cam.sp * f;
  const dirY = r[1] * vx + u[1] * vu + cam.fy * cam.sp * f;
  const dirZ = r[2] * vx + u[2] * vu - cam.cp * f;
  const reach = maxDist > 0 ? maxDist : cam.D * 30;
  let x;
  let y;
  if (Math.abs(dirZ) > 1e-8) {
    const t = -cam.eyeZ / dirZ;
    if (t > 0) {
      x = cam.eyeX + t * dirX;
      y = cam.eyeY + t * dirY;
    }
  }
  if (x == null) {
    const hl = Math.hypot(dirX, dirY);
    if (hl < 1e-8) return { x: cam.lx, y: cam.ly };
    x = cam.eyeX + dirX / hl * reach;
    y = cam.eyeY + dirY / hl * reach;
  }
  const dx = x - cam.lx;
  const dy = y - cam.ly;
  const dist = Math.hypot(dx, dy);
  if (dist > reach) {
    x = cam.lx + dx / dist * reach;
    y = cam.ly + dy / dist * reach;
  }
  return { x, y };
}

/** The whole pixels round `points` inside a w × h picture, with a little to spare: [x, y, width, height]. */
export function boxRound(points, w, h, spare = 8) {
  if (!points.length) return [0, 0, 0, 0];
  const xs = points.map(p => p[0]);
  const ys = points.map(p => p[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - spare);
  const y0 = Math.max(0, Math.floor(Math.min(...ys)) - spare);
  const x1 = Math.min(w, Math.ceil(Math.max(...xs)) + spare);
  const y1 = Math.min(h, Math.ceil(Math.max(...ys)) + spare);
  return [x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)];
}
