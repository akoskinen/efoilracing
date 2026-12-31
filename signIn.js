////////////////////////////////////////////////////////////
// signIn.js — the window for signing in with the eFoil Racing app.
//
// Opening it asks for a code at once. On a computer it is a QR code to scan, on a
// phone a button that opens the app. The rider says yes there, and the window finds
// out by asking every few seconds. Only on a computer are the two codes to be compared:
// on a phone the app covers this window.
// Signed in, it shows who, and their best on each Simulator board. Behind it is the
// ride, blurred, as in the board setup. simBoard.js talks to the server.
////////////////////////////////////////////////////////////

import { takePicture } from './backdrop.js';
import { QUIET, qrCode } from './qr.js';
import { canSignIn, fetchMe, keptKey, redeemSignIn, signOut, startSignIn } from './simBoard.js';

const ASK_MS = 2500;

function drawCode(canvas, text) {
  const code = qrCode(text);
  canvas.hidden = !code;
  if (!code) return;
  const k = Math.max(4, Math.floor(232 / (code.length + 2 * QUIET)));
  canvas.width = canvas.height = (code.length + 2 * QUIET) * k;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#0b151c';
  code.forEach((row, y) => row.forEach((on, x) => {
    if (on) c.fillRect((x + QUIET) * k, (y + QUIET) * k, k, k);
  }));
}

/**
 * `phone`: the app is on this very device, so there is nothing to scan. `touch`: it may be.
 * `onSigned(rider)` is told of every change, null when signed out.
 */
export function createSignIn({ root, bindTap, phone, touch, onOpen, onClose, onSigned }) {
  const el = name => root.querySelector('.' + name);
  const back = el('signBack');
  const title = el('signTitle');
  const say = el('signSay');
  const qr = el('signQr');
  const code = el('signCode');
  const app = el('signApp');
  const bests = el('signBests');
  const again = el('signAgain');
  const out = el('signOut');
  let open = false;
  let covered = false;
  let turn = 0;
  let wake = null;

  function show({ head, text = '', start = null, laps = [], retry = '', signedIn = false }) {
    title.textContent = head;
    say.textContent = text;
    code.textContent = start ? start.code : '';
    if (start && !phone) drawCode(qr, start.link);
    else qr.hidden = true;
    app.hidden = !(start && (phone || touch));
    if (start) app.href = start.link;
    else app.removeAttribute('href');
    bests.textContent = '';
    for (const lap of laps) {
      const row = document.createElement('p');
      const time = document.createElement('b');
      time.textContent = lap.time.toFixed(3);
      row.append(lap.name, time, lap.rank ? `number ${lap.rank}` : '');
      bests.append(row);
    }
    again.hidden = !retry;
    again.textContent = retry;
    out.hidden = !signedIn;
  }

  // The timer rests while the phone is in the app, so coming back asks at once.
  const pause = () => new Promise(done => {
    const timer = setTimeout(done, ASK_MS);
    wake = () => { clearTimeout(timer); done(); };
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake?.(); });

  async function begin() {
    const mine = ++turn;
    const ours = () => open && turn === mine;
    if (!canSignIn()) {
      return show({ head: 'Sign in with eFoil Racing', text: 'Signing in works on sim.efoil.racing.' });
    }
    show({ head: 'Sign in with eFoil Racing', text: 'Asking for a code\u2026' });
    let start;
    try {
      start = await startSignIn();
    } catch (err) {
      console.warn('Sign-in: no code', err);
      if (ours()) show({ head: 'Sign in with eFoil Racing', text: 'Couldn\u2019t reach eFoil Racing.', retry: 'Try again' });
      return;
    }
    if (!ours()) return;
    const ends = Date.now() + start.expiresIn * 1000;
    show({
      head: 'Sign in with eFoil Racing',
      text: phone ? 'Say yes in the eFoil Racing app.'
        : touch ? 'Open the app here or scan this with your phone, and say yes in the app.'
          : 'Scan this with your phone and say yes if it shows the same code.',
      start
    });
    while (ours()) {
      await pause();
      if (!ours()) return;
      let state = 'waiting';
      try {
        state = await redeemSignIn(start);
      } catch { /* no answer: ask again */ }
      // The key is kept by now, so it counts even if the window was closed meanwhile.
      if (state === 'signed-in') {
        onSigned(keptKey()?.rider || null);
        if (ours()) who();
        return;
      }
      if (ours() && (state === 'over' || Date.now() > ends)) {
        return show({ head: 'That code ran out', text: 'A code works for five minutes.', retry: 'New code' });
      }
    }
  }

  async function who() {
    const mine = ++turn;
    const ours = () => open && turn === mine;
    const head = () => `Signed in as ${keptKey()?.rider || 'a rider'}`;
    const text = 'Your laps on the official courses go to the Simulator board in the eFoil Racing app. Your own laps from the water are on the leaderboard here.';
    show({ head: head(), text, signedIn: true });
    try {
      const me = await fetchMe();
      onSigned(me?.rider || null);
      if (!ours()) return;
      if (me) show({ head: head(), text, laps: me.bests, signedIn: true });
      else begin();
    } catch (err) {
      console.warn('Sign-in: could not ask who is signed in', err);
    }
  }

  bindTap(again, begin);
  bindTap(out, () => {
    signOut();
    onSigned(null);
    api.set(false);
  });
  bindTap(el('signDone'), () => api.set(false));

  const api = {
    get open() { return open; },
    /** True once the last frame is behind the window, so nothing under it has to be drawn. */
    get covers() { return open && covered; },
    set(on) {
      if (open === !!on) return;
      open = !!on;
      covered = false;
      turn++;
      wake?.();
      root.classList.toggle('open', open);
      document.body.classList.toggle('sign-in-open', open);
      if (open) {
        onOpen();
        if (keptKey()) who();
        else begin();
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
