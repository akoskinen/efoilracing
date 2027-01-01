////////////////////////////////////////////////////////////
// lapMarks.js — the two small round badges beside a rider's name.
//
// Green with a check: the rider was signed in with the eFoil Racing app. Blue with
// waves: the lap was ridden on the water (Antti, 1 January 2027). The leaderboard
// shows them as SVG and the name tags over the boards draw them on the canvas, from
// these same shapes, in a 16 x 16 box.
////////////////////////////////////////////////////////////

const wave = y => `M2.9 ${y}c1.3-1.9 2.3-1.9 3.4 0s2.1 1.9 3.4 0s2.1-1.9 3.4 0`;

export const MARKS = {
  verified: { fill: '#2fb765', line: 'M4.4 8.3l2.5 2.5 4.8-5.2', width: 2 },
  water: { fill: '#1f8fd6', line: wave(6.3) + wave(10), width: 1.7 }
};

/** The marks of a lap or a ghost, in the order they are shown. */
export const marksOf = lap => [
  (lap?.verified || lap?.real) && 'verified',
  (lap?.real || lap?.kind === 'real') && 'water'
].filter(Boolean);

export function markSvg(name) {
  const { fill, line, width } = MARKS[name];
  return `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="${fill}"/>`
    + `<path d="${line}" fill="none" stroke="#fff" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

const paths = {};

/** Draw one on a canvas, `size` across, with its top left corner at (x, y). */
export function drawMark(c, name, x, y, size) {
  const { fill, line, width } = MARKS[name];
  c.save();
  c.translate(x, y);
  c.scale(size / 16, size / 16);
  c.fillStyle = fill;
  c.beginPath();
  c.arc(8, 8, 8, 0, 2 * Math.PI);
  c.fill();
  c.strokeStyle = '#fff';
  c.lineWidth = width;
  c.lineCap = c.lineJoin = 'round';
  c.stroke(paths[name] ||= new Path2D(line));
  c.restore();
}
