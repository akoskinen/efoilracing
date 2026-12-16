// waterSound.js
//
// Calm water round the board, made in Web Audio, nothing to download:
//   - lapping: soft swells of brown noise through a lowpass that opens and
//     closes with each swell, plus a faint bubbly trickle above it;
//   - drips and plips: short sine chirps that rise in pitch, as a small air
//     bubble does when a drop lands;
//   - the odd slosh: a short burst of filtered noise.
// It plays while the board sits still or idles, and fades out by about
// 12 km/h (STILL_FADE_KMH). Stopping from speed lets the wash catch up for a
// few seconds: bigger swells and more sloshes (`washAmount`).
//
// `createWaterSound(ctx, out)` only builds the graph and schedules events, so
// it runs the same in an OfflineAudioContext (used to check the levels).
// `stepWaterSound` is the live side: one AudioContext, opened on the first
// tap or key (Safari will not start audio without one), muted with M.

export const STILL_FADE_KMH = 12;
// How fast the remembered top speed falls back after stopping (km/h a second).
// Stopping from 30 km/h gives about 8 s of wash.
const PEAK_DECAY_KMH_S = 3.5;
const MASTER_LEVEL = 0.55;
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

  // Lapping bed: brown noise, lowpass that breathes with each swell.
  const brown = ctx.createBufferSource();
  brown.buffer = noiseBuffer(ctx, 6.3, true);
  brown.loop = true;
  const lapFilter = ctx.createBiquadFilter();
  lapFilter.type = 'lowpass';
  lapFilter.frequency.value = 300;
  lapFilter.Q.value = 0.9;
  const lapGain = ctx.createGain();
  lapGain.gain.value = 0.15;
  brown.connect(lapFilter).connect(lapGain).connect(master);

  // Trickle: quiet band of white noise with a quick random flutter.
  const white = ctx.createBufferSource();
  white.buffer = noiseBuffer(ctx, 4.7, false);
  white.loop = true;
  const trickleFilter = ctx.createBiquadFilter();
  trickleFilter.type = 'bandpass';
  trickleFilter.frequency.value = 2100;
  trickleFilter.Q.value = 1.2;
  const trickleGain = ctx.createGain();
  trickleGain.gain.value = 0;
  white.connect(trickleFilter).connect(trickleGain).connect(master);

  const shortNoise = noiseBuffer(ctx, 1.5, false);

  brown.start();
  white.start();

  let mix = { bed: 0, wash: 0 };
  let setBed = 0;
  let nextLap = ctx.currentTime;
  let nextFlutter = ctx.currentTime;
  let nextDrip = ctx.currentTime + rand(0.6, 1.6);
  let nextSlosh = ctx.currentTime + rand(3, 7);

  function lap(t) {
    const w = mix.wash;
    const rise = rand(0.35, 0.8) * (1 - 0.3 * w);
    const fall = rand(0.9, 1.9);
    const peak = rand(0.45, 1) * (0.75 + 0.9 * w);
    lapGain.gain.setTargetAtTime(peak, t, rise / 3);
    lapGain.gain.setTargetAtTime(0.12 + 0.1 * w, t + rise, fall / 3);
    lapFilter.frequency.setTargetAtTime(rand(550, 950) + 500 * w, t, rise / 3);
    lapFilter.frequency.setTargetAtTime(rand(220, 320), t + rise, fall / 3);
    return t + rise + fall * rand(0.45, 0.95) * (1 - 0.35 * w);
  }

  function flutter(t) {
    trickleGain.gain.setTargetAtTime(rand(0, 0.11) * (0.5 + 0.5 * mix.wash), t, 0.03);
    return t + rand(0.05, 0.16);
  }

  function drip(t, big) {
    const f0 = big ? rand(260, 520) : rand(650, 1900);
    const len = big ? rand(0.06, 0.12) : rand(0.025, 0.07);
    const decay = big ? rand(0.12, 0.22) : rand(0.05, 0.13);
    const level = big ? rand(0.10, 0.18) : rand(0.04, 0.11);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f0 * rand(1.5, 2.6), t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    const p = panner(ctx, rand(-0.7, 0.7));
    osc.connect(g);
    (p ? g.connect(p) : g).connect(master);
    osc.start(t);
    osc.stop(t + decay + 0.03);
  }

  function slosh(t) {
    const src = ctx.createBufferSource();
    src.buffer = shortNoise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 2.5;
    const top = rand(700, 1300);
    f.frequency.setValueAtTime(top * 0.5, t);
    f.frequency.linearRampToValueAtTime(top, t + 0.06);
    f.frequency.exponentialRampToValueAtTime(240, t + 0.45);
    const g = ctx.createGain();
    const level = rand(0.18, 0.34) * (0.8 + 0.6 * mix.wash);
    const attack = rand(0.02, 0.07);
    const dur = rand(0.3, 0.6);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0005, t + attack + dur);
    const p = panner(ctx, rand(-0.5, 0.5));
    src.connect(f).connect(g);
    (p ? g.connect(p) : g).connect(master);
    src.start(t, rand(0, 0.8));
    src.stop(t + attack + dur + 0.05);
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
    /** Schedule swells, drips and sloshes up to `until` (context seconds). */
    schedule(until) {
      const now = ctx.currentTime;
      // After a pause or a silent stretch, don't fire a backlog all at once.
      if (nextLap < now) nextLap = now;
      if (nextFlutter < now) nextFlutter = now;
      if (nextDrip < now) nextDrip = now + rand(0.2, 1);
      if (nextSlosh < now) nextSlosh = now + rand(1, 4);
      if (mix.bed < 0.01) return;
      while (nextLap < until) nextLap = lap(nextLap);
      while (nextFlutter < until) nextFlutter = flutter(nextFlutter);
      while (nextDrip < until) {
        const big = Math.random() < 0.18;
        drip(nextDrip, big);
        // Drops come in small clusters now and then.
        nextDrip += Math.random() < 0.25 ? rand(0.07, 0.25) : rand(0.7, 3.2) * (1 - 0.4 * mix.wash);
      }
      while (nextSlosh < until) {
        slosh(nextSlosh);
        nextSlosh += rand(5, 13) * (1 - 0.7 * mix.wash);
      }
    },
    stop() {
      try { brown.stop(); white.stop(); } catch (_) { /* already stopped */ }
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
