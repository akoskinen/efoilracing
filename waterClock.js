////////////////////////////////////////////////////////////
// waterClock.js — the time of the water.
//
// Waves, ripples, the light under water, the bubbles and the clouds all go by
// this clock, and not by performance.now(). It stops while a replay is paused,
// so the water stands still with the board and the spray (Antti, 1 January
// 2027), and goes on from there. Before, the trails under water grew old and
// fell apart round a board that stood still.
////////////////////////////////////////////////////////////

let ms = performance.now();

/** Once a frame: `dt` seconds on, unless time stands still. */
export function stepWaterClock(dt, stopped) {
  if (!stopped && dt > 0) ms += dt * 1000;
}

/** Seconds. The same all through a frame. */
export const waterTime = () => ms / 1000;
