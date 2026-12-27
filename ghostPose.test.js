import test from 'node:test';
import assert from 'node:assert/strict';
import { inferGhostPose, leanForYawRate, limitRate, pathHeading } from './ghostPose.js';

// A toy turn model: yaw rate grows with lean and a little with speed.
const yawRateAt = (kmh, lean) => (Math.abs(lean) * Math.PI / 180) * (0.6 + kmh / 100);
const OPTS = {
  yawRateAt, maxLeanDeg: 65, rollDps: 110, turnSign: 1,
  liftKmh: 15, liftM: 0.5, takeoffS: 1.8, touchdownS: 1.2
};

function circle({ seconds = 12, hz = 10, kmh = 30, yaw = 0.6, sign = 1, recordSpeed = true }) {
  const v = kmh / 3.6;
  const frames = [];
  let x = 0, y = 0, h = 0;
  for (let i = 0; i <= seconds * hz; i++) {
    const t = i / hz;
    frames.push({ time: t, x, y, ...(recordSpeed ? { speedKmh: kmh } : { speedKmh: 0 }) });
    h += sign * yaw / hz;
    x += Math.cos(h) * v / hz;
    y += Math.sin(h) * v / hz;
  }
  return frames;
}

test('a steady turn gets the lean the model needs for it, on the turning side', () => {
  const kmh = 30;
  const yaw = 0.6;
  const want = leanForYawRate(yaw, kmh, yawRateAt, 65);
  for (const sign of [1, -1]) {
    const frames = circle({ kmh, yaw, sign });
    inferGhostPose(frames, OPTS);
    const mid = frames.slice(30, 90).map(f => f.leanDeg);
    for (const lean of mid) assert.ok(Math.abs(lean - sign * want) < 1.5, `${lean} vs ${sign * want}`);
  }
  // A map that flips handedness flips the side.
  const flipped = circle({ kmh, yaw });
  inferGhostPose(flipped, { ...OPTS, turnSign: -1 });
  assert.ok(flipped[60].leanDeg < -want + 1.5);
});

test('a straight line stays upright, and a turn past the deepest lean is capped', () => {
  const straight = circle({ yaw: 0 });
  inferGhostPose(straight, OPTS);
  assert.ok(straight.every(f => f.leanDeg === 0));
  const tight = circle({ yaw: 5 });
  inferGhostPose(tight, OPTS);
  assert.equal(Math.max(...tight.map(f => Math.abs(f.leanDeg))), 65);
});

test('a lap recorded in the sim keeps its own lean and height', () => {
  const frames = circle({}).map(f => ({ ...f, leanDeg: 12, liftM: 0.4 }));
  const done = inferGhostPose(frames, OPTS);
  assert.deepEqual(done, { speed: false, lean: false, lift: false });
  assert.ok(frames.every(f => f.leanDeg === 12 && f.liftM === 0.4));
});

test('slowing under lift-off settles the board into the water, not at once', () => {
  const frames = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 10;
    frames.push({ time: t, x: t * 5, y: 0, speedKmh: t < 2 ? 30 : 8 });
  }
  inferGhostPose(frames, OPTS);
  assert.equal(frames[0].liftM, 0.5, 'starts flying');
  assert.equal(frames[19].liftM, 0.5, 'still flying just before it slows');
  assert.ok(frames[25].liftM > 0 && frames[25].liftM < 0.5, 'half way down');
  assert.equal(frames[40].liftM, 0, 'on the water after the touchdown time');
});

test('a log that moves but says 0 km/h gets its speed from its positions', () => {
  const frames = circle({ kmh: 36, yaw: 0, recordSpeed: false });
  const done = inferGhostPose(frames, OPTS);
  assert.ok(done.speed);
  assert.ok(Math.abs(frames[60].speedKmh - 36) < 0.5);
  assert.equal(frames[60].liftM, 0.5);
});

test('the lean changes no faster than a rider rolls, centred on the change', () => {
  const times = Array.from({ length: 21 }, (_, i) => i / 10);
  const values = times.map(t => (t < 1 ? 0 : 60));
  const out = limitRate(times, values, 100);
  for (let i = 1; i < out.length; i++) assert.ok(Math.abs(out[i] - out[i - 1]) <= 10 + 1e-9);
  assert.equal(out[0], 0);
  assert.equal(out[out.length - 1], 60);
  assert.ok(out[9] > 0, 'starts rolling before the turn');
  assert.ok(out[10] < 60, 'still rolling after it');
});

test('the way a lap goes at its ends comes from its path, not its stored heading', () => {
  const frames = Array.from({ length: 200 }, (_, i) => ({ time: i / 60, x: i * 0.2, y: i * 0.2, heading: 2.5 }));
  for (const i of [0, 100, 199]) assert.ok(Math.abs(pathHeading(frames, i) - Math.PI / 4) < 1e-9);
  // Stopped on the line: the last stretch it rode still says it.
  const stopped = [...frames, ...Array.from({ length: 60 }, (_, i) => ({ ...frames[199], time: 4 + i / 60 }))];
  assert.ok(Math.abs(pathHeading(stopped, stopped.length - 1) - Math.PI / 4) < 1e-9);
  assert.equal(pathHeading([frames[0], frames[0]], 0), null);
});
