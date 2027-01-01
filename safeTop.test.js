import test from 'node:test';
import assert from 'node:assert/strict';
import { forgottenTop, blurBelow } from './safeTop.js';

const phone = { standalone: true, width: 402, height: 874, screenLong: 874, top: 0, bottom: 34, side: 0 };

test('the whole display and nothing at the top: iOS forgot the clock', () => {
  assert.equal(forgottenTop({ ...phone, side: 62 }), 62);
  assert.equal(forgottenTop(phone), 59);
});

test('nothing to put right when iOS says what it takes, or keeps the page below it', () => {
  assert.equal(forgottenTop({ ...phone, top: 62 }), 0);
  assert.equal(forgottenTop({ ...phone, height: 812 }), 0);
});

test('not sideways, not in Safari, not on a phone without an island', () => {
  assert.equal(forgottenTop({ ...phone, width: 874, height: 402, side: 62 }), 0);
  assert.equal(forgottenTop({ ...phone, standalone: false }), 0);
  assert.equal(forgottenTop({ ...phone, bottom: 0 }), 0);
});

test('the blur under the clock: further on an iPad, none where there is no clock', () => {
  assert.equal(blurBelow(32), 36);
  assert.equal(blurBelow(62), 18);
  assert.equal(blurBelow(0), 0);
});
