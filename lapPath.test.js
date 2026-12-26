import test from 'node:test';
import assert from 'node:assert/strict';
import { lapPath } from './lapPath.js';
import { packLeaderboardGhostFrame, sampleGhostFrames } from './trackSchema.js';

// A ride of turns with a changing speed, sixty points a second. `hangs` are
// moments the computer stood still: the clock runs on, the board does not.
function ride(T, hangs = []) {
  const frames = [];
  let x = 0;
  let y = 0;
  let h = 0.4;
  let clock = 0;
  for (let t = 0; t <= T; t += 1 / 60) {
    const kmh = 32 + 10 * Math.sin(t / 3);
    const yaw = 0.8 * Math.sin(t * 0.9);
    frames.push({
      time: t + clock, x, y, heading: 1.1 - h, speedKmh: kmh,
      leanDeg: 40 * Math.sin(t * 0.9), liftM: 0.5, rideM: 0.5, pitchDeg: 2, power: 80
    });
    h += yaw / 60;
    x += Math.cos(h) * kmh / 3.6 / 60;
    y += Math.sin(h) * kmh / 3.6 / 60;
    for (const at of hangs) if (t < at && t + 1 / 60 >= at) clock += 0.1;
  }
  return frames;
}

// Played at 60 a second: the biggest change of speed (m/s) and of turning (degrees a second) between two frames.
function steps(path, T) {
  const seen = [];
  for (let t = 0; t <= T; t += 1 / 60) seen.push(path.at(t));
  let pace = 0;
  let turn = 0;
  let was = null;
  for (let i = 1; i < seen.length; i++) {
    const a = seen[i - 1];
    const b = seen[i];
    const now = [Math.hypot(b.x - a.x, b.y - a.y) * 60,
      Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading)) * 60 * 180 / Math.PI];
    if (was) {
      pace = Math.max(pace, Math.abs(now[0] - was[0]));
      turn = Math.max(turn, Math.abs(now[1] - was[1]));
    }
    was = now;
  }
  return { pace, turn };
}

const worstMiss = (path, frames) => Math.max(...frames.map(f => {
  const p = path.at(f.time);
  return Math.hypot(p.x - f.x, p.y - f.y);
}));

// How laps were saved until 26 December 2026, with a hole before the finish.
function oldSave(frames) {
  const every = Math.floor(frames.length / 200);
  const kept = frames.filter((_, i) => i % every === 0).slice(0, 200);
  if (kept.at(-1) !== frames.at(-1)) kept.push(frames.at(-1));
  return kept.map(packLeaderboardGhostFrame);
}

test('a saved lap plays without a jump in speed or direction', () => {
  const raw = ride(34);
  const path = lapPath(sampleGhostFrames(raw).map(packLeaderboardGhostFrame));
  const s = steps(path, raw.at(-1).time);
  assert.ok(s.pace < 0.12, `speed jumps ${s.pace} m/s`);
  assert.ok(s.turn < 6, `turning jumps ${s.turn} deg/s`);
  assert.ok(worstMiss(path, raw) < 0.1);
});

test('an older lap with a hole before the finish is ridden through it', () => {
  const raw = ride(29.9);
  const saved = oldSave(raw);
  assert.ok(saved.at(-1).time - saved.at(-2).time > 2.5);
  const path = lapPath(saved);
  const s = steps(path, raw.at(-1).time);
  assert.ok(s.pace < 0.3, `speed jumps ${s.pace} m/s`);
  assert.ok(s.turn < 15, `turning jumps ${s.turn} deg/s`);
});

test('a moment the computer hung does not stop the board', () => {
  const raw = ride(30, [8, 17.3]);
  const path = lapPath(raw);
  const s = steps(path, raw.at(-1).time);
  assert.ok(s.pace < 0.15, `speed jumps ${s.pace} m/s`);
  // The board is never far from where it was.
  assert.ok(worstMiss(path, raw) < 1);
});

test('the start and the finish keep their times and places', () => {
  const raw = ride(30, [12]);
  const path = lapPath(raw);
  for (const f of [raw[0], raw.at(-1)]) {
    const p = path.at(f.time);
    assert.ok(Math.hypot(p.x - f.x, p.y - f.y) < 1e-6);
    assert.equal(p.leanDeg, f.leanDeg);
  }
  assert.deepEqual([path.at(-5).x, path.at(99).x], [raw[0].x, raw.at(-1).x]);
});

test('a lap that stands still, two points, or gaps in what it knows', () => {
  const still = [0, 1, 2].map(time => ({ time, x: 5, y: 5, speedKmh: 0 }));
  assert.equal(lapPath(still).at(1.5).heading, null);
  const two = lapPath([{ time: 0, x: 0, y: 0 }, { time: 2, x: 0, y: 10 }]);
  assert.ok(Math.abs(two.at(1).y - 5) < 1e-6);
  assert.ok(Math.abs(two.at(1).heading - Math.PI / 2) < 1e-6);
  assert.equal(two.at(1).leanDeg, undefined);
  assert.equal(lapPath([{ time: 0, x: 0, y: 0 }]), null);
});

test('lean and height never swing past what was recorded', () => {
  const frames = Array.from({ length: 40 }, (_, i) => ({ time: i * 0.3, x: i * 3, y: 0, speedKmh: 36, leanDeg: i < 20 ? 0 : 40, rideM: 0.5 }));
  const path = lapPath(frames);
  for (let t = 0; t < 11.7; t += 0.02) assert.ok(path.at(t).leanDeg >= -1e-9 && path.at(t).leanDeg <= 40 + 1e-9);
});
