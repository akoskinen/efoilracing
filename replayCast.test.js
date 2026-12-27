import test from 'node:test';
import assert from 'node:assert/strict';
import { CAST_MAX, COUNT_S, GONE_S, castWatched, countText, makeCast, mateAfter, pastFinish, runInM, stackTags } from './replayCast.js';

const lap = (name, time) => ({ name, time, frames: [{ time: 0 }, { time }] });
const cast = (...laps) => makeCast(laps, g => g.name, t => `${t}s`);

test('a cast is sorted by time, starts on the second, and lasts as long as the slowest', () => {
  const c = cast(lap('C', 90), lap('A', 70), lap('B', 80));
  assert.deepEqual(c.mates.map(m => m.name), ['A', 'B', 'C']);
  assert.equal(c.on.name, 'B');
  assert.equal(c.endS, 90);
  assert.equal(cast(lap('A', 70)).on.name, 'A');
  assert.equal(cast({ name: 'x', time: 1, frames: [] }), null);
});

test('a name used twice says which lap it is, and the cast has a limit', () => {
  assert.deepEqual(cast(lap('A', 70), lap('A', 80), lap('B', 75)).mates.map(m => m.tag), ['A 70s', 'B', 'A 80s']);
  assert.equal(cast(...Array.from({ length: 30 }, (_, i) => lap(`${i}`, 60 + i))).mates.length, CAST_MAX);
});

test('past the line a board glides on without a jump, then is gone', () => {
  const at = pastFinish(0, 45);
  assert.deepEqual(at, { aheadM: 0, kmh: 45, lean: 1, alpha: 1 });
  assert.ok(Math.abs(pastFinish(0.01, 45).aheadM - 0.125) < 0.002);
  assert.equal(pastFinish(GONE_S, 45).alpha, 0);
});

test('the camera stays until its board is gone, then goes to one still riding', () => {
  const c = cast(lap('A', 70), lap('B', 71), lap('C', 90));
  assert.equal(castWatched(c, 72).name, 'B');
  assert.equal(castWatched(c, 71 + GONE_S + 0.1).name, 'C');
  assert.equal(mateAfter(c, 1).name, 'C');
  c.on = c.mates[2];
  assert.equal(mateAfter(c, 1).name, 'A');
});

test('the countdown goes 3, 2, 1 while the boards run in, and all meet the line at 0', () => {
  assert.deepEqual([-COUNT_S, -2.1, -2, -1.5, -0.01, 0, 5].map(countText), ['3', '3', '2', '2', '1', '', '']);
  assert.equal(runInM(-3, 36), 30);
  assert.equal(runInM(0, 36), 0);
  assert.equal(runInM(4, 36), 0);
});

test('name tags are lifted off each other', () => {
  const tags = stackTags([{ x: 0, y: 100, w: 50 }, { x: 20, y: 95, w: 50 }, { x: 200, y: 100, w: 50 }], 20);
  assert.equal(tags[1].y, 95);
  assert.ok(tags[0].y <= 75);
  assert.equal(tags[2].y, 100);
});
