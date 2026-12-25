////////////////////////////////////////////////////////////
// motorSound.js — the hum of a direct-drive foil motor.
//
// The trigger only asks for a speed. The motor has so much torque and the
// propeller has to push water, so the revs climb toward it: quickly at first,
// then only as fast as the board itself picks up. Out of the water, in a
// breach, the load is gone and the revs jump. The hum follows the revs and is
// loudest when the motor works hardest. No recording: a smooth tone, close to
// a soft whistle, with a subtle mechanical grain to it, or it is whiny (Antti,
// 26 December 2026). The grain is noise, never regular: stacked overtones, or two
// tones beating against each other, make it a drill (Antti, 23 December 2026).
////////////////////////////////////////////////////////////

const clamp01 = v => Math.max(0, Math.min(1, v));

export const MOTOR_TUNING = {
  torque: 0.52,     // the most the motor gives
  grip: 6,          // how hard it answers a gap between asked and actual revs
  slip: 0.75,       // revs at which the prop just runs along with the water
  drag: 0.05,
  inertia: 0.6,
  lowHz: 130,       // the tone just turning over, and flat out
  highHz: 820,
  whistle: 0.26,    // how much of the octave above comes in with the revs
  body: 0.24,       // and of the octave below
  grain: 0.12,      // how unevenly the tone runs, as a share of its loudness
  whirr: 0.14,      // the low rumble of shaft and bearings under it
  level: 0.026,
  nearM: 4          // full loudness this close; it dies off fast with distance
};

/** One motor. Revs run from 0 to 1, flat out at top speed. */
export function createMotor(tune = MOTOR_TUNING) {
  const m = { revs: 0, effort: 0 };
  /** `throttle` and `speed` 0..1 (of top speed); `wet` 1, less when the prop is out. */
  m.step = (dt, { throttle = 0, speed = 0, wet = 1 }) => {
    let left = Math.max(0, Math.min(0.25, dt));
    const asked = clamp01(throttle);
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 120);
      left -= h;
      const give = asked > 0.01 ? Math.max(0, Math.min(tune.torque, tune.grip * (asked - m.revs))) : 0;
      const load = wet * m.revs * (m.revs - tune.slip * clamp01(speed)) + tune.drag * (0.3 + m.revs);
      m.revs = Math.max(0, Math.min(1.05, m.revs + (give - load) / tune.inertia * h));
      m.effort += (give / tune.torque - m.effort) * (1 - Math.exp(-h / 0.08));
    }
    return m;
  };
  return m;
}

/** What to play: pitch in Hz and loudness 0..1. `wind` 0..1 masks it, `distanceM` is from the board to the camera. */
export function motorVoice({ revs, effort }, { wind = 0, distanceM = 0 } = {}, tune = MOTOR_TUNING) {
  // Barely there at 12 m, gone at 40 m.
  const near = Math.min(1, tune.nearM / Math.max(0.01, distanceM)) ** 1.8 * clamp01((40 - distanceM) / 20);
  return {
    hz: tune.lowHz + (tune.highHz - tune.lowHz) * revs,
    level: clamp01(revs / 0.12) * (0.16 + 0.24 * revs + 0.6 * effort) * (1 - 0.92 * clamp01(wind)) * near
  };
}

const GRAIN_HZ = 32;
const GRAIN_LIFT = 23;      // so little of the noise is that slow
// Under the tone, and nothing left of it above: up there it rustles like paper
// (Antti, 26 December 2026).
const WHIRR_TIMES = 0.42;
const WHIRR_TOP = 0.8;
const noises = new WeakMap();
/** Three seconds of plain noise that loops, one for each AudioContext. */
function noiseOf(ctx) {
  if (!noises.has(ctx)) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noises.set(ctx, buffer);
  }
  return noises.get(ctx);
}

/** The tones, in any AudioContext. `play(voice, effort, at)` moves them. */
export function createMotorSound(ctx, out, tune = MOTOR_TUNING) {
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(out);

  // The tones run through here, and the grain shakes it.
  const voice = ctx.createGain();
  voice.connect(master);

  const add = (times, gain) => {
    const osc = ctx.createOscillator();
    osc.frequency.value = tune.lowHz * times;
    const g = ctx.createGain();
    g.gain.value = gain;
    osc.connect(g).connect(voice);
    osc.start();
    return { osc, times, gain: g.gain };
  };
  // Pure sines: the tone, a little body an octave down, and the whistle
  // an octave up. Exact octaves, so nothing beats.
  const whistle = add(2, 0);
  const tones = [add(1, 0.85), add(0.5, tune.body), whistle];
  // A slow drift of a few cents, so it is not a test tone.
  const drift = ctx.createOscillator();
  drift.frequency.value = 0.7;
  const cents = ctx.createGain();
  cents.gain.value = 7;
  drift.connect(cents);
  for (const t of tones) cents.connect(t.osc.detune);
  drift.start();

  // The grain: noise too slow to hear by itself makes the tone uneven. The whirr:
  // low noise under the tone, following it, that swells a little with
  // every turn of the shaft (a tenth of the tone: 82 a second flat out).
  const noise = ctx.createBufferSource();
  noise.buffer = noiseOf(ctx);
  noise.loop = true;
  const band = (hz, q) => {
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = hz;
    f.Q.value = q;
    return f;
  };
  const below = hz => {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = hz;
    return f;
  };
  const gain = value => { const g = ctx.createGain(); g.gain.value = value; return g; };
  noise.connect(band(GRAIN_HZ, 0.6)).connect(below(GRAIN_HZ * 1.6)).connect(below(GRAIN_HZ * 2)).connect(gain(tune.grain * GRAIN_LIFT)).connect(voice.gain);
  const round = band(tune.lowHz * WHIRR_TIMES, 0.8);
  const top = below(tune.lowHz * WHIRR_TOP);
  const turning = gain(1);
  const shaft = ctx.createOscillator();
  shaft.frequency.value = tune.lowHz / 10;
  shaft.connect(gain(0.35)).connect(turning.gain);
  noise.connect(round).connect(top).connect(turning).connect(gain(tune.whirr * 4)).connect(master);
  noise.start();
  shaft.start();
  let lastHz = 0;
  let lastLevel = 0;
  return {
    play({ hz, level }, at = ctx.currentTime) {
      if (Math.abs(hz - lastHz) > 0.2) {
        for (const t of tones) t.osc.frequency.setTargetAtTime(hz * t.times, at, 0.06);
        round.frequency.setTargetAtTime(hz * WHIRR_TIMES, at, 0.06);
        top.frequency.setTargetAtTime(hz * WHIRR_TOP, at, 0.06);
        shaft.frequency.setTargetAtTime(hz / 10, at, 0.06);
        const high = clamp01((hz - tune.lowHz) / (tune.highHz - tune.lowHz));
        whistle.gain.setTargetAtTime(tune.whistle * high * high, at, 0.1);
        lastHz = hz;
      }
      if (Math.abs(level - lastLevel) > 0.004 || (level === 0) !== (lastLevel === 0)) {
        master.gain.setTargetAtTime(level * tune.level, at, 0.09);
        lastLevel = level;
      }
    },
    stop() {
      for (const t of tones) t.osc.stop();
      for (const s of [drift, noise, shaft]) s.stop();
      master.disconnect();
    }
  };
}
