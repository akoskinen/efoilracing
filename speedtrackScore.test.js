import test from 'node:test';
import assert from 'node:assert/strict';
import { speedtrackScore } from './speedtrackScore.js';

test('no rides and no places is zero', () => {
  assert.equal(speedtrackScore(), 0);
  assert.equal(speedtrackScore({ laps: 0, places: [] }), 0);
});

test('rides raise the score and then level off', () => {
  const few = speedtrackScore({ laps: 5, places: [] });
  const more = speedtrackScore({ laps: 40, places: [] });
  const many = speedtrackScore({ laps: 400, places: [] });
  assert.ok(few > 0);
  assert.ok(more > few);
  assert.ok(many >= more);
  assert.ok(many <= 45);
});

test('a win counts for more than a lower place, and an extra place does not lower it', () => {
  const win = speedtrackScore({ laps: 0, places: [1] });
  const fifth = speedtrackScore({ laps: 0, places: [5] });
  const two = speedtrackScore({ laps: 0, places: [1, 5] });
  assert.ok(win > fifth);
  assert.ok(two >= win);
});

test('the sample rider score comes from rides and the places held', () => {
  assert.equal(speedtrackScore({ laps: 35, places: [1, 1, 1] }), 86);
});

test('the score stays inside 0 to 100', () => {
  assert.equal(speedtrackScore({ laps: 1000, places: [1, 1, 1, 1, 1] }), 100);
  assert.equal(speedtrackScore({ laps: -4, places: [0, -1, 'no'] }), 0);
});
