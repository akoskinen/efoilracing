////////////////////////////////////////////////////////////
// motorSound.js — the hum of a direct-drive foil motor.
//
// The trigger only asks for a speed. The motor has so much torque and the
// propeller has to push water, so the revs climb toward it: quickly at first,
// then only as fast as the board itself picks up. Out of the water, in a
// breach, the load is gone and the revs jump. The hum follows the revs and is
// loudest when the motor works hardest. No recording: a few soft tones.
////////////////////////////////////////////////////////////

const clamp01 = v => Math.max(0, Math.min(1, v));

export const MOTOR_TUNING = {
  torque: 0.52,     // the most the motor gives
  grip: 6,          // how hard it answers a gap between asked and actual revs
  slip: 0.75,       // revs at which the prop just runs along with the water
  drag: 0.05,
  inertia: 0.6,
  lowHz: 58,        // the hum just turning over, and flat out
  highHz: 292,
  level: 0.042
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

/** What to play: pitch in Hz and loudness 0..1. `wind` 0..1 masks it, `heightM` is the camera's. */
export function motorVoice({ revs, effort }, { wind = 0, heightM = 0 } = {}, tune = MOTOR_TUNING) {
  const near = clamp01(1 - (heightM - 4) / 56);
  return {
    hz: tune.lowHz + (tune.highHz - tune.lowHz) * revs,
    level: clamp01(revs / 0.12) * (0.16 + 0.24 * revs + 0.6 * effort) * (1 - 0.85 * clamp01(wind)) * near * near
  };
}

/** The tones, in any AudioContext. `play(voice, effort, at)` moves them. */
export function createMotorSound(ctx, out, tune = MOTOR_TUNING) {
  const master = ctx.createGain();
  master.gain.value = 0;
  // Water swallows the top end; more of it comes through with the revs.
  const dull = ctx.createBiquadFilter();
  dull.type = 'lowpass';
  dull.Q.value = 0.4;
  dull.frequency.value = 500;
  dull.connect(master).connect(out);

  const add = (partials, times, gain) => {
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(partials.length), Float32Array.from(partials)));
    osc.frequency.value = tune.lowHz * times;
    const g = ctx.createGain();
    g.gain.value = gain;
    osc.connect(g).connect(dull);
    osc.start();
    return { osc, times };
  };
  // The windings' hum, a hair-off twin that makes it breathe, and the shaft
  // an octave down. The sixth partial is the faint whine of the magnets.
  const tones = [
    add([0, 1, 0.42, 0.2, 0.07, 0.03, 0.09], 1, 0.6),
    add([0, 1, 0.3, 0.1], 1.0035, 0.3),
    add([0, 1, 0.15], 0.5, 0.28)
  ];
  let lastHz = 0;
  let lastLevel = 0;
  return {
    play({ hz, level }, at = ctx.currentTime) {
      if (Math.abs(hz - lastHz) > 0.2) {
        for (const t of tones) t.osc.frequency.setTargetAtTime(hz * t.times, at, 0.03);
        dull.frequency.setTargetAtTime(380 + 3.6 * hz, at, 0.05);
        lastHz = hz;
      }
      if (Math.abs(level - lastLevel) > 0.004 || (level === 0) !== (lastLevel === 0)) {
        master.gain.setTargetAtTime(level * tune.level, at, 0.05);
        lastLevel = level;
      }
    },
    stop() {
      for (const t of tones) t.osc.stop();
      master.disconnect();
    }
  };
}
