////////////////////////////////////////////////////////////
// boards.js — the colours of the Lift5 Laird 5'2, and what the player rides.
//
// A colour only changes how the board looks, never how it rides (Antti,
// 25 December 2026). Blue Java is in efoil.glb, the others are pictures of
// their own, made by tools/lairdArt.mjs and loaded when first chosen. The
// wings and the propeller are in foilSetup.js.
////////////////////////////////////////////////////////////

import { cleanSetup } from './foilSetup.js';

export const BOARD_COLOURS = [
  { id: 'blue', name: 'Blue Java', color: '#5ca8d6', skin: null },
  { id: 'white', name: 'Off-White', color: '#e7e6e2', skin: 'laird-white.jpg' },
  { id: 'hex', name: 'Hex Black', color: '#404143', skin: 'laird-hex.jpg' }
];

const STORAGE_KEY = 'efoil_board_v1';
// The boards with sliders, up to 25 December 2026. Only its ghost name setting lives on.
const OLD_KEY = 'efoil_rider_v1';

export function colourById(id) {
  return BOARD_COLOURS.find(c => c.id === id) || BOARD_COLOURS[0];
}

/** The colour a lap says it had. Null when it doesn't say, or names one this version doesn't know. */
export const colourFrom = id => BOARD_COLOURS.find(c => c.id === id)?.id || null;

/** The colour `dir` steps on from `id`, round and round. */
export function colourAfter(id, dir) {
  const n = BOARD_COLOURS.length;
  const i = BOARD_COLOURS.indexOf(colourById(id));
  return BOARD_COLOURS[(((i + dir) % n) + n) % n];
}

const read = key => {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
};

export function loadBoardState() {
  const saved = read(STORAGE_KEY) || read(OLD_KEY);
  return { colour: colourById(saved?.colour).id, setup: cleanSetup(saved?.setup), showLabel: saved?.showLabel !== false };
}

export function saveBoardState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ colour: state.colour, setup: state.setup, showLabel: state.showLabel !== false }));
  } catch { /* private mode */ }
}
