////////////////////////////////////////////////////////////
// padFocus.js — the D-pad on a window full of buttons.
//
// It moves to the nearest button in the direction pressed, as on a TV, so a
// window needs no list of its own. Sideways it stays on its line. Cross then presses the one it is on.
////////////////////////////////////////////////////////////

const AXIS = { left: ['x', 'w', -1], right: ['x', 'w', 1], up: ['y', 'h', -1], down: ['y', 'h', 1] };

/** Which of `boxes` ({ x, y, w, h }) comes next from `at` going `dir`, or -1. */
export function nextBox(boxes, at, dir) {
  const [p, size, sign] = AXIS[dir];
  const [q, width] = p === 'x' ? ['y', 'h'] : ['x', 'w'];
  let best = -1;
  let least = Infinity;
  boxes.forEach((b, i) => {
    const along = sign * (b[p] + b[size] / 2 - at[p] - at[size] / 2);
    // Side by side is not below.
    const beside = Math.min(b[p] + b[size], at[p] + at[size]) - Math.max(b[p], at[p]);
    if (along < 2 || beside > Math.min(b[size], at[size]) / 2) return;
    const apart = Math.max(0, Math.max(b[q], at[q]) - Math.min(b[q] + b[width], at[q] + at[width]));
    if (p === 'x' && apart > 0) return;
    const centres = Math.abs(b[q] + b[width] / 2 - at[q] - at[width] / 2);
    const cost = along + apart * 3 + centres * 0.2;
    if (cost < least) { least = cost; best = i; }
  });
  return best;
}

/** A held direction goes on by itself. Gives the one to move in now, or ''. */
export function heldSteps(firstMs = 400, thenMs = 100) {
  let dir = '';
  let next = 0;
  return (now, t) => {
    const on = ['up', 'down', 'left', 'right'].find(d => now[d]) || '';
    if (!on) { dir = ''; return ''; }
    if (on !== dir) { dir = on; next = t + firstMs; return on; }
    if (t < next) return '';
    next = t + thenMs;
    return on;
  };
}

const PRESSABLE = 'button, a[href], [role="button"]';
const boxOf = el => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};
const seen = el => !el.disabled && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
// The same button after a list was written anew.
const nameOf = el => [el.classList[0], el.id, ...Object.values(el.dataset)].join('|');

export function createPadFocus() {
  let at = null;
  let name = '';
  let box = null;
  const set = el => {
    at?.classList.remove('pad-at');
    at = el || null;
    if (!at) { box = null; return; }
    at.classList.add('pad-at');
    at.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    box = boxOf(at);
    name = nameOf(at);
  };
  const api = {
    get at() { return at; },
    set,
    clear() { set(null); },
    /** Find the button again when the list under it was written anew or it is gone. */
    keep(root) {
      if (!at || (at.isConnected && seen(at) && root.contains(at))) {
        if (at && !at.classList.contains('pad-at')) at.classList.add('pad-at');
        return;
      }
      const all = [...root.querySelectorAll(PRESSABLE)].filter(seen);
      const same = all.find(el => nameOf(el) === name);
      const boxes = all.map(boxOf);
      const far = b => Math.hypot(b.x + b.w / 2 - box.x - box.w / 2, b.y + b.h / 2 - box.y - box.h / 2);
      set(same || all[boxes.reduce((m, b, i) => (m < 0 || far(b) < far(boxes[m]) ? i : m), -1)]);
    },
    /** Move. The first press only shows where it is: on `first`, or the first button there is. */
    step(root, dir, first = null) {
      api.keep(root);
      const all = [...root.querySelectorAll(PRESSABLE)].filter(seen);
      if (!at) return set(first && seen(first) ? first : all[0]);
      const i = nextBox(all.map(boxOf), boxOf(at), dir);
      if (i >= 0) set(all[i]);
    },
    press(root) {
      api.keep(root);
      if (!at) return false;
      at.click();
      return true;
    }
  };
  return api;
}
