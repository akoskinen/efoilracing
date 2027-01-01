import test from 'node:test';
import assert from 'node:assert/strict';
import { markSvg, marksOf } from './lapMarks.js';

test('a lap from the water has both marks, a signed-in simulator lap the check, a guest none', () => {
  assert.deepEqual(marksOf({ kind: 'real', verified: true }), ['verified', 'water']);
  assert.deepEqual(marksOf({ real: true }), ['verified', 'water']);
  assert.deepEqual(marksOf({ kind: 'sim', verified: true }), ['verified']);
  assert.deepEqual(marksOf({ kind: 'sim', verified: false }), []);
  assert.deepEqual(marksOf(null), []);
});

test('both marks are whole pictures', () => {
  for (const name of ['verified', 'water']) assert.match(markSvg(name), /^<svg .*<circle .*<path d="M[^"]+".*<\/svg>$/);
});
