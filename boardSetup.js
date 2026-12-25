////////////////////////////////////////////////////////////
// boardSetup.js — the board, large, to look at from all sides and choose.
//
// Fills the screen. Behind it is the last picture of the ride or the globe,
// blurred once as it opens, so nothing under it has to be drawn. A drag turns
// the board, a pinch or the wheel brings it closer, and until then it turns by
// itself. The board is drawn by chaseBoard3d.js, with the same model as the ride.
////////////////////////////////////////////////////////////

import { BOARD_COLOURS, colourById } from './boards.js';

export const VIEW = { yaw: 0.72, tilt: 0.24, near: 1 };
const TILT_MAX = 1.45;
const NEAR = [0.8, 3.2];
const TURN_RAD_S = 0.16;
const BACK_PX = 200;       // the blurred picture is this wide

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Turn `view` by a drag of (dx, dy) px. The point under the finger goes with it. */
export function turnView(view, dx, dy) {
  view.yaw -= dx * 0.008 / Math.sqrt(view.near);
  view.tilt = clamp(view.tilt + dy * 0.006 / Math.sqrt(view.near), -TILT_MAX, TILT_MAX);
}
export function zoomView(view, by) {
  view.near = clamp(view.near * by, NEAR[0], NEAR[1]);
}

/**
 * `draw(ctx, w, h, view)` draws the board and says if it could. `bindTap` is the
 * HUD's own. `onPick(id)` is a new colour, `onOpen` and `onClose` stop and go on.
 */
export function createBoardSetup({ root, draw, bindTap, onPick, onOpen, onClose }) {
  const el = name => root.querySelector('.' + name);
  const back = el('setupBack');
  const canvas = el('setupBoard');
  const ctx = canvas.getContext('2d');
  const view = { ...VIEW };
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let open = false;
  let covered = false;
  let touched = false;
  let picked = '';

  const colours = el('setupColours');
  for (const c of BOARD_COLOURS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.id = c.id;
    b.setAttribute('role', 'radio');
    b.innerHTML = `<i></i><span>${c.name}</span>`;
    b.firstChild.style.background = c.color;
    b.classList.toggle('hex', c.id === 'hex');
    colours.append(b);
    bindTap(b, () => onPick(c.id));
  }
  bindTap(el('setupDone'), () => api.set(false));

  const fingers = new Map();
  let spread = 0;
  const gap = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener('pointerdown', e => {
    if (e.button) return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    spread = fingers.size === 2 ? gap() : 0;
    touched = true;
  });
  canvas.addEventListener('pointermove', e => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const share = 1 / fingers.size;
    turnView(view, (e.clientX - f.x) * share, (e.clientY - f.y) * share);
    f.x = e.clientX;
    f.y = e.clientY;
    if (fingers.size === 2 && spread > 0) {
      const now = gap();
      zoomView(view, now / spread);
      spread = now;
    }
  });
  const lift = e => { fingers.delete(e.pointerId); spread = 0; };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  root.addEventListener('wheel', e => {
    e.preventDefault();
    e.stopPropagation();
    zoomView(view, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
  }, { passive: false });

  const api = {
    get open() { return open; },
    /** True once the picture behind is taken, so what is under it can rest. */
    get covers() { return open && covered; },
    set(on, done = 'Ride it') {
      if (on === open) return;
      open = on;
      covered = false;
      root.classList.toggle('open', on);
      document.body.classList.toggle('setup-open', on);
      if (on) {
        Object.assign(view, VIEW);
        touched = false;
        fingers.clear();
        el('setupDone').textContent = done;
        onOpen();
      } else onClose();
    },
    show(id) {
      if (picked === id) return;
      picked = id;
      for (const b of colours.children) {
        b.classList.toggle('on', b.dataset.id === id);
        b.setAttribute('aria-checked', b.dataset.id === id ? 'true' : 'false');
      }
      canvas.setAttribute('aria-label', `Laird 5'2, ${colourById(id).name}`);
    },
    turn(dx, dy) { touched = true; turnView(view, dx, dy); },
    zoom(by) { touched = true; zoomView(view, by); },
    /** Take the picture that was just drawn. In the same frame: a WebGL canvas forgets it. */
    cover(layers) {
      const { width, height } = layers[layers.length - 1];
      if (!width || !height) return;
      back.width = BACK_PX;
      back.height = Math.max(1, Math.round(BACK_PX * height / width));
      const c = back.getContext('2d');
      c.fillStyle = '#16242d';
      c.fillRect(0, 0, back.width, back.height);
      for (const layer of layers) {
        if (layer.width && layer.height) c.drawImage(layer, 0, 0, back.width, back.height);
      }
      covered = true;
    },
    frame(dt) {
      if (!open) return;
      if (!touched && !still.matches) view.yaw += TURN_RAD_S * dt;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(canvas.clientWidth * ratio);
      const h = Math.round(canvas.clientHeight * ratio);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.clearRect(0, 0, w, h);
      draw(ctx, w, h, view);
    }
  };
  return api;
}
