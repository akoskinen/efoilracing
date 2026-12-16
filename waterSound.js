// waterSound.js
//
// Calm water round the board, made in Web Audio, nothing to download:
//   - lapping: every second or so a small ripple meets the board: a wet
//     plap, now and then a hollow knock from the board, a short wash along
//     the side and a sprinkle of droplets falling back, often in pairs;
//   - tiny splashes here and there on the water between the laps;
//   - a very light breeze under it all, faint and nearly steady.
// Everything wet is made of short grains of filtered noise. Long swells of
// noise sounded like gusting wind, and sine chirps like bubbles; Antti
// wanted neither.
// It plays while the board sits still or idles, and fades out by about
// 12 km/h (STILL_FADE_KMH). Stopping from speed lets the wash catch up for a
// few seconds: bigger, more frequent laps (`washAmount`).
//
// `createWaterSound(ctx, out)` only builds the graph and schedules events, so
// it runs the same in an OfflineAudioContext (used to check the levels).
// `stepWaterSound` is the live side: one AudioContext, opened on the first
// tap or key (Safari will not start audio without one), muted with M.

export const STILL_FADE_KMH = 12;
// How fast the remembered top speed falls back after stopping (km/h a second).
// Stopping from 30 km/h gives about 8 s of wash.
const PEAK_DECAY_KMH_S = 3.5;
const MASTER_LEVEL = 0.8;
// The breeze under the water, kept faint (before MASTER_LEVEL).
const BREEZE_LEVEL = 0.024;
// The splashes, relative to the breeze (before MASTER_LEVEL).
const WATER_LEVEL = 8;
const MUTE_KEY = 'efoil_sound';

const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** 1 when still, easing to 0 at STILL_FADE_KMH. */
export function stillness(kmh) {
  const k = clamp01(1 - Math.max(0, kmh) / STILL_FADE_KMH);
  return k * k * (3 - 2 * k);
}

/** 0..1: how much of the rider's own wash is still rolling in after slowing. */
export function washAmount(kmh, recentPeakKmh) {
  return clamp01((recentPeakKmh - Math.max(0, kmh) - 4) / 18) * stillness(kmh);
}

function noiseBuffer(ctx, seconds, brown) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      b = (b + 0.02 * w) / 1.02;
      d[i] = b * 3.5;
    } else {
      d[i] = w;
    }
  }
  // Fade the ends together so the loop point doesn't click.
  const edge = Math.min(n >> 3, Math.floor(ctx.sampleRate * 0.05));
  for (let i = 0; i < edge; i++) {
    const a = i / edge;
    d[n - edge + i] = d[n - edge + i] * (1 - a) + d[i] * a;
  }
  return buf;
}

function panner(ctx, pan) {
  if (!ctx.createStereoPanner) return null;
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  return p;
}

const rand = (a, b) => a + Math.random() * (b - a);

export function createWaterSound(ctx, out) {
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(out);

  // Everything wet goes through one gentle lowpass so no grain is harsh.
  const waterBus = ctx.createBiquadFilter();
  waterBus.type = 'lowpass';
  waterBus.frequency.value = 7000;
  waterBus.Q.value = 0.5;
  // Narrow grains of noise carry little energy, so the water gets its own lift.
  const waterGain = ctx.createGain();
  waterGain.gain.value = WATER_LEVEL;
  waterBus.connect(waterGain).connect(master);

  // A very light breeze: brown noise kept low and dull, drifting only a
  // little in level over many seconds. Not part of the water.
  const brown = ctx.createBufferSource();
  brown.buffer = noiseBuffer(ctx, 9.7, true);
  brown.loop = true;
  const breezeLow = ctx.createBiquadFilter();
  breezeLow.type = 'highpass';
  breezeLow.frequency.value = 110;
  const breezeHigh = ctx.createBiquadFilter();
  breezeHigh.type = 'lowpass';
  breezeHigh.frequency.value = 520;
  breezeHigh.Q.value = 0.4;
  const breezeGain = ctx.createGain();
  breezeGain.gain.value = BREEZE_LEVEL;
  brown.connect(breezeLow).connect(breezeHigh).connect(breezeGain).connect(master);
  brown.start();

  const grainNoise = noiseBuffer(ctx, 2, false);

  let mix = { bed: 0, wash: 0 };
  let setBed = 0;
  let nextLap = ctx.currentTime + rand(0.2, 0.8);
  let nextSplash = ctx.currentTime + rand(0.6, 1.6);
  let nextBreeze = ctx.currentTime;

  // A grain of filtered noise: the one building block of the water. Short
  // grains are what make it sound wet rather than windy.
  function grain(t, { type = 'bandpass', freq, q = 1, dur, level, pan, attack = 0.002, sweepTo = 0 }) {
    const src = ctx.createBufferSource();
    src.buffer = grainNoise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0002, t + attack + dur);
    const p = panner(ctx, Math.max(-1, Math.min(1, pan)));
    src.connect(f).connect(g);
    (p ? g.connect(p) : g).connect(waterBus);
    src.start(t, rand(0, 1.8));
    src.stop(t + attack + dur + 0.02);
  }

  // Droplets falling back after a splash: a scatter of tiny, bright ticks,
  // fading as they spread out.
  function sprinkle(t, count, spread, level, pan) {
    for (let i = 0; i < count; i++) {
      const k = Math.pow(Math.random(), 1.4);
      grain(t + 0.015 + spread * k, {
        freq: rand(2200, 5500), q: rand(1.2, 2.5), dur: rand(0.004, 0.014),
        level: level * (1 - 0.7 * k) * rand(0.5, 1), pan: pan + rand(-0.3, 0.3), attack: 0.001
      });
    }
  }

  // One small ripple meeting the board: a wet plap where it hits, now and
  // then a hollow knock from the board, a short wash along the side, and a
  // sprinkle of droplets falling back. Ripples often come in pairs.
  function ripple(t, size, pan) {
    grain(t, { freq: rand(380, 800), q: rand(0.8, 1.4), dur: rand(0.025, 0.05) * (0.8 + 0.4 * size), level: rand(0.06, 0.1) * size, pan });
    if (Math.random() < 0.45) {
      grain(t + 0.003, { freq: rand(150, 240), q: rand(7, 12), dur: rand(0.04, 0.07), level: rand(0.05, 0.09) * size, pan, attack: 0.003 });
    }
    grain(t + rand(0.01, 0.03), { type: 'lowpass', freq: rand(1600, 2600), sweepTo: rand(320, 450), q: 0.7, dur: rand(0.12, 0.26) * (0.8 + 0.5 * size), level: rand(0.018, 0.035) * size, pan, attack: 0.02 });
    sprinkle(t, Math.round(rand(2, 6) * size), rand(0.06, 0.22) * size, 0.035 * size, pan);
  }

  function lap(t) {
    const w = mix.wash;
    const pan = rand(-0.5, 0.5);
    const size = rand(0.6, 1) * (1 + 0.7 * w);
    ripple(t, size, pan);
    if (Math.random() < 0.35 + 0.35 * w) ripple(t + rand(0.09, 0.22), size * rand(0.45, 0.8), pan + rand(-0.2, 0.2));
    return t + rand(0.9, 2.8) * (1 - 0.45 * w);
  }

  // Between the laps, tiny splashes here and there on the water round the board.
  function tinySplash(t) {
    const pan = rand(-0.8, 0.8);
    grain(t, { freq: rand(900, 1900), q: rand(1, 2), dur: rand(0.012, 0.028), level: rand(0.02, 0.045), pan });
    sprinkle(t, Math.round(rand(1, 4)), rand(0.04, 0.12), 0.02, pan);
  }

  function drift(t) {
    // ±15% over many seconds: a calm summer day, not gusts.
    breezeGain.gain.setTargetAtTime(BREEZE_LEVEL * rand(0.85, 1.15), t, 3);
    return t + rand(5, 11);
  }

  return {
    /** bed 0..1 is the overall level; wash 0..1 the wash after stopping. */
    setMix(next, at = ctx.currentTime, tau = 0.35) {
      // Only touch the timeline on a real change, not 60 times a second.
      mix = next;
      const moved = Math.abs(next.bed - setBed) > 0.004 || (next.bed === 0) !== (setBed === 0);
      if (!moved) return;
      setBed = next.bed;
      master.gain.setTargetAtTime(next.bed * MASTER_LEVEL, at, tau);
    },
    /** Schedule laps, small splashes and the breeze drift up to `until` (context seconds). */
    schedule(until) {
      const now = ctx.currentTime;
      // After a pause or a silent stretch, don't fire a backlog all at once.
      if (nextLap < now) nextLap = now + rand(0.1, 0.6);
      if (nextSplash < now) nextSplash = now + rand(0.2, 1);
      if (nextBreeze < now) nextBreeze = now;
      if (mix.bed < 0.01) return;
      while (nextLap < until) nextLap = lap(nextLap);
      while (nextBreeze < until) nextBreeze = drift(nextBreeze);
      while (nextSplash < until) {
        tinySplash(nextSplash);
        nextSplash += Math.random() < 0.2 ? rand(0.08, 0.3) : rand(0.8, 3) * (1 - 0.4 * mix.wash);
      }
    },
    stop() {
      try { brown.stop(); } catch (_) { /* already stopped */ }
      master.disconnect();
    }
  };
}

// --- Live -------------------------------------------------------------------

let ac = null;
let water = null;
let recentPeak = 0;
let quietFor = 0;
let muted = false;
try { muted = localStorage.getItem(MUTE_KEY) === 'off'; } catch (_) { /* private mode */ }
const muteListeners = new Set();

export function isSoundMuted() {
  return muted;
}

export function setSoundMuted(next) {
  muted = !!next;
  try { localStorage.setItem(MUTE_KEY, muted ? 'off' : 'on'); } catch (_) { /* private mode */ }
  for (const fn of muteListeners) fn(muted);
}

export function onSoundMuted(fn) {
  muteListeners.add(fn);
  fn(muted);
}

function openAudio() {
  if (!ac) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      ac = new Ctx();
      water = createWaterSound(ac, ac.destination);
    } catch (err) {
      console.warn('Water sound unavailable:', err);
      ac = null;
      water = null;
      return;
    }
  }
  if (ac.state !== 'running' && !document.hidden) ac.resume().catch(() => {});
}

if (typeof window !== 'undefined') {
  for (const type of ['pointerdown', 'keydown', 'touchend']) {
    window.addEventListener(type, openAudio, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    if (document.hidden) ac.suspend().catch(() => {});
    else if (quietFor < 2) ac.resume().catch(() => {});
  });
}

/**
 * Once a frame. `kmh` is the rider's speed; `active` is false on the globe,
 * under a dialog or while paused, and fades the water out.
 */
export function stepWaterSound(dt, kmh, active) {
  recentPeak = Math.max(kmh, recentPeak - PEAK_DECAY_KMH_S * dt);
  if (!water) return;
  const on = active && !muted;
  const bed = on ? stillness(kmh) : 0;
  const wash = on ? washAmount(kmh, recentPeak) : 0;
  water.setMix({ bed, wash });
  // Rest the audio thread after a couple of silent seconds.
  quietFor = bed < 0.01 ? quietFor + dt : 0;
  if (quietFor > 2) {
    if (ac.state === 'running') ac.suspend().catch(() => {});
    return;
  }
  if (ac.state === 'suspended' && !document.hidden) ac.resume().catch(() => {});
  water.schedule(ac.currentTime + 0.3);
}
