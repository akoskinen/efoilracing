import test from 'node:test';
import assert from 'node:assert/strict';
import { appEar, CLOSE, closeMessage, closeSpot, keepCloseClear } from './appClose.js';

// An iPhone 15 on its side: 852 px wide, 59 px of it unsafe at each end.
const edge = { left: 59, right: 793 };
const usual = 426 + CLOSE.usualPx;
const clear = (spot, taken) => {
  const half = (spot.small ? 30 : CLOSE.wordPx) / 2;
  return taken.every(([l, r]) => r <= spot.at - half || l >= spot.at + half);
};

test('Close keeps its usual place while nothing is there', () => {
  assert.equal(closeSpot({ ...edge, taken: [] }), null);
  assert.equal(closeSpot({ ...edge, taken: [[59, 200], [600, 793]] }), null);
  assert.deepEqual(closeMessage(null, edge.left, edge.right), { v: 1, type: 'close' });
});

test('Close goes to the nearest free place, as the word if that fits', () => {
  const taken = [[59, 380], [640, 793]];
  const spot = closeSpot({ ...edge, taken });
  assert.equal(spot.small, false);
  assert.equal(spot.at, 380 + CLOSE.wordPx / 2 + 16);
  assert.ok(clear(spot, taken));
});

test('in a narrow gap it is the small cross', () => {
  const taken = [[59, 500], [560, 793]];
  const spot = closeSpot({ ...edge, taken });
  assert.equal(spot.small, true);
  assert.ok(clear(spot, taken));
  assert.equal(closeMessage(spot, edge.left, edge.right).small, true);
});

test('it stays where it is while that is free, and does not hop about', () => {
  const now = { at: 480, small: false };
  assert.equal(closeSpot({ ...edge, now, taken: [[59, 380], [640, 793]] }), now);
  assert.notEqual(closeSpot({ ...edge, now, taken: [[59, 470], [640, 793]] }), now);
  assert.equal(closeSpot({ ...edge, now, taken: [] }), null, 'back to usual once that is free');
});

test('with no room at all it covers as little as it can, and is still on the screen', () => {
  const spot = closeSpot({ ...edge, taken: [[59, 420], [440, 793]] });
  assert.equal(spot.small, true);
  assert.ok(Math.abs(spot.at - 430) <= 14);
});

test('the message is what the app reads: x between the safe edges', () => {
  const at = edge.left + (edge.right - edge.left) * 0.7;
  assert.deepEqual(closeMessage({ at, small: true }, edge.left, edge.right), { v: 1, type: 'close', x: 0.7, small: true });
  assert.deepEqual(closeMessage({ at, small: false }, edge.left, edge.right), { v: 1, type: 'close', x: 0.7 });
  // As the app turns it back: from the middle, by the safe width, held 40 px from the ends.
  const end = closeSpot({ ...edge, taken: [], wish: edge.right - CLOSE.endPx });
  const { x } = closeMessage(end, edge.left, edge.right);
  assert.ok(Math.abs((x - 0.5) * 734 - (734 / 2 - 40)) < 1);
});

test('the app is told on an iPhone and on Android, and an ordinary browser is left alone', () => {
  const heard = [];
  const ear = { postMessage(t) { assert.equal(this, ear); heard.push(t); } };
  appEar({ webkit: { messageHandlers: { efoilSim: ear } } })('a');
  appEar({ EfoilSim: ear })('b');
  assert.deepEqual(heard, ['a', 'b']);
  assert.equal(appEar({ webkit: {} }), null);
  assert.equal(appEar({}), null);
  assert.equal(keepCloseClear({ openPanel: () => assert.fail('nothing to look at') }), false);
});
