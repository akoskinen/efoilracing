////////////////////////////////////////////////////////////
// keyFocus.js — is a key press meant for a field, or for the game?
//
// The game's keys rest while someone types. Only a field that takes text counts:
// a tick box, a switch or a file button can keep the focus long after it was used,
// unseen, and must not turn the keys off.
////////////////////////////////////////////////////////////

const NOT_TYPED_IN = /^(?:button|checkbox|color|file|image|radio|range|reset|submit)$/;
const SLIDER_KEYS = /^(?:Arrow|Page|Home$|End$)/;

/** True when `key` belongs to the field that has the focus, not to the game. */
export function keyIsForField(el, key) {
  const tag = el?.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return true;
  if (tag !== 'INPUT') return false;
  if (el.type === 'range') return SLIDER_KEYS.test(key);
  return !NOT_TYPED_IN.test(el.type);
}
