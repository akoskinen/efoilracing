////////////////////////////////////////////////////////////
// viewPreset.js — the views a double tap (or a click of the right stick)
// goes through: from anywhere to the usual one, from there in close, and
// back. Moving the camera by hand starts over at the usual one.
////////////////////////////////////////////////////////////

/** Right behind the board, with all of it in the picture (Antti, 29 December 2026). */
export const CHASE_CLOSE = Object.freeze({ behindM: 2, heightM: 1.15 });

/** `now` is the view the camera is in, or null once it has been moved. */
export const nextPreset = now => now === 'default' ? 'close' : 'default';
