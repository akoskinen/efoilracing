////////////////////////////////////////////////////////////
// openWater.js — the sea under a course that has no place on the map yet.
//
// A sketch from the designer has no satellite tiles, no water map and no
// hills. It gets the same water as every other course (chaseWater.js), open
// all the way to the horizon, so a test ride looks like a ride.
////////////////////////////////////////////////////////////

import { HILL_AZ, HILL_RINGS } from './hillRing.js';
import { DEFAULT_TINT } from './chaseWater.js';

const MAP_M = 12288;
// What is not covered by this square is the hills' mesh, level here.
const REACH_M = 9000;

// One byte says it all: as far from a shore as the map can tell.
const allWater = stepM => ({ bytes: new Uint8Array([255]), win: { x: 0, y: 0, size: 1, n: 1 }, stepM });

export const OPEN_SCAPE = {
  lat: 0, lng: 0, tint: null, shoalM: 0, open: true, town: null,
  hills: new Int16Array(HILL_AZ * HILL_RINGS),
  near: allWater(0.25), far: allWater(3)
};

/** The ground renderer's `venue`: open water round `mid`, a point in world px. */
export function openWater(mid, ppm, amount) {
  const side = MAP_M * ppm;
  return {
    scape: OPEN_SCAPE,
    amount,
    land: false,
    toWorld: (x, y) => ({ x: mid.x + (x - 0.5) * side, y: mid.y + (y - 0.5) * side }),
    toWorldLatLng: () => mid
  };
}

let plain = null;

/** One plain tile round the eye, for groundQuads(). The water is painted on it. */
export function openTile(cam, ppm) {
  if (!plain) {
    plain = document.createElement('canvas');
    plain.width = plain.height = 1;
    const c = plain.getContext('2d');
    c.fillStyle = `rgb(${DEFAULT_TINT.map(v => Math.round(v * 255)).join(',')})`;
    c.fillRect(0, 0, 1, 1);
  }
  const r = REACH_M * ppm;
  return { img: plain, dest: { x: cam.eyeX - r, y: cam.eyeY - r, w: 2 * r, h: 2 * r }, u0: 0, v0: 0, u1: 1, v1: 1 };
}
