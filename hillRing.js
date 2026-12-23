////////////////////////////////////////////////////////////
// hillRing.js — the far hills round a venue.
//
// Heights above the course's own water on a ring grid: HILL_AZ directions,
// HILL_RINGS distances from HILL_NEAR_M to HILL_FAR_M, each further than the
// last by the same factor. chaseHills.js draws it behind the ground, so
// Menton has its mountains and Munich its flat horizon.
//
// Pure geometry: tools/bakeVenues.mjs runs it ahead of time, venueScape.js
// in the browser for a course somewhere else.
////////////////////////////////////////////////////////////

export const HILL_AZ = 192;
export const HILL_RINGS = 30;
export const HILL_NEAR_M = 700;
export const HILL_FAR_M = 32000;
// Sixteen fetches at most for the live path; 60 to 110 m a pixel in Europe.
export const HILL_ZOOM = 10;

// The earth drops away, a little less than geometry says because air bends light.
const EARTH_M = 6371000 * 7 / 6;

export function hillRadius(ring) {
  return HILL_NEAR_M * Math.pow(HILL_FAR_M / HILL_NEAR_M, ring / (HILL_RINGS - 1));
}

/** Metres in the terrarium colour coding of AWS Terrain Tiles. */
export function terrarium(r, g, b) {
  return r * 256 + g + b / 256 - 32768;
}

/**
 * `heightAt(lat, lng)` in metres, NaN where unknown. Returns an Int16Array of
 * decimetres, rings by directions, or null when nothing rises enough to see.
 * Direction 0 is east and they go round towards south, like the world pixels.
 */
export function hillRing(lat, lng, heightAt) {
  const base = heightAt(lat, lng);
  if (!Number.isFinite(base)) return null;
  const level = Math.max(0, base);
  const out = new Int16Array(HILL_AZ * HILL_RINGS);
  const perLat = 1 / 111320;
  const perLng = perLat / Math.cos(lat * Math.PI / 180);
  let steepest = 0;
  for (let j = 0; j < HILL_RINGS; j++) {
    const r = hillRadius(j);
    // Look at the terrain over about one cell and keep its high part, so a
    // ridge between two samples is not missed.
    const step = j ? (r - hillRadius(j - 1)) / 2 : 40;
    // The inner rings rise out of the flat ground the ride draws.
    const grow = Math.min(1, j / 3);
    for (let i = 0; i < HILL_AZ; i++) {
      let top = -Infinity;
      let sum = 0;
      let count = 0;
      for (let q = 0; q < 9; q++) {
        const a = (i + (q % 3 - 1) / 3) / HILL_AZ * 2 * Math.PI;
        const d = r + (Math.floor(q / 3) - 1) * step * 0.66;
        const h = heightAt(lat - Math.sin(a) * d * perLat, lng + Math.cos(a) * d * perLng);
        if (!Number.isFinite(h)) continue;
        top = Math.max(top, h);
        sum += h;
        count++;
      }
      const rise = count ? Math.max(0, (top + sum / count) / 2 - level) * grow : 0;
      out[j * HILL_AZ + i] = Math.min(32000, Math.round(rise * 10));
      steepest = Math.max(steepest, (rise - r * r / (2 * EARTH_M)) / r);
    }
  }
  // Under about a quarter of a degree it is a line on the horizon.
  return steepest > 0.004 ? out : null;
}

/** How far the horizon has dropped at a distance, metres. */
export function earthDrop(r) {
  return r * r / (2 * EARTH_M);
}
