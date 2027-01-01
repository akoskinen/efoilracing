////////////////////////////////////////////////////////////
// clarity.js — how clear the water of a place is, looked into from above.
//
// `seeM` in data/venues/index.json is about how many metres one sees in it. The
// wing under the board (chaseBoard3d.js) and the trails (chaseDeep.js) both go by
// this, so they fade together. My estimates until Antti corrects them: change
// the numbers there and nowhere else.
////////////////////////////////////////////////////////////

// A place without a number, such as a rider's own track on some lake.
export const USUAL_SEE_M = 3.5;
const CLEAR_M = 14;
const CLEAR_SOAK = [0.95, 0.24, 0.20];
const PLAIN = [0.035, 0.16, 0.17];
// Water that is not clear is brown or green: it takes the blue as well.
const MURKY_SOAK = [1.05, 0.50, 0.95];

const known = new Map();

/**
 * For a scape (venueScape.js): `show` 0..1, how much of what lies under the surface is
 * shown at all, `murk` how fast it fades with each metre of water, `soak` what that takes
 * of red, green and blue, and `fog` the colour it fades to. `air` is how white the trails
 * start, and `last` how fast they are lost from sight, a second.
 */
export function clarity(scape) {
  const seeM = scape?.seeM || USUAL_SEE_M;
  const key = `${seeM} ${scape?.tint || ''}`;
  let c = known.get(key);
  if (!c) {
    const t = Math.max(0, Math.min(1, (seeM - 2) / (CLEAR_M - 2)));
    const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * t);
    const [r, g, b] = scape?.tint || PLAIN;
    c = { show: 0.62 + 0.38 * Math.min(1, t * 2), murk: 3.08 / seeM, air: 0.38 + 0.34 * t, last: 1.3 - 1.1 * t ** 0.6, soak: mix(MURKY_SOAK, CLEAR_SOAK), fog: [r * (1.1 - 0.75 * t), g, b] };
    known.set(key, c);
  }
  return c;
}
