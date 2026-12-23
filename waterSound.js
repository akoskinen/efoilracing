// Ride audio follows the visible board and camera, including in replay.
// See assets/audio/README.md for recording credits and loop points.
import { BOARD_LIFT_KMH } from './riders.js';
import { createMotor, createMotorSound, motorVoice } from './motorSound.js';
// How fast the remembered top speed falls back after stopping (km/h a second).
// Stopping from 30 km/h gives about 8 s of wash.
const PEAK_DECAY_KMH_S = 3.5;
const MASTER_LEVEL = 0.24;
const HULL_LEVEL = 0.46;
const WASH_BOOST = 1.35;
const RAIL_LEVEL = 0.24;
const SPRAY_LEVEL = 0.26;
const SURF_LEVEL = 0.5;
// The wind recording is quiet, so it plays above its own level.
export const WIND_LEVEL = 1.9;
const MUTE_KEY = 'efoil_sound';

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function lapSoundtrack(startKmh) {
  // Converting an exact 53 km/h rider limit to internal speed and back
  // can land one floating-point step above 53.
  return startKmh > 53 + 1e-9 ? 'game_music_epic.mp3' : 'game_music.mp3';
}

export function musicLevel(heightM) {
  return clamp01(1 - heightM / 100);
}

/** The wake catches up only when the board slows and settles. */
export function washAmount(kmh, recentPeakKmh) {
  return clamp01((recentPeakKmh - Math.max(0, kmh) - 4) / 18) * clamp01(1 - kmh / BOARD_LIFT_KMH);
}

/** The rail tearing the water in a rail turn. `rail` is railSprayGain's 0..1.75. */
export function railSplash(rail, kmh, distanceM = 0) {
  if (!(rail > 0)) return 0;
  return rail / 1.75 * clamp01((kmh - 4) / 30) * splashReach(distanceM);
}

function splashReach(distanceM) {
  return Math.min(1, 12 / Math.max(1, distanceM)) ** 0.7 * clamp01(1 - (distanceM - 20) / 80);
}

/** Speed in the splashing: 0 up to 20 km/h, where the water sounds as recorded, 1 from 45. */
export function splashPace(kmh) {
  return clamp01((kmh - 20) / 25);
}

/** Wind in the ears, 0..1: light just off the water, blowing from 30 km/h, still growing after. */
export function windInEars(kmh) {
  const t = clamp01((kmh - 15) / 18);
  return 0.18 + 0.47 * t * t * (3 - 2 * t) + 0.35 * clamp01((kmh - 30) / 32);
}

/** lift is the displayed fraction of full foil height, including takeoff and touchdown. */
export function rideMix({ kmh, lift, heightM, rail = 0, splash = 0, spray = 0, surf = 0, distanceM = 0 }, recentPeakKmh = kmh) {
  const foil = clamp01(lift);
  const push = clamp01(kmh / BOARD_LIFT_KMH);
  const wake = washAmount(kmh, recentPeakKmh);
  return {
    bed: (0.32 + 0.68 * push + 0.16 * wake) * (1 - foil),
    wash: 0.55 * push + 0.7 * wake,
    wind: foil * windInEars(kmh),
    // The rail in a rail turn, or the board slapping the water after a dip,
    // which is as loud slow as fast.
    rail: Math.max(railSplash(rail, kmh, distanceM), clamp01(splash) * splashReach(distanceM)),
    splashPace: splashPace(kmh),
    // The camera among the drops off the mast (sprayAround in chaseSpray.js).
    spray: clamp01(spray),
    // Waves breaking at a surf spot (surf.js).
    surf: clamp01(surf),
    music: musicLevel(heightM),
    calls: heightM >= 80 ? 'hawk' : heightM > 60 ? 'birds' : null
  };
}

// Each water loop includes 200 ms of the opposite end at both edges. Loop inside
// that overlap, away from encoder padding. Even if a decoder keeps its
// priming frames, both ends shift by the same amount and still line up.
const LOOP_START = 0.2;

async function loadRecording(ctx, file, seconds) {
  try {
    const response = await fetch(new URL(`./assets/audio/${file}`, import.meta.url));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
    if (buffer.duration < seconds) throw new Error('Incomplete recording');
    return buffer;
  } catch (err) {
    // A missing recording should not silence the other layer.
    console.warn(`Water sound unavailable (${file}):`, err);
    return null;
  }
}

async function loadLoop(ctx, file, seconds) {
  const buffer = await loadRecording(ctx, file, LOOP_START + seconds);
  if (!buffer) return null;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.loopStart = LOOP_START;
  source.loopEnd = LOOP_START + seconds;
  return source;
}

// calls.mp3 has three 3 s songbird phrases followed by three 2 s hawk calls.
// A short dwell skips fast fly-throughs. Keep separate cooldowns so bobbing
// across a boundary doesn't trigger a fresh call on every crossing.
function createBirdCalls(ctx, out, buffer) {
  let band = null;
  let entered = 0;
  let playing = null;
  const next = { birds: 0, hawk: 0 };
  const last = { birds: -1, hawk: -1 };
  return function step(calls, at) {
    if (calls !== band) {
      if (playing) {
        playing.level.setTargetAtTime(0, at, 0.035);
        playing.source.stop(at + 0.18);
        playing = null;
      }
      band = calls;
      entered = at;
    }
    if (!band || at - entered < 0.45 || at < next[band]) return;
    const hawk = band === 'hawk';
    const index = (last[band] + 1 + Math.floor(Math.random() * (last[band] < 0 ? 3 : 2))) % 3;
    last[band] = index;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = hawk ? 0.055 : 0.075;
    source.connect(gain).connect(out);
    source.onended = () => {
      gain.disconnect();
      if (playing?.source === source) playing = null;
    };
    playing = { source, level: gain.gain };
    source.start(at, hawk ? 9 + index * 2 : index * 3, hawk ? 2 : 3);
    next[band] = at + (hawk ? 18 + Math.random() * 18 : 8 + Math.random() * 10);
  };
}

// The hull recording again, played faster and brighter from two random places
// at once, so slow lapping turns into quick, dense splashing. The sources run
// only while there is a splash to hear. The rail's first touch lands a little
// harder. Spray round the camera is the same water, faster still and thinner.
// Each pair is slow and fast: up to 20 km/h it plays as recorded or close to
// it, and it quickens and brightens with speed (splashPace).
const RAIL_SPLASH = { full: RAIL_LEVEL, rates: [[1, 1.25], [1.08, 1.6]], thinHz: [120, 320], brightDb: [0, 4], hit: 1.7, rise: 0.025, from: 0 };
const SPRAY_SPLASH = { full: SPRAY_LEVEL, rates: [[1.1, 1.55], [1.3, 2.05]], thinHz: [260, 480], brightDb: [1, 4], hit: 1, rise: 0.1, from: 0.04 };
// A breaking wave: the same water, slowed down until it rolls.
const SURF_ROAR = { full: SURF_LEVEL, rates: [[0.42, 0.42], [0.57, 0.57]], thinHz: [45, 45], brightDb: [2, 2], hit: 1, rise: 0.4, from: 0.03 };
function createSplash(ctx, out, buffer, { full, rates, thinHz, brightDb, hit, rise, from }) {
  let playing = null;
  let last = 0;
  let lastPace = 0;
  const mid = ([slow, fast], pace) => slow + (fast - slow) * pace;
  return function step(level, at, pace = 1) {
    if (playing && Math.abs(pace - lastPace) > 0.02) {
      lastPace = pace;
      playing.sources.forEach((source, i) => source.playbackRate.setTargetAtTime(mid(rates[i], pace), at, 0.12));
      playing.thin.setTargetAtTime(mid(thinHz, pace), at, 0.12);
      playing.bright.setTargetAtTime(mid(brightDb, pace), at, 0.12);
    }
    if (level > from && !playing) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, at);
      const thin = ctx.createBiquadFilter();
      thin.type = 'highpass';
      thin.frequency.value = mid(thinHz, pace);
      const bright = ctx.createBiquadFilter();
      bright.type = 'highshelf';
      bright.frequency.value = 2200;
      bright.gain.value = mid(brightDb, pace);
      thin.connect(bright).connect(gain).connect(out);
      const sources = rates.map(rate => {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.loopStart = LOOP_START;
        source.loopEnd = LOOP_START + 31;
        source.playbackRate.value = mid(rate, pace);
        source.connect(thin);
        source.start(at, LOOP_START + Math.random() * 30);
        return source;
      });
      sources[0].onended = () => gain.disconnect();
      playing = { gain: gain.gain, sources, thin: thin.frequency, bright: bright.gain };
      lastPace = pace;
      playing.gain.setTargetAtTime(level * full * hit, at, rise);
      playing.gain.setTargetAtTime(level * full, at + 0.16, 0.14);
      last = level;
    } else if (playing && level <= from / 4) {
      playing.gain.cancelScheduledValues(at);
      playing.gain.setTargetAtTime(0, at, 0.16);
      for (const source of playing.sources) source.stop(at + 1.1);
      playing = null;
      last = 0;
    } else if (playing && Math.abs(level - last) > 0.02) {
      playing.gain.setTargetAtTime(level * full, at, 0.08);
      last = level;
    }
  };
}

export async function createWaterSound(ctx, out, report = () => {}) {
  const ready = (key, source) => {
    report(key, !!source);
    return source;
  };
  const [lake, hull, calls] = await Promise.all([
    loadLoop(ctx, 'lake-drift.mp3', 47).then(s => ready('lake', s)),
    loadLoop(ctx, 'hull-laps.mp3', 31).then(s => ready('hull', s)),
    loadRecording(ctx, 'calls.mp3', 15).then(s => ready('calls', s))
  ]);
  if (!lake && !hull && !calls) return null;
  const stepCalls = calls && createBirdCalls(ctx, out, calls);
  const stepRail = hull && createSplash(ctx, out, hull.buffer, RAIL_SPLASH);
  const stepSpray = hull && createSplash(ctx, out, hull.buffer, SPRAY_SPLASH);
  const stepSurf = hull && createSplash(ctx, out, hull.buffer, SURF_ROAR);

  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(out);
  const close = ctx.createGain();
  close.gain.value = HULL_LEVEL;
  close.connect(master);
  lake?.connect(master);
  hull?.connect(close);
  const start = ctx.currentTime;
  lake?.start(start, LOOP_START);
  hull?.start(start, LOOP_START);

  let lastBed = 0;
  let lastWash = 0;
  return {
    setMix({ bed, wash, rail = 0, spray = 0, surf = 0, splashPace = 1, calls = null }, at = ctx.currentTime, tau = 0.18) {
      stepCalls?.(calls, at);
      stepRail?.(rail < 0.01 ? 0 : rail, at, splashPace);
      stepSpray?.(spray, at, splashPace);
      stepSurf?.(surf, at, 0);
      // Only touch the timeline on a real change, including the final fade to zero.
      if (Math.abs(bed - lastBed) > 0.004 || (bed === 0) !== (lastBed === 0)) {
        master.gain.setTargetAtTime(bed * MASTER_LEVEL, at, tau);
        lastBed = bed;
      }
      if (Math.abs(wash - lastWash) > 0.004 || (wash === 0) !== (lastWash === 0)) {
        close.gain.setTargetAtTime(HULL_LEVEL + WASH_BOOST * wash, at, tau);
        lastWash = wash;
      }
    },
    stop() {
      stepCalls?.(null, ctx.currentTime);
      stepRail?.(0, ctx.currentTime);
      stepSpray?.(0, ctx.currentTime);
      stepSurf?.(0, ctx.currentTime);
      lake?.stop();
      hull?.stop();
      master.disconnect();
    }
  };
}

// --- Live -------------------------------------------------------------------

let ac = null;
let hasRun = false;
let water = null;
let preparing = null;
let recentPeak = 0;
let quietFor = 0;
const motor = createMotor();
let hum = null;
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

export function audioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!ac && Ctx) {
    ac = new Ctx();
    hasRun = ac.state === 'running';
    ac.addEventListener('statechange', () => {
      if (ac.state === 'running') hasRun = true;
    });
  }
  return ac;
}

export function prepareAmbience(report) {
  if (!preparing) {
    preparing = createWaterSound(ac, ac.destination, report).then(sound => {
      water?.stop();
      water = sound;
    }).finally(() => { preparing = null; });
  }
  return preparing;
}

if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!hasRun) return;
    if (document.hidden) ac.suspend().catch(() => {});
    else if (quietFor < 2) ac.resume().catch(() => {});
  });
}

// A zero-gain output lets us test real, unmuted playback without an audible
// burst. Reuse this node for the ride, including on devices with fixed volume.
const outputs = new WeakMap();
export function setStreamLevel(audio, level) {
  let gain = outputs.get(audio);
  if (!gain && ac?.createMediaElementSource) {
    gain = ac.createGain();
    gain.gain.value = level;
    ac.createMediaElementSource(audio).connect(gain).connect(ac.destination);
    // The sim may have run muted before the context existed.
    audio.volume = 1;
    outputs.set(audio, gain);
  }
  if (gain) {
    if (gain.gain.value !== Math.fround(level)) gain.gain.value = level;
  } else {
    audio.volume = Math.min(1, level);
  }
}

const silent = { bed: 0, wash: 0, rail: 0, spray: 0, wind: 0, music: 0, calls: null };

/** Pass null on the globe, under a dialog or while paused. */
export function stepRideSound(dt, ride) {
  recentPeak = Math.max(ride?.kmh ?? 0, recentPeak - PEAK_DECAY_KMH_S * dt);
  const mix = ride ? rideMix(ride, recentPeak) : silent;
  // ride.motor: { throttle 0..1, wet 0..1 }.
  if (ride?.motor) motor.step(dt, { ...ride.motor, speed: ride.kmh / Math.max(1, ride.maxKmh) });
  else motor.step(dt, {});
  // Only the startup check should call resume() before permission is granted.
  if (!hasRun) return mix;
  const on = ride && !muted;
  water?.setMix(on ? mix : silent);
  if (on && ride.motor && !hum) hum = createMotorSound(ac, ac.destination);
  hum?.play(on && ride.motor ? motorVoice(motor, { wind: mix.wind, distanceM: ride.distanceM }) : { hz: motorVoice(motor).hz, level: 0 });
  quietFor = on ? 0 : quietFor + dt;
  if (quietFor > 2 && !preparing) {
    if (ac.state === 'running') ac.suspend().catch(() => {});
  } else if (on && ac.state === 'suspended' && !document.hidden) {
    ac.resume().catch(() => {});
  }
  return mix;
}
