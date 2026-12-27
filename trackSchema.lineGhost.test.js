import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GHOST_REPLAY_FRAMES, buildRacingLineFromGhost, ghostFromRacingLine,
  packLeaderboardGhostFrame, sampleGhostFrames, serializeTrack
} from './trackSchema.js';

function recordedLap(n) {
  const frames = [];
  for (let i = 0; i < n; i++) {
    frames.push({
      time: i * 0.017,
      x: i * 0.4,
      y: Math.sin(i / 8) * 3,
      heading: 0.1234,
      speedKmh: 32.46,
      leanDeg: i % 2 ? 18.26 : -12.24,
      liftM: 0.4567,
      power: i % 3 ? 80 : 0
    });
  }
  return frames;
}

test('a saved line keeps the controls and the sample a leaderboard ghost keeps', () => {
  const raw = recordedLap(600);
  const line = buildRacingLineFromGhost(raw, 10.2);
  const board = sampleGhostFrames(raw).map(packLeaderboardGhostFrame);
  assert.equal(line.ghost.frames.length, board.length);
  assert.ok(line.ghost.frames.length <= GHOST_REPLAY_FRAMES + 1);
  assert.ok(line.ghost.frames.length > 2);

  const saved = line.ghost.frames.at(-1);
  const raced = board.at(-1);
  assert.equal(saved.t, raced.time);
  assert.equal(saved.h, raced.heading);
  assert.equal(saved.x, raced.x);
  assert.equal(saved.y, raced.y);
  assert.equal(saved.speedKmh, raced.speedKmh);
  assert.equal(saved.leanDeg, raced.leanDeg);
  assert.equal(saved.liftM, raced.liftM);
  assert.equal(saved.power, raced.power);
  assert.equal(saved.t, 10.183);
  assert.notEqual(saved.t, 10.2);

  const replay = ghostFromRacingLine({ id: 'l1', name: 'Line A', ghost: line.ghost });
  const frame = replay.frames.at(-1);
  assert.equal(frame.time, saved.t);
  assert.equal(frame.heading, saved.h);
  assert.equal(frame.leanDeg, saved.leanDeg);
  assert.equal(frame.liftM, saved.liftM);
  assert.equal(frame.power, saved.power);
  assert.equal(frame.speedKmh, saved.speedKmh);
});

test('saving the track does not drop the line controls', () => {
  const line = buildRacingLineFromGhost(recordedLap(90), 1.5);
  const track = serializeTrack({
    schemaVersion: 3,
    name: 'Tuorinniemi',
    buoys: [],
    racingLines: [{
      id: 'l1',
      name: 'Line A',
      color: '#fff',
      points: line.points,
      ghost: line.ghost
    }]
  });
  const frame = track.racingLines[0].ghost.frames[3];
  assert.equal(frame.leanDeg, line.ghost.frames[3].leanDeg);
  assert.equal(frame.liftM, line.ghost.frames[3].liftM);
  assert.equal(frame.power, line.ghost.frames[3].power);
  assert.equal(frame.speedKmh, line.ghost.frames[3].speedKmh);
  assert.equal(frame.t, line.ghost.frames[3].t);
});

test('a line recorded before controls existed stays without invented inputs', () => {
  const line = buildRacingLineFromGhost([
    { time: 0, x: 0, y: 0, heading: 0 },
    { time: 1.26, x: 12.345, y: 1, heading: 0.5 }
  ], 1.26);
  const frame = line.ghost.frames[1];
  assert.equal(frame.t, 1.26);
  assert.equal(frame.x, 12.35);
  assert.equal('leanDeg' in frame, false);
  assert.equal('liftM' in frame, false);
  assert.equal('power' in frame, false);
  assert.equal('speedKmh' in frame, false);
});

test('a kept lap is spread evenly right up to the finish', () => {
  for (const n of [150, 401, 1799, 3599, 9000]) {
    const kept = sampleGhostFrames(recordedLap(n));
    const steps = kept.slice(1).map((f, i) => f.time - kept[i].time);
    assert.equal(kept.at(-1).time, (n - 1) * 0.017);
    assert.ok(Math.max(...steps) < 2.1 * Math.min(...steps), `${n}: ${Math.min(...steps)} to ${Math.max(...steps)}`);
    assert.ok(kept.length <= 401 + 1);
  }
});
