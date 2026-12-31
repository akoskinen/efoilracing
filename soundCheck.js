// Safari grants playback per media element. Probe the actual players through
// silent Web Audio outputs. Muting the elements would test a different policy.
import {
  audioContext, prepareAmbience, setStreamLevel, isSoundMuted, onSoundMuted, setSoundMuted
} from './waterSound.js';

const tests = new WeakMap();
export const testingPlayer = audio => tests.has(audio);

// A real race event takes priority over a pending network request. Its player
// must never be rewound by a late play() resolution.
export function claimPlayer(audio, level = 1) {
  tests.get(audio)?.();
  if (audio.error) audio.load();
  setStreamLevel(audio, level);
}

export function checkPlayer(audio, done) {
  if (testingPlayer(audio)) return;
  if (!audio.paused) return done('ready');
  setStreamLevel(audio, 0);
  // Keep the output silent until gameplay takes this player. In particular,
  // pause() doesn't guarantee that the hardware output queue is empty.
  const timeout = setTimeout(() => finish('error'), 15000);
  const finish = (status = 'pending') => {
    if (tests.get(audio) !== finish) return;
    clearTimeout(timeout);
    tests.delete(audio);
    audio.pause();
    audio.currentTime = 0;
    // Safari would play the piece it has read ahead before the first real start.
    if (status === 'ready') audio.load();
    done(status);
  };
  tests.set(audio, finish);
  if (audio.error) audio.load();
  audio.play().then(() => finish('ready'), err => {
    finish(err.name === 'NotAllowedError' ? 'blocked' : 'error');
  });
}

const labels = {
  lake: 'Lake water', hull: 'Hull wash',
  wind: 'Wind', voice: 'Commentary',
  birds: 'Birdsong', hawk: 'Hawk',
  collision: 'Buoy impact', boomStop: 'Finish',
  music: 'Lap music', epic: 'Epic music'
};

// With `early`, the sounds only have to be allowed to play. They go on loading
// while the replay runs, and each joins in when it is there.
export function installSoundCheck(players, voiceClip, { early = false } = {}) {
  const dialog = document.getElementById('soundCheck');
  const title = document.getElementById('soundTitle');
  const hint = document.getElementById('soundHint');
  const skip = document.getElementById('soundSkip');
  const list = document.getElementById('soundChecks');
  const rows = {};
  const status = {};
  for (const [id, label] of Object.entries(labels)) {
    const row = document.createElement('span');
    row.setAttribute('role', 'checkbox');
    row.setAttribute('aria-readonly', 'true');
    row.setAttribute('aria-checked', 'false');
    row.append(document.createElement('i'), label);
    list.append(row);
    rows[id] = row;
    status[id] = 'pending';
  }

  let ctx;
  let unlocked = false;
  let needsGesture = false;
  let finished = false;
  let released = false;
  let tapped = false;
  let timer;
  const touch = matchMedia('(pointer: coarse)');
  const instruction = () => touch.matches ? 'Tap the screen to turn on audio.' : 'Click anywhere or press a key.';

  // A refusal comes at once, so without a tap a moment is enough to know.
  function release() {
    if (!early || released || !unlocked || needsGesture || Object.values(status).includes('blocked')) return;
    if (!tapped) {
      setTimeout(() => { tapped = true; update(); }, 400);
      return;
    }
    released = true;
    if (dialog.open) dialog.close();
  }

  function update() {
    if (isSoundMuted() || finished || released || document.hidden) return;
    release();
    if (released) return;
    const values = Object.values(status);
    const blocked = needsGesture || values.includes('blocked');
    const failed = values.includes('error');
    for (const [id, row] of Object.entries(rows)) {
      row.setAttribute('aria-checked', String(unlocked && status[id] === 'ready'));
      row.setAttribute('aria-invalid', String(status[id] === 'error'));
    }
    if (unlocked && values.every(v => v === 'ready')) {
      finished = true;
      ctx.removeEventListener('statechange', running);
      clearTimeout(timer);
      if (dialog.open) {
        dialog.classList.add('ready');
        title.textContent = 'Sound ready';
        hint.textContent = 'All sounds enabled.';
        setTimeout(() => dialog.close(), 550);
      }
      return;
    }
    // Slow downloads and broken assets are not autoplay denials.
    if (!dialog.open && !blocked) return;
    title.textContent = blocked ? 'Enable sound' : failed ? 'Retry sound' : 'Checking sound';
    hint.textContent = blocked ? instruction() : failed ? 'Some sounds didn’t load. Try again.' : 'Preparing the remaining sounds…';
    if (!dialog.open) dialog.showModal();
  }

  function result(id, value) {
    if (id === 'calls') status.birds = status.hawk = value;
    else status[id] = value;
    update();
  }

  function running() {
    if (ctx.state !== 'running') return;
    unlocked = true;
    needsGesture = false;
    clearTimeout(timer);
    update();
  }

  // Keep resume() and every play() in the same gesture stack, before any await.
  function check() {
    if (finished || isSoundMuted() || document.hidden) return;
    if (!ctx) {
      ctx = audioContext();
      if (!ctx) return;
      ctx.addEventListener('statechange', running);
    }
    if (ctx.state !== 'running') {
      ctx.resume().then(running, () => {
        needsGesture = true;
        update();
      });
      // Some engines leave resume pending indefinitely until a gesture.
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!unlocked && ctx.state === 'suspended') {
          needsGesture = true;
          update();
        }
      }, 500);
    } else running();

    if (!players.voice.src) players.voice.src = voiceClip;
    // Once the ride has the players, a check would rewind them.
    if (!released) for (const [id, audio] of Object.entries(players)) {
      if (status[id] === 'ready' || testingPlayer(audio)) continue;
      status[id] = 'pending';
      checkPlayer(audio, value => result(id, value));
    }
    if ([status.lake, status.hull, status.birds].some(s => s !== 'ready')) {
      prepareAmbience((id, ok) => result(id, ok ? 'ready' : 'error'));
    }
    update();
  }

  function mute() {
    setSoundMuted(true);
    dialog.close();
  }
  dialog.addEventListener('cancel', e => { e.preventDefault(); mute(); });
  dialog.addEventListener('click', e => {
    if (finished) return;
    if (skip.contains(e.target)) mute();
    else { tapped = true; check(); }
  });
  window.addEventListener('keydown', e => {
    if (!dialog.open) return;
    e.stopPropagation();
    if (e.key === 'Tab' || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target === skip && (e.key === 'Enter' || e.key === ' ')) return;
    e.preventDefault();
    if (e.repeat || finished) return;
    if (e.key === 'Escape' || e.key.toLowerCase() === 'm') mute();
    else { tapped = true; check(); }
  }, true);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !finished) check();
  });
  onSoundMuted(muted => {
    if (muted) {
      clearTimeout(timer);
      if (dialog.open) dialog.close();
      for (const player of Object.values(players)) tests.get(player)?.();
    } else check();
  });

  // Autoplay can be allowed while the players are still being checked.
  // Don't cover the prompt or strand the tour on an unavailable asset.
  return () => !dialog.open && (finished || released || isSoundMuted() || !ctx ||
    (unlocked && Object.values(status).includes('error')));
}
