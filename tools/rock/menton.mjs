// Menton's old town for front.mjs. East and north in metres from the venue's middle.

export const venue = '43.778_7.508';

// The sea wall with the arches, north to south.
const WALL = [
  [110, 405], [78, 358], [52, 320], [18, 278], [-7, 244], [-36, 198], [-64, 160], [-75, 139], [-75, 104], [-67, 54],
  [-55, 14], [-45, -11], [-35, -41], [-22, -76], [5, -120], [40, -190]
];
/** Where the two models meet: a line of roofs both saw well. */
const SEAM = 62;
/** Metres of beach in front of the wall (negative behind it). */
export function beach(x, y) {
  for (let i = 1; i < WALL.length; i++) {
    const [ax, ay] = WALL[i - 1];
    const [bx, by] = WALL[i];
    if (y > by || i === WALL.length - 1) {
      const l = Math.hypot(bx - ax, by - ay);
      return ((x - ax) * (ay - by) + (y - ay) * (bx - ax)) / l;
    }
  }
  return 0;
}

// `dir`: the model's folder. `where`: what this model covers. `tol`: metres off
// the scan a triangle may lie, `free`: more round these (x, y, radius).
export const parts = [
  // 663 to 677 s of the film: along the arches and the basilica.
  { dir: 'oA', where: (x, y) => beach(x, y) < 11 && x > -195 && y > -200 && y < SEAM, tol: 2.6, free: [[-120, -56, 9]] },
  // The same with 641 to 663 s: the northern half and the terraces above it.
  { dir: 'oAM', where: (x, y) => beach(x, y) < 5 && x > -270 && y > SEAM - 3 && y < 402, tol: 3.4, skirt: 5 }
];
