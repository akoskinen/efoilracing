import test from 'node:test';
import assert from 'node:assert/strict';
import { clarity, USUAL_SEE_M } from './clarity.js';

const at = seeM => clarity({ seeM, tint: [0.035, 0.16, 0.17] });

test('the clearer the water, the further one sees into it', () => {
  for (const [a, b] of [[2.5, 3], [3, 6], [6, 12], [12, 14]]) {
    assert.ok(at(a).murk > at(b).murk);
    assert.ok(at(a).last > at(b).last);
    assert.ok(at(a).air < at(b).air);
    assert.ok(at(a).show <= at(b).show);
  }
});

test('the wing over the reef at Peniche looks as it did', () => {
  const c = at(14);
  assert.equal(c.show, 1);
  assert.ok(Math.abs(c.murk - 0.22) < 1e-9);
  [0.95, 0.24, 0.20].forEach((v, i) => assert.ok(Math.abs(c.soak[i] - v) < 1e-9));
  [0.012, 0.16, 0.17].forEach((v, i) => assert.ok(Math.abs(c.fog[i] - v) < 0.001));
});

test('a place nobody has judged gets ordinary water', () => {
  assert.equal(clarity(null).murk, clarity({ seeM: USUAL_SEE_M }).murk);
});
