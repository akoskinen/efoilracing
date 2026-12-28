////////////////////////////////////////////////////////////
// shareReplay.js — the window that shares a replay: a picture with a QR code, and the link.
//
// The picture is the replay itself at the first buoy, taken by engine.js in the camera
// the replay is in. `drawCard` puts the team's emblem, the course, the riders and the
// code on it. Behind the window is the ride, blurred, as in the board setup.
////////////////////////////////////////////////////////////

import { takePicture } from './backdrop.js';
import { QUIET, qrCode } from './qr.js';

/** The picture's size, by how the screen is held. */
export const cardSize = (w, h) => (w > h ? { w: 1600, h: 1000 } : { w: 1080, h: 1350 });

const FONT = 'system-ui, -apple-system, Helvetica, sans-serif';
const MOST_RIDERS = 5;

/** The riders on the card, fastest first: [{ name, time }], and how many more there are. */
export function cardRiders(riders, most = MOST_RIDERS) {
  return riders.length <= most ? { rows: riders, more: 0 } : { rows: riders.slice(0, most - 1), more: riders.length - most + 1 };
}

/** How big each square of the code is: whole pixels, big enough to scan off a phone. */
export function codeScale(squares, cardW) {
  const want = cardW * 0.2;
  return Math.max(5, Math.floor(want / (squares + 2 * QUIET)));
}

function fitText(c, text, w) {
  if (c.measureText(text).width <= w) return text;
  let s = text;
  while (s.length > 1 && c.measureText(s + '\u2026').width > w) s = s.slice(0, -1);
  return s.trimEnd() + '\u2026';
}

/** Paint the card over the photo already in `c`. `info` is { course, riders, link, credit }. */
export function drawCard(c, w, h, info, emblem) {
  const pad = Math.round(w * 0.035);
  const shade = c.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, 'rgba(6,14,20,.5)');
  shade.addColorStop(0.24, 'rgba(6,14,20,0)');
  shade.addColorStop(0.55, 'rgba(6,14,20,0)');
  shade.addColorStop(1, 'rgba(6,14,20,.88)');
  c.fillStyle = shade;
  c.fillRect(0, 0, w, h);

  if (emblem?.naturalWidth) {
    const eh = Math.round(h * (w > h ? 0.25 : 0.19));
    c.drawImage(emblem, pad, pad, eh * emblem.naturalWidth / emblem.naturalHeight, eh);
  }

  // The code, with its light border, in the bottom right corner.
  const credit = 15;
  const foot = h - pad - credit;
  const code = qrCode(info.link);
  let left = w - pad;
  if (code) {
    const k = codeScale(code.length, w);
    const side = (code.length + 2 * QUIET) * k;
    left = w - pad - side;
    const top = foot - side;
    c.fillStyle = '#fff';
    c.beginPath();
    if (c.roundRect) c.roundRect(left, top, side, side, 3 * k);
    else c.rect(left, top, side, side);
    c.fill();
    c.fillStyle = '#0b151c';
    code.forEach((row, y) => row.forEach((on, x) => {
      if (on) c.fillRect(left + (x + QUIET) * k, top + (y + QUIET) * k, k, k);
    }));
    c.fillStyle = '#fff';
    c.font = `600 24px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.fillText('Scan to watch', left + side / 2, top - 16);
  }

  // Who and where, from the bottom up.
  const room = left - pad - 40;
  const { rows, more } = cardRiders(info.riders);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  let y = foot - 4;
  c.fillStyle = '#7fd4ff';
  c.font = `600 26px ${FONT}`;
  c.fillText('sim.efoil.racing', pad, y);
  y -= 48;
  const line = 42;
  if (more) {
    c.fillStyle = 'rgba(255,255,255,.75)';
    c.font = `400 28px ${FONT}`;
    c.fillText(`and ${more} more`, pad, y);
    y -= line;
  }
  c.font = `600 32px ${FONT}`;
  const timeW = Math.max(0, ...rows.map(r => c.measureText(r.time).width));
  for (const r of [...rows].reverse()) {
    c.font = `600 32px ${FONT}`;
    c.fillStyle = '#fff';
    c.fillText(r.time, pad, y);
    c.font = `400 32px ${FONT}`;
    c.fillText(fitText(c, r.note ? `${r.name} \u00b7 ${r.note}` : r.name, room - timeW - 22), pad + timeW + 22, y);
    y -= line;
  }
  y -= 12;
  c.font = `700 46px ${FONT}`;
  c.fillStyle = '#fff';
  c.fillText(fitText(c, info.course, room), pad, y);

  c.font = `400 ${credit}px ${FONT}`;
  c.fillStyle = 'rgba(255,255,255,.6)';
  c.fillText(fitText(c, info.credit || '', w - 2 * pad), pad, h - pad * 0.55);
}

const later = ms => new Promise(r => setTimeout(r, ms));

// Pages without https, as on the home network, have no clipboard of their own.
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { /* the old way */ }
  const box = document.createElement('textarea');
  box.value = text;
  box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  document.body.append(box);
  box.select();
  box.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* not allowed */ }
  box.remove();
  return ok;
}

/**
 * `make()` checks the laps and gives { info, note } or { problem }; `photo(w, h)` resolves to a
 * canvas with the replay at the first buoy. `onOpen` and `onClose` hold and go on.
 */
export function createShareReplay({ root, bindTap, make, photo, onOpen, onClose }) {
  const el = name => root.querySelector('.' + name);
  const back = el('shareBack');
  const img = el('sharePicture');
  const say = el('shareSay');
  const link = el('shareLink');
  const copy = el('shareCopy');
  const save = el('shareSave');
  const send = el('shareSend');
  let open = false;
  let covered = false;
  let turn = 0;
  let info = null;
  let file = null;
  let src = '';

  const tell = text => { say.textContent = text; };

  function reset() {
    if (src) URL.revokeObjectURL(src);
    src = '';
    info = file = null;
    img.hidden = true;
    img.removeAttribute('src');
    link.textContent = '';
    for (const b of [copy, save, send]) b.hidden = true;
  }

  async function fill() {
    const mine = ++turn;
    const ours = () => open && turn === mine;
    tell('Taking the picture\u2026');
    const [made, shot, emblem] = await Promise.all([
      make().catch(err => {
        console.warn('Share: could not make the link', err);
        return { problem: 'Couldn\u2019t make the link. Try again in a moment.' };
      }).then(m => {
        if (ours() && m.problem) tell(m.problem);
        return m;
      }),
      photo().catch(err => {
        console.warn('Share: no picture', err);
        return null;
      }),
      new Promise(done => {
        const i = new Image();
        i.onload = i.onerror = () => done(i);
        i.src = 'img/efoil-racing-team.png';
      })
    ]);
    if (!ours()) return;
    if (made.problem) return tell(made.problem);
    info = made.info;
    link.textContent = info.link;
    copy.hidden = false;
    tell(made.note || '');
    if (!shot) return tell('The picture didn\u2019t work, but the link does.');
    drawCard(shot.getContext('2d'), shot.width, shot.height, info, emblem);
    const blob = await new Promise(done => shot.toBlob(done, 'image/jpeg', 0.92));
    if (!ours() || !blob) return;
    file = new File([blob], `${info.file}.jpg`, { type: 'image/jpeg' });
    src = URL.createObjectURL(blob);
    img.src = src;
    img.hidden = false;
    save.hidden = false;
    // The phone's own share sheet, where the page may use it.
    let can = false;
    try { can = !!navigator.canShare?.({ files: [file] }); } catch { /* no */ }
    send.hidden = !can;
  }

  bindTap(copy, async () => {
    const ok = await copyText(info.link);
    copy.textContent = ok ? 'Copied' : 'Select the link to copy it';
    await later(1800);
    copy.textContent = 'Copy link';
  });
  // The two below have to run in the click itself, or the browser refuses them.
  save.addEventListener('click', () => {
    if (!src) return;
    const a = document.createElement('a');
    a.href = src;
    a.download = file.name;
    document.body.append(a);
    a.click();
    a.remove();
  });
  send.addEventListener('click', () => {
    navigator.share({ files: [file], title: info.title, text: `${info.title}\n${info.link}` })
      .catch(err => { if (err.name !== 'AbortError') tell('Sharing didn\u2019t work here. Copy the link instead.'); });
  });
  bindTap(el('shareDone'), () => api.set(false));

  const api = {
    get open() { return open; },
    /** True once the last frame is behind the window, so nothing under it has to be drawn. */
    get covers() { return open && covered; },
    set(on) {
      if (open === !!on) return;
      open = !!on;
      covered = false;
      turn++;
      reset();
      root.classList.toggle('open', open);
      document.body.classList.toggle('share-open', open);
      if (open) {
        onOpen();
        fill();
        root.focus({ preventScroll: true });
      } else {
        document.activeElement?.blur?.();
        onClose();
      }
    },
    cover(layers) {
      if (open && !covered) covered = takePicture(back, layers);
    }
  };
  return api;
}
