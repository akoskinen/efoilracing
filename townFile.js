////////////////////////////////////////////////////////////
// townFile.js — the layout of a baked town, data/venues/<id>-town.bin.
//
// Written by tools/bakeTown.mjs, drawn by chaseTown.js. Metres east (x) and
// north (y) of the venue, heights above the water. Everything is Int16:
//
//   ground, far   (FAR_N + 1)² heights in decimetres, south row first
//   ground, near  (NEAR_N + 1)² heights, a finer grid over the old town
//   buildings     count, then for each: kind, seed, base, eave, ridge, n, and
//                 n corners as x, y in decimetres, counter-clockwise
////////////////////////////////////////////////////////////

// The near window sits on corners of the far grid, so the two meet edge to edge.
export const FAR_GRID = { x: -2040, y: -2040, cell: 12, n: 340 };
export const NEAR_GRID = { x: -696, y: -420, cell: 3, n: 400 };
export const spanOf = g => g.cell * g.n;

/** Flat roof, pitched roof, tower (a small steep cap). */
export const FLAT = 0;
export const PITCHED = 1;
export const TOWER = 2;

export function packTown({ far, near, buildings }) {
  const out = [...far, ...near, buildings.length];
  for (const b of buildings) {
    out.push(b.kind, b.seed, Math.round(b.base * 10), Math.round(b.eave * 10), Math.round(b.ridge * 10), b.ring.length);
    for (const [x, y] of b.ring) out.push(Math.round(x * 10), Math.round(y * 10));
  }
  return Int16Array.from(out);
}

export function readTown(a) {
  const nFar = (FAR_GRID.n + 1) ** 2;
  const nNear = (NEAR_GRID.n + 1) ** 2;
  let at = nFar + nNear;
  const buildings = new Array(a[at++]);
  for (let i = 0; i < buildings.length; i++) {
    const [kind, seed, base, eave, ridge, n] = a.subarray(at, at + 6);
    at += 6;
    const ring = new Array(n);
    for (let k = 0; k < n; k++, at += 2) ring[k] = [a[at] / 10, a[at + 1] / 10];
    buildings[i] = { kind, seed, base: base / 10, eave: eave / 10, ridge: ridge / 10, ring };
  }
  return { far: a.subarray(0, nFar), near: a.subarray(nFar, nFar + nNear), buildings };
}
