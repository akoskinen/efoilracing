import test from 'node:test';
import assert from 'node:assert/strict';
import { createReplayTalk, lapLines, startLine, turnLine } from './replayTalk.js';

const lines = [{ t: 0, key: 'start_over50' }, { t: 5, key: 'one' }, { t: 9, key: 'two' }];
const play = (talk, from, to, o = {}) => {
  const out = [];
  for (let t = from; t <= to + 1e-9; t += 1 / 60) {
    const d = talk.step({ t, playing: true, endS: 12, lines, ...o });
    if (d.music) out.push('music ' + d.music);
    if (d.say) out.push(d.say);
  }
  return out;
};

test('the music and the start line come at the line, not in the countdown', () => {
  const talk = createReplayTalk();
  assert.deepEqual(play(talk, -3, -0.02), []);
  assert.deepEqual(play(talk, -0.01, 12.1), ['music start', 'start_over50', 'one', 'two', 'music end']);
});

test('without a countdown it starts at once', () => {
  assert.deepEqual(play(createReplayTalk(), 0, 1), ['music start', 'start_over50']);
});

test('a jump leaves out what it passed over, and back at the line it starts again', () => {
  const talk = createReplayTalk();
  play(talk, 0, 2);
  assert.deepEqual(play(talk, 7, 9.5), ['two']);
  assert.deepEqual(play(talk, 0, 1), ['music start', 'start_over50']);
});

test('nothing is said while it waits, also not at the line', () => {
  const talk = createReplayTalk();
  assert.deepEqual(play(talk, 0, 0, { playing: false }), []);
  assert.deepEqual(play(talk, 0, 0.5), ['music start', 'start_over50']);
});

test('another rider gets their own lines from then on', () => {
  const talk = createReplayTalk();
  play(talk, 0, 6);
  assert.deepEqual(play(talk, 6.02, 12.1, { lines: [{ t: 3, key: 'old' }, { t: 7, key: 'new' }] }), ['new', 'music end']);
});

test('the start is judged by its speed and a turn by speed, line and throttle', () => {
  assert.deepEqual([51, 50, 30].map(startLine), ['start_over50', 'start_30_50', 'start_under30']);
  assert.equal(turnLine({ kmh: 45, closestM: 3, throttle: 1 }), 'turn_generic');
  assert.equal(turnLine({ kmh: 30, closestM: 3, throttle: 1 }), 'turn_optimalspeed_tightline_goodthrottle');
  assert.equal(turnLine({ kmh: 35, closestM: 9, throttle: 0.2 }), 'turn_optimalspeed_wideline_latethrottle');
});

test('a lap past a buoy gets its line just after the nearest point, with or without a throttle in it', () => {
  const lap = power => Array.from({ length: 201 }, (_, i) => ({ t: i * 0.05, x: i * 0.05 * 8 - 40, y: 4, kmh: 28.8, power }));
  const mark = [{ x: 0, y: 0, zoneM: 16, optimalKmh: 30 }];
  for (const [power, end] of [[80, 'goodthrottle'], [0, 'latethrottle'], [undefined, 'goodthrottle']]) {
    const got = lapLines(lap(power), mark);
    assert.deepEqual(got.map(l => l.key), ['start_under30', 'turn_optimalspeed_tightline_' + end]);
    assert.ok(got[1].t > 5 && got[1].t < 5.5);
  }
});
