////////////////////////////////////////////////////////////
// speedtrackScore.js — the public profile's progress number.
//
// The score runs from 0 to 100. Riding fills up to 45 of that.
// The places a rider currently holds fill up to 55. A win counts
// for more than a lower place, and holding another place never
// lowers the number. Lap position itself stays on the leaderboard.
// Turn-exit, top speed, and G-force are not inputs.
////////////////////////////////////////////////////////////

const RIDE_WEIGHT = 0.45;
const PLACE_WEIGHT = 0.55;
// How many laps it takes for the ride part to climb most of the way.
const RIDE_SCALE = 30;
// How much place-quality fills the place part. Three wins fill it.
const PLACE_SCALE = 3;

export function speedtrackScore({ laps = 0, places = [] } = {}) {
  const ride = rideFactor(laps);
  const place = placeFactor(places);
  const raw = 100 * (RIDE_WEIGHT * ride + PLACE_WEIGHT * place);
  return Math.max(0, Math.min(100, Math.round(raw)));
}

function rideFactor(laps) {
  const n = Math.max(0, Math.floor(Number(laps) || 0));
  return 1 - Math.exp(-n / RIDE_SCALE);
}

function placeFactor(places) {
  let quality = 0;
  for (const rank of places || []) {
    const n = Math.floor(Number(rank) || 0);
    if (n < 1) continue;
    quality += 1 / n;
  }
  return Math.min(1, quality / PLACE_SCALE);
}
