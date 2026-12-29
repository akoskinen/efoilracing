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
const CHOICE_KEY = 'efoil_music';

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// A start at this speed or faster gets the epic soundtrack (Antti, 28 December 2026).
export const EPIC_START_KMH = 50;

export function lapSoundtrack(startKmh) {
  // As the speed meter rounds it: when it says 50.0, it counts.
  return startKmh >= EPIC_START_KMH - 0.05 ? 'game_music_epic.mp3' : 'game_music.mp3';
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

/**
 * The open sea, 0..1: `beach`, small breakers near the shore, and `swell`, the
 * sea itself. `shoreM` is how far the eye is from the shore, `share` how much of
 * the swell gets in there and `seaM` how high it is. `heightM` is the eye's.
 * Swell makes its noise where it breaks, so out from the shore the water is calm
 * and quiet however high it is. At a surf spot (`breaks`) the waves themselves are
 * heard instead (surfHeard), and `lee` is how much one of them shuts out the land.
 */
export function oceanMix({ shoreM = null, share = 0, seaM = 0, heightM = 0, lee = 0, breaks = false }) {
  const near = clamp01(1 - (heightM - 60) / 340);
  const big = clamp01(seaM / 2);
  const open = 1 - 0.75 * lee;
  const offM = Math.max(0, Math.abs(shoreM ?? 1e4) - 20);
  const atShore = 0.12 + 0.88 * Math.exp(-offM / (breaks ? 70 : 160));
  return {
    beach: shoreM === null ? 0 : near * open * Math.exp(-Math.max(0, Math.abs(shoreM) - 15) / 110) * (0.3 + 0.7 * clamp01(share)) * (0.55 + 0.45 * big),
    swell: near * open * atShore * clamp01(share) * clamp01(0.15 + 0.22 * seaM)
  };
}

/**
 * A lip `h` metres high hitting the water `distM` away. Close by it is loud and
 * sharp, as recorded. Far off it plays slower, down to 0.8, which makes it
 * heavier, and it stays loud enough to be felt (Antti, 23 December 2026).
 * Behind the wave (`shut`, 0..1) only the thud comes through. `part` is 1 for the
 * first crash of a wave and less for the sections that land after it.
 *
 * It grows with the wave (Antti, 23 December 2026): a short, gentle slap at 1 m,
 * a little louder at 2 m, louder at 5 m, and from FULL_M the whole explosion with
 * its deep boom and long rumble. Waves asked for at 10 m come in at 8 to 10.
 */
const FULL_M = 8;
// Decibels under the full crash, by wave height in metres.
const CRASH_DB = [[1, -11], [2, -5], [5, -2.5], [FULL_M, 0]];
function crashDb(h) {
  const i = CRASH_DB.findIndex(([m]) => h < m);
  if (i < 1) return i ? 0 : CRASH_DB[0][1];
  const [[m0, a], [m1, b]] = [CRASH_DB[i - 1], CRASH_DB[i]];
  return a + (b - a) * Math.log(h / m0) / Math.log(m1 / m0);
}
const BOOM_LEAD_S = 0.25;
export function lipBoom(h, distM, shut = 0, part = 1) {
  const size = clamp01((h - 3) / 27);
  const small = clamp01(1 - Math.log(Math.max(1, h)) / Math.log(FULL_M));
  // The sound itself changes later than the loudness, so 5 m still booms.
  const thin = small * small;
  // 0 within a few wave heights, 1 from 400 m further out.
  const far = clamp01((distM - 25 - 2 * h) / 400);
  // No two sections sound quite the same. They carry less far than the first
  // crash, and hardly through a wave, or the sea behind the break is never calm.
  const more = part < 1;
  const rate = Math.max(0.8, (1 - 0.2 * far) * (more ? 0.92 + 0.16 * (part * 13.7 % 1) : 1)) * (1 + 0.15 * thin);
  return {
    level: clamp01(h / 30) ** 0.3 * Math.min(1, (60 + 8 * h) / Math.max(1, distM)) ** (more ? 1.2 : 0.6) * (1 - (more ? 0.88 : 0.65) * shut) * part * 10 ** (crashDb(h) / 20),
    rate,
    bassDb: 2 + 4 * size + 2 * far - 14 * thin,
    sharpDb: 5 * (1 - far) * (1 - shut) * (1 - 0.6 * thin),
    // How much the hit itself stands out over the rumble after it.
    punch: 1 + 0.7 * (1 - far) * (1 - shut) * (1 - 0.6 * thin),
    // How long it rumbles on after the hit, seconds. A section is one hit: the
    // long rumble belongs to the whole wave.
    rumbleS: more ? 0.7 + 0.6 * part : small > 0 ? 0.8 / small ** 1.5 : Infinity,
    // Air swallows the high notes on the way.
    cutHz: Math.max(900, 20000 * Math.exp(-distM / 600)) * 0.05 ** (0.8 * shut),
    // The recording starts this long before the hit.
    leadS: BOOM_LEAD_S / rate
  };
}

/** lift is the displayed fraction of full foil height, including takeoff and touchdown. */
export function rideMix({ kmh, lift, heightM, rail = 0, splash = 0, spray = 0, surf = 0, surfBig = 0, surfDull = 0, ocean = null, booms = null, distanceM = 0 }, recentPeakKmh = kmh) {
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
    surfBig: clamp01(surfBig),
    surfDull: clamp01(surfDull),
    ocean: ocean && { ...oceanMix({ ...ocean, heightM }), breaks: !!ocean.breaks },
    booms,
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
// The same from the ocean recording, deeper the bigger the wave.
const OCEAN_ROAR = { full: 0.27, rates: [[0.86, 0.6], [0.66, 0.45]], thinHz: [40, 28], brightDb: [0, -2], hit: 1, rise: 0.4, from: 0.03, seconds: 54 };
function createSplash(ctx, out, buffer, { full, rates, thinHz, brightDb, hit, rise, from, seconds = 31 }) {
  let playing = null;
  let last = 0;
  let lastPace = 0;
  let lastDull = 0;
  const mid = ([slow, fast], pace) => slow + (fast - slow) * pace;
  // `dull` takes the highs away, for white water heard through a wave.
  const highs = (pace, dull) => mid(brightDb, pace) - 20 * dull;
  return function step(level, at, pace = 1, dull = 0) {
    if (playing && (Math.abs(pace - lastPace) > 0.02 || Math.abs(dull - lastDull) > 0.02)) {
      lastDull = dull;
      lastPace = pace;
      playing.sources.forEach((source, i) => source.playbackRate.setTargetAtTime(mid(rates[i], pace), at, 0.12));
      playing.thin.setTargetAtTime(mid(thinHz, pace), at, 0.12);
      playing.bright.setTargetAtTime(highs(pace, dull), at, 0.12);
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
      bright.gain.value = highs(pace, dull);
      lastDull = dull;
      thin.connect(bright).connect(gain).connect(out);
      const sources = rates.map(rate => {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.loopStart = LOOP_START;
        source.loopEnd = LOOP_START + seconds;
        source.playbackRate.value = mid(rate, pace);
        source.connect(thin);
        source.start(at, LOOP_START + Math.random() * (seconds - 1));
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

// The sea: a loop for the beach, one for the swell, the roar of white water, and
// the boom of a lip. A couple of megabytes, so they load where there is a sea.
// `fallback` plays the roar when the recordings are missing.
const BEACH_LEVEL = 0.17;
const SWELL_LEVEL = 0.34;
const BOOM_LEVEL = 0.74;
// The loudest the sea can get, crash and roar together. It bends into this
// instead of clipping.
const SEA_TOP = 0.92;
function createOcean(ctx, out, fallback) {
  const layers = { beach: null, swell: null };
  let roar = null;
  let boom = null;
  let limit = null;
  let top = null;
  let asked = false;
  let askedBoom = false;
  let ringing = [];

  // Straight up to 0.6, then bending over. The curve takes -2..2 and holds beyond.
  function ceiling() {
    if (!top) {
      const bend = ctx.createWaveShaper();
      bend.curve = Float32Array.from({ length: 1025 }, (_, i) => {
        const v = Math.abs(i / 512 - 1) * 2;
        const y = v < 0.6 ? v : 0.6 + (SEA_TOP - 0.6) * Math.tanh((v - 0.6) / (SEA_TOP - 0.6));
        return Math.sign(i - 512) * y;
      });
      top = ctx.createGain();
      top.gain.value = 0.5;
      top.connect(bend).connect(out);
    }
    return top;
  }

  function startLoop(key, source) {
    if (!source) return;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(ceiling());
    source.start(ctx.currentTime, LOOP_START + Math.random() * 50);
    layers[key] = { source, gain, last: 0 };
  }

  function play({ h, distM, shut, part = 1 }, at) {
    const b = lipBoom(h, distM, shut, part);
    if (b.level < 0.025) return;
    if (!limit) {
      // Holds the first hit down a little so the rumble after it is as big.
      limit = ctx.createDynamicsCompressor();
      limit.threshold.value = -10;
      limit.ratio.value = 3;
      limit.attack.value = 0.012;
      limit.release.value = 0.35;
      limit.connect(ceiling());
    }
    const source = ctx.createBufferSource();
    source.buffer = boom;
    source.playbackRate.value = b.rate;
    const bass = ctx.createBiquadFilter();
    bass.type = 'lowshelf';
    bass.frequency.value = 110;
    bass.gain.value = b.bassDb;
    const sharp = ctx.createBiquadFilter();
    sharp.type = 'highshelf';
    sharp.frequency.value = 2500;
    sharp.gain.value = b.sharpDb;
    const air = ctx.createBiquadFilter();
    air.type = 'lowpass';
    air.frequency.value = b.cutHz;
    const gain = ctx.createGain();
    // The bass is on top, so make room for it.
    const level = b.level * BOOM_LEVEL * 10 ** (-Math.max(0, b.bassDb) / 40);
    gain.gain.setValueAtTime(level * b.punch, at);
    gain.gain.setTargetAtTime(level, at + b.leadS + 0.18, 0.3);
    const ends = b.rumbleS < Infinity;
    if (ends) gain.gain.setTargetAtTime(0, at + b.leadS + b.rumbleS, 0.45);
    source.connect(bass).connect(sharp).connect(air).connect(gain).connect(limit);
    const one = { source, gain };
    source.onended = () => {
      gain.disconnect();
      ringing = ringing.filter(r => r !== one);
    };
    source.start(at);
    if (ends) source.stop(at + b.leadS + b.rumbleS + 2.3);
    ringing.push(one);
  }

  return {
    step({ ocean = null, surf = 0, surfBig = 0, surfDull = 0, booms = null, hush = false }, at) {
      if (!asked && ocean && (ocean.beach > 0.01 || ocean.swell > 0.01)) {
        asked = true;
        loadLoop(ctx, 'ocean/ocean-beach.m4a', 55).then(s => startLoop('beach', s));
        loadLoop(ctx, 'ocean/ocean-swell.m4a', 54).then(s => {
          startLoop('swell', s);
          if (!s) return;
          fallback?.(0, ctx.currentTime, 0);
          roar = createSplash(ctx, ceiling(), s.buffer, OCEAN_ROAR);
        });
      }
      if (!askedBoom && ocean?.breaks) {
        askedBoom = true;
        loadRecording(ctx, 'ocean/lip-boom.m4a', 5).then(b => { boom = b; });
      }
      for (const [key, full] of [['beach', BEACH_LEVEL], ['swell', SWELL_LEVEL]]) {
        const layer = layers[key];
        const want = ocean ? ocean[key] : 0;
        if (!layer || (Math.abs(want - layer.last) < 0.004 && (want === 0) === (layer.last === 0))) continue;
        layer.gain.gain.setTargetAtTime(want * full, at, 0.5);
        layer.last = want;
      }
      if (roar) roar(surf * (1 + 0.9 * surfBig), at, surfBig, surfDull);
      else fallback?.(surf, at, 0, surfDull);
      if (boom && booms) for (const b of booms) play(b, at);
      // On the globe or in a pause nothing goes on rumbling.
      if (hush && ringing.length) {
        for (const r of ringing) {
          r.gain.gain.cancelScheduledValues(at);
          r.gain.gain.setTargetAtTime(0, at, 0.08);
          r.source.stop(at + 0.5);
        }
        ringing = [];
      }
    },
    stop() {
      this.step({ hush: true }, ctx.currentTime);
      for (const layer of Object.values(layers)) layer?.source.stop();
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
  const sea = createOcean(ctx, out, hull && createSplash(ctx, out, hull.buffer, SURF_ROAR));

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
    setMix({ bed, wash, rail = 0, spray = 0, surf = 0, surfBig = 0, surfDull = 0, ocean = null, booms = null, hush = false, splashPace = 1, calls = null }, at = ctx.currentTime, tau = 0.18) {
      stepCalls?.(calls, at);
      stepRail?.(rail < 0.01 ? 0 : rail, at, splashPace);
      stepSpray?.(spray, at, splashPace);
      sea.step({ ocean, surf, surfBig, surfDull, booms, hush }, at);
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
      sea.stop();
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

/**
 * What M steps through (Antti, 26 December 2026). The water, wind and motor
 * play in all of them. Silencing everything is left to the sound dialog's skip.
 */
export const SOUND_CHOICES = [
  { id: 'all', name: 'Music & commentary', music: true, voice: true },
  { id: 'voice', name: 'Music off', music: false, voice: true },
  { id: 'music', name: 'Commentary off', music: true, voice: false },
  { id: 'none', name: 'Music & commentary off', music: false, voice: false }
];
let choice = SOUND_CHOICES[0];
try { choice = SOUND_CHOICES.find(c => c.id === localStorage.getItem(CHOICE_KEY)) || choice; } catch (_) { /* private mode */ }
export const soundChoice = () => choice;

/** One step on. From all sound off, the first press brings it back as it was. */
export function nextSoundChoice() {
  if (!muted) {
    choice = SOUND_CHOICES[(SOUND_CHOICES.indexOf(choice) + 1) % SOUND_CHOICES.length];
    try { localStorage.setItem(CHOICE_KEY, choice.id); } catch (_) { /* private mode */ }
  }
  setSoundMuted(false);
}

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

// Everything the ride sounds like goes through here. Under water the highs are
// gone: only a dull rumble and the hum of the motor are left.
const UNDER_HZ = [20000, 420];
let bus = null;
function rideOut() {
  if (!bus) {
    bus = ac.createBiquadFilter();
    bus.type = 'lowpass';
    bus.frequency.value = UNDER_HZ[0];
    bus.Q.value = 0.4;
    bus.connect(ac.destination);
  }
  return bus;
}

/** Where the filter stands with the eye this much under water, 0..1. */
export const underHz = under => UNDER_HZ[0] * (UNDER_HZ[1] / UNDER_HZ[0]) ** Math.max(0, Math.min(1, under));

export function prepareAmbience(report) {
  if (!preparing) {
    preparing = createWaterSound(ac, rideOut(), report).then(sound => {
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
const levels = new WeakMap();
const silenced = new WeakSet();
export function setStreamLevel(audio, level) {
  let gain = outputs.get(audio);
  levels.set(audio, level);
  if (silenced.has(audio)) level = 0;
  if (!gain && ac?.createMediaElementSource) {
    gain = ac.createGain();
    gain.gain.value = level;
    ac.createMediaElementSource(audio).connect(gain).connect(ac.destination);
    // The sim may have run muted before the context existed.
    audio.volume = 1;
    audio.muted = false;
    outputs.set(audio, gain);
  }
  if (gain) {
    if (gain.gain.value !== Math.fround(level)) gain.gain.value = level;
  } else {
    audio.volume = Math.min(1, level);
  }
}

/**
 * Silence a player while it runs on. Safari still sends a muted player through the
 * mixer at full level, so there it has to be the mixer's own level (Antti, 29 December 2026).
 */
export function setStreamMuted(audio, on) {
  if (on) silenced.add(audio);
  else silenced.delete(audio);
  if (outputs.has(audio)) setStreamLevel(audio, levels.get(audio) ?? 1);
  else audio.muted = !!on;
}

const silent = { bed: 0, wash: 0, rail: 0, spray: 0, wind: 0, music: 0, calls: null, hush: true };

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
  if (bus) bus.frequency.setTargetAtTime(underHz(ride?.under || 0), ac.currentTime, 0.05);
  water?.setMix(on ? mix : silent);
  if (on && ride.motor && !hum) hum = createMotorSound(ac, rideOut());
  hum?.play(on && ride.motor ? motorVoice(motor, { wind: mix.wind, distanceM: ride.distanceM }) : { hz: motorVoice(motor).hz, level: 0 });
  quietFor = on ? 0 : quietFor + dt;
  if (quietFor > 2 && !preparing) {
    if (ac.state === 'running') ac.suspend().catch(() => {});
  } else if (on && ac.state === 'suspended' && !document.hidden) {
    ac.resume().catch(() => {});
  }
  return mix;
}
