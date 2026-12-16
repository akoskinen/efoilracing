// waterSound.js
//
// Calm water round the board, made in Web Audio, nothing to download:
//   - lapping: every second or three a ripple meets the board, a short wet
//     slap and a cluster of low bubbles (sine chirps that rise in pitch, as
//     a closing air bubble does);
//   - drips and plips: single, higher bubbles now and then;
//   - a very light breeze under it all, faint and nearly steady.
// Long swells of noise sounded like gusting wind, so the water is made only
// of short bubbles and slaps.
// It plays while the board sits still or idles, and fades out by about
// 12 km/h (STILL_FADE_KMH). Stopping from speed lets the wash catch up for a
// few seconds: more laps, with more and lower bubbles (`washAmount`).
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

  // Water is bubbles: every chirp goes through one soft lowpass so none of
  // them click or glint.
  const waterBus = ctx.createBiquadFilter();
  waterBus.type = 'lowpass';
  waterBus.frequency.value = 3200;
  waterBus.Q.value = 0.5;
  waterBus.connect(master);

  // A very light breeze: brown noise kept low and dull, drifting only a
  // little in level over many seconds. Not part of the lapping.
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

  const slapNoise = noiseBuffer(ctx, 1.2, false);

  let mix = { bed: 0, wash: 0 };
  let setBed = 0;
  let nextLap = ctx.currentTime + rand(0.2, 0.8);
  let nextDrip = ctx.currentTime + rand(0.6, 1.6);
  let nextBreeze = ctx.currentTime;

  function out1(node, pan) {
    const p = panner(ctx, pan);
    (p ? node.connect(p) : node).connect(waterBus);
  }

  // One bubble: a sine whose pitch rises as it closes. Bigger bubbles are
  // lower and last longer.
  function bubble(t, f0, level, pan, rise = rand(1.3, 2.1)) {
    const len = Math.min(0.09, Math.max(0.012, 16 / f0));
    const decay = len * rand(1.6, 2.6);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f0 * rise, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(g);
    out1(g, pan);
    osc.start(t);
    osc.stop(t + decay + 0.02);
  }

  // The short wet slap of a ripple against the hull: a few tens of
  // milliseconds of noise through a narrow band, nothing long enough to hiss.
  function slap(t, level, pan) {
    const src = ctx.createBufferSource();
    src.buffer = slapNoise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = rand(420, 900);
    f.Q.value = rand(2, 4);
    const g = ctx.createGain();
    const dur = rand(0.035, 0.08);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0003, t + dur);
    src.connect(f).connect(g);
    out1(g, pan);
    src.start(t, rand(0, 1));
    src.stop(t + dur + 0.02);
  }

  // One lap of a ripple against the board: a small slap and a cluster of
  // low bubbles, bunched at the front. The wash after stopping makes the
  // laps come more often, with more and lower bubbles.
  function lap(t) {
    const w = mix.wash;
    const pan = rand(-0.5, 0.5);
    const count = Math.round(rand(3, 8) + w * rand(3, 8));
    const spread = rand(0.12, 0.35) + w * 0.15;
    if (Math.random() < 0.55 + 0.35 * w) slap(t, rand(0.025, 0.06) * (1 + 0.8 * w), pan);
    for (let i = 0; i < count; i++) {
      const at = t + spread * Math.pow(Math.random(), 1.8);
      const f0 = rand(170, 620) * (1 - 0.25 * w * Math.random());
      bubble(at, f0, rand(0.025, 0.065) * (1 + 0.5 * w), pan + rand(-0.15, 0.15));
    }
    return t + rand(1.1, 3.4) * (1 - 0.45 * w);
  }

  function drip(t, big) {
    const f0 = big ? rand(260, 520) : rand(650, 1900);
    bubble(t, f0, big ? rand(0.07, 0.12) : rand(0.03, 0.08), rand(-0.7, 0.7), rand(1.5, 2.6));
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
    /** Schedule laps, drips and the breeze drift up to `until` (context seconds). */
    schedule(until) {
      const now = ctx.currentTime;
      // After a pause or a silent stretch, don't fire a backlog all at once.
      if (nextLap < now) nextLap = now + rand(0.1, 0.6);
      if (nextDrip < now) nextDrip = now + rand(0.2, 1);
      if (nextBreeze < now) nextBreeze = now;
      if (mix.bed < 0.01) return;
      while (nextLap < until) nextLap = lap(nextLap);
      while (nextBreeze < until) nextBreeze = drift(nextBreeze);
      while (nextDrip < until) {
        drip(nextDrip, Math.random() < 0.18);
        // Drops come in small clusters now and then.
        nextDrip += Math.random() < 0.25 ? rand(0.07, 0.25) : rand(0.9, 3.5) * (1 - 0.4 * mix.wash);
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
