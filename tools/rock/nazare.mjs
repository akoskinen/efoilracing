// Nazaré's headland for bake.mjs. East and north in metres from the venue's middle.
const STACK = [284, 322, -275, -248];

export const venue = '39.606_-9.089';

// `dir`: the model's folder. `where`: the part of the map this model covers.
// `tol`: metres off the scan a triangle may lie. `foam`: below this height
// the sea may be in the picture. `sky`: above this one the sky may.
export const parts = [
  {
    dir: 'oA2',
    where: (x, y) => x < (y < -205 ? 406 : 452),
    tol: 3,
    foam: 20,
    scrap: 100,
    lamp: [361.5, -234], // the red lantern, which chaseTown.js draws
    boxes: [[...STACK, -1.5]], // the scan has no sea stack
    plain: [[334, 356, -264, -244]], // sea mist on the rock
    // The two rocks further out are small copies of the stack.
    copies: [
      { from: STACK, at: [224, -303], turn: 0.6, size: 0.5, tall: 0.32 },
      { from: STACK, at: [191, -326], turn: 2.4, size: 0.22, tall: 0.2 }
    ]
  },
  { dir: 'oC', where: (x, y) => x > (y < -205 ? 403 : 448) && x < 925, tol: 5, foam: 24, sky: 14, grey: 1, scrap: 150 }
];

/** Where the old ground goes whether the models cover it or not. */
export const under = (x, y) => x > 250 && x < 441 && y < -190 + (x > 380 ? (x - 380) * 0.55 : 0);
