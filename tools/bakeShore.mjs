// Move a venue's shoreline to where its measured land meets the sea.
//
//   node tools/bakeShore.mjs <venue id>
//
// The map's coastline can lie far from the beach of a laser scan (at Nazaré it
// is some 60 m further out), and then a strip of the photo shows between the
// water and the sand. Rewrites <id>-near.png and <id>-far.png from the town's
// heights (bakeTown.mjs), and needs nothing from the net. bakeVenues.mjs does
// the same for a venue with `shoreFromLand` in index.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { maskWindow, reshore } from '../waterMask.js';
import { FAR_GRID, readTown } from '../townFile.js';
import { FAR, NEAR } from '../venueScape.js';
import { greyPng, readPng } from './png.mjs';

const SOFT_M = 16;
const OUT = new URL('../data/venues/', import.meta.url);

/** Metres above the sea at x east and y north of the venue, or null past the scan. */
function landAt(town) {
  const on = (g, z, x, y) => {
    const u = (x - g.x) / g.cell;
    const v = (y - g.y) / g.cell;
    if (u < 0 || v < 0 || u >= g.n || v >= g.n) return null;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const at = (a, b) => z[b * (g.n + 1) + a] / 10;
    return (at(i, j) * (1 - u + i) + at(i + 1, j) * (u - i)) * (1 - v + j) + (at(i, j + 1) * (1 - u + i) + at(i + 1, j + 1) * (u - i)) * (v - j);
  };
  return (x, y) => on(town.nearGrid, town.near, x, y) ?? on(FAR_GRID, town.far, x, y);
}

export function shoreFromLand(id, at, bytes, win, stepM) {
  const raw = readFileSync(new URL(`${id}-town.bin`, OUT));
  const land = landAt(readTown(new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))));
  // Low shelves round a filmed rock (chaseRock.js) are awash: the sea goes up to
  // the rock's own foot there.
  const sea = at.filmed?.sea || [];
  const awash = (x, y) => {
    let inside = false;
    sea.forEach(([ax, ay], i) => {
      const [bx, by] = sea[(i + 1) % sea.length];
      if (ay > y !== by > y && x < ax + (y - ay) / (by - ay) * (bx - ax)) inside = !inside;
    });
    return inside;
  };
  // The scan's own edge of the sea goes in steps of some ten metres. A mean of
  // land and sea round each place rounds them off.
  const RING = Array.from({ length: 24 }, (_, i) => [i % 8 * Math.PI / 4 + (i >> 3) * 0.26, SOFT_M * [0.4, 0.75, 1][i >> 3]]);
  return reshore(bytes, win, stepM, (lat, lng) => {
    const x = (lng - at.lng) * 111320 * Math.cos(at.lat * Math.PI / 180);
    const y = (lat - at.lat) * 111320;
    const here = land(x, y);
    if (here === null || here > 6) return here === null ? null : false;
    if (awash(x, y)) return true;
    let wet = 0;
    let all = 0;
    for (const [a, r] of RING) {
      const z = land(x + r * Math.cos(a), y + r * Math.sin(a));
      if (z !== null) { all++; if (z < 0) wet++; }
    }
    return all ? wet * 2 > all : here < 0;
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const id = process.argv[2];
  const venue = JSON.parse(readFileSync(new URL('index.json', OUT), 'utf8')).venues.find(v => v.id === id);
  if (!venue?.town) throw new Error(`no town for ${id}`);
  for (const [name, spec] of [['near', NEAR], ['far', FAR]]) {
    const file = new URL(`${id}-${name}.png`, OUT);
    const win = maskWindow(venue.lat, venue.lng, spec.n, spec.cellM);
    writeFileSync(file, greyPng(shoreFromLand(id, venue, new Uint8Array(readPng(readFileSync(file)).px), win, spec.stepM), spec.n));
  }
  console.log('shore moved', id);
}
