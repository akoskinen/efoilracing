import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPlayer, claimPlayer, testingPlayer } from './soundCheck.js';

function player() {
  const { promise, resolve, reject } = Promise.withResolvers();
  return {
    paused: true, calls: 0, loads: 0, currentTime: 0, resolve, reject,
    play() {
      this.calls++;
      this.paused = false;
      return promise;
    },
    pause() { this.paused = true; },
    load() { this.loads++; }
  };
}

test('the permission check calls every player synchronously and waits for playback', async () => {
  const players = [player(), player(), player()];
  const results = [];
  players.forEach(p => checkPlayer(p, state => results.push(state)));
  assert.ok(players.every(p => p.calls === 1 && testingPlayer(p)));
  assert.deepEqual(results, []);
  players[0].resolve();
  players[1].reject(new DOMException('Gesture required', 'NotAllowedError'));
  players[2].reject(new DOMException('Bad file', 'NotSupportedError'));
  await Promise.resolve();
  assert.deepEqual(results, ['ready', 'blocked', 'error']);
  assert.ok(players.every(p => p.paused && !testingPlayer(p)));
  // What Safari has read ahead would sound at the first real start.
  assert.deepEqual(players.map(p => p.loads), [1, 0, 0]);
});

test('a late permission check cannot silence or rewind a race sound', async () => {
  const p = player();
  checkPlayer(p, () => {});
  checkPlayer(p, () => {});
  assert.equal(p.calls, 1);
  claimPlayer(p, 0.6);
  p.play();
  p.currentTime = 3;
  p.resolve();
  await Promise.resolve();
  assert.equal(p.paused, false);
  assert.equal(p.currentTime, 3);
  assert.equal(p.loads, 0);
  assert.equal(p.volume, 0.6);
});
