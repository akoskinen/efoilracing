////////////////////////////////////////////////////////////
// boardSetup.js — the board, large, to look at from all sides and choose.
//
// Fills the screen. Behind it is the last picture of the ride or the globe,
// blurred once as it opens, so nothing under it has to be drawn. A drag turns
// the board, a pinch or the wheel brings it closer, and until then it turns by
// itself. The board is drawn by chaseBoard3d.js, with the same model as the ride.
//
// Along the bottom are the four things to choose: the board's colour, front
// wing, back wing and propeller. The view goes in to the one picked, and
// "How it rides" shows what the choice does, from the ride's own numbers
// (foilSetup.js), with a white mark where the standard setup is.
////////////////////////////////////////////////////////////

import { BOARD_COLOURS, colourById } from './boards.js';
import { partById, PARTS, rideBars, STANDARD_SETUP } from './foilSetup.js';

export const VIEW = { yaw: 0.72, tilt: 0.24, near: 1 };
const TILT_MAX = 1.45;
const NEAR = [0.8, 3.2];
const TURN_RAD_S = 0.16;
const BACK_PX = 200;       // the blurred picture is this wide

/**
 * The things to choose. `at` is the spot looked at, metres to starboard, up and ahead
 * of the board's middle, `near` how much closer than the whole board, and
 * `yaw` and `tilt` where it is seen from.
 */
export const TABS = [
  { id: 'board', name: 'Board', short: 'Board', at: [0, 0, 0], near: 1, yaw: VIEW.yaw, tilt: VIEW.tilt },
  { id: 'front', name: 'Front wing', short: 'Front', at: [0, -0.46, -0.2], near: 1.9, yaw: 0.6, tilt: 0.42 },
  { id: 'back', name: 'Back wing', short: 'Back', at: [0, -0.45, -0.68], near: 2.7, yaw: Math.PI - 0.6, tilt: 0.42 },
  { id: 'prop', name: 'Propeller', short: 'Prop', at: [0, -0.36, -0.62], near: 4.4, yaw: Math.PI - 0.7, tilt: 0.2 }
];
const GLIDE_S = 0.22;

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
 * `draw(ctx, w, h, look)` draws the board and says if it could. `bindTap` is the
 * HUD's own. `onPick(kind, id)` is a new choice, `onOpen` and `onClose` stop and go on.
 */
export function createBoardSetup({ root, draw, bindTap, onPick, onOpen, onClose }) {
  const el = name => root.querySelector('.' + name);
  const back = el('setupBack');
  const canvas = el('setupBoard');
  const ctx = canvas.getContext('2d');
  const view = { ...VIEW };
  // Where the view is on its way to: the part looked at, and from where until a drag.
  const spot = { at: [0, 0, 0], near: 1 };
  const blades = { angle: 0, open: 0, sweep: 0 };
  let heading = null;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let open = false;
  let covered = false;
  let touched = false;
  let locked = false;
  let tab = TABS[0];
  let state = null;
  let room = null;           // the part of the picture nothing covers, as shares of it

  const button = (host, html, onTap) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = html;
    host.append(b);
    bindTap(b, onTap);
    return b;
  };
  const tabs = TABS.map(t => {
    const b = button(el('setupTabs'), `<small>${t.name}</small><em>${t.short}</em><b></b>`, () => api.pickTab(t.id));
    b.setAttribute('role', 'tab');
    return b;
  });
  // One list of choices for each, of which one shows.
  const lists = TABS.map(t => {
    const host = document.createElement('div');
    host.className = 'setupList' + (t.id === 'board' ? ' setupColours' : '');
    host.setAttribute('role', 'radiogroup');
    host.setAttribute('aria-label', t.id === 'board' ? 'Colour' : t.name);
    el('setupChoices').insertBefore(host, el('setupLock'));
    for (const c of t.id === 'board' ? BOARD_COLOURS : PARTS[t.id]) {
      const b = button(host, t.id === 'board' ? `<i></i><span>${c.name}</span>` : `<span>${c.name}</span><small>${c.note}</small>`, () => onPick(t.id, c.id));
      b.dataset.id = c.id;
      b.setAttribute('role', 'radio');
      if (t.id !== 'board') continue;
      b.firstChild.style.background = c.color;
      b.classList.toggle('hex', c.id === 'hex');
    }
    return host;
  });
  const standard = rideBars(STANDARD_SETUP);
  const bars = standard.map(line => {
    const row = document.createElement('div');
    row.innerHTML = `<span>${line.name}</span><span></span><i><u></u><s style="left:${line.share * 100}%"></s></i>`;
    el('setupBars').append(row);
    return { value: row.children[1], fill: row.querySelector('u') };
  });
  bindTap(el('setupDone'), () => api.set(false));

  function measure() {
    const all = canvas.getBoundingClientRect();
    if (!all.width || !all.height) return;
    const box = name => el(name).getBoundingClientRect();
    const [list, ride, foot] = [box('setupChoices'), box('setupRide'), box('setupFoot')];
    // Upright, everything is under the board. Otherwise it stands between them, and may reach a little over.
    const under = list.width > all.width * 0.6;
    const [x0, x1] = under ? [0, all.width] : [list.right - 60, ride.left + 60];
    const [y0, y1] = under ? [box('setupLift').bottom - 6, list.top] : [all.height * 0.03, foot.top];
    room = { x: x0 / all.width, y: y0 / all.height, w: (x1 - x0) / all.width, h: Math.max(0.15, (y1 - y0) / all.height) };
  }
  if (window.ResizeObserver) new ResizeObserver(measure).observe(root);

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
    heading = null;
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
    get tab() { return tab.id; },
    /** Open or close. `locked` in a timed lap: the wings can be looked at, not changed. */
    set(on, { done = 'Ride it', locked: lock = false } = {}) {
      if (on === open) return;
      open = on;
      covered = false;
      root.classList.toggle('open', on);
      document.body.classList.toggle('setup-open', on);
      if (on) {
        fingers.clear();
        locked = lock;
        root.classList.toggle('locked', locked);
        lists.forEach((l, i) => { for (const b of l.children) b.disabled = locked && i > 0; });
        api.pickTab('board');
        Object.assign(view, VIEW);
        Object.assign(spot, { at: [...tab.at], near: tab.near });
        heading = null;
        touched = false;
        el('setupDone').textContent = done;
        onOpen();
        measure();
      } else onClose();
    },
    pickTab(id) {
      tab = TABS.find(t => t.id === id) || TABS[0];
      tabs.forEach((b, i) => {
        b.classList.toggle('on', TABS[i] === tab);
        b.setAttribute('aria-selected', TABS[i] === tab ? 'true' : 'false');
      });
      lists.forEach((l, i) => { l.hidden = TABS[i] !== tab; });
      root.dataset.tab = tab.id;
      heading = { yaw: tab.yaw, tilt: tab.tilt, near: 1 };
      measure();
    },
    stepTab(dir) {
      const n = TABS.length;
      api.pickTab(TABS[(TABS.indexOf(tab) + dir + n) % n].id);
    },
    /** Show what is chosen: `{ colour, setup }`. */
    show(now) {
      state = { colour: now.colour, setup: { ...now.setup } };
      const chosen = [now.colour, now.setup.front, now.setup.back, now.setup.prop];
      const names = [`Laird 5'2, ${colourById(now.colour).name}`, ...['front', 'back', 'prop'].map(k => partById(k, now.setup[k]).name)];
      lists.forEach((l, i) => {
        for (const b of l.children) {
          b.classList.toggle('on', b.dataset.id === chosen[i]);
          b.setAttribute('aria-checked', b.dataset.id === chosen[i] ? 'true' : 'false');
        }
        tabs[i].lastChild.textContent = names[i];
      });
      rideBars(now.setup).forEach((line, i) => {
        bars[i].value.textContent = line.value;
        bars[i].fill.style.width = line.share * 100 + '%';
      });
      canvas.setAttribute('aria-label', names.join(', '));
    },
    turn(dx, dy) { touched = true; heading = null; turnView(view, dx, dy); },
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
      const ease = still.matches ? 1 : 1 - Math.exp(-dt / GLIDE_S);
      spot.at = spot.at.map((v, i) => v + (tab.at[i] - v) * ease);
      spot.near *= (tab.near / spot.near) ** ease;
      // A folding propeller opens to be looked at.
      blades.open += ((tab.id === 'prop' ? 1 : 0) - blades.open) * ease;
      if (heading) {
        // The short way round.
        const turn = 2 * Math.PI;
        const off = ((heading.yaw - view.yaw) % turn + turn * 1.5) % turn - turn / 2;
        view.yaw += off * ease;
        view.tilt += (heading.tilt - view.tilt) * ease;
        view.near += (heading.near - view.near) * ease;
        if (Math.abs(off) < 0.004) heading = null;
      } else if (!touched && !still.matches) view.yaw += TURN_RAD_S * dt;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(canvas.clientWidth * ratio);
      const h = Math.round(canvas.clientHeight * ratio);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.clearRect(0, 0, w, h);
      if (state) draw(ctx, w, h, { yaw: view.yaw, tilt: view.tilt, near: view.near * spot.near, at: spot.at, room: room || undefined, prop: blades, setup: state.setup });
    }
  };
  return api;
}
