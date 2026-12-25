import test from 'node:test';
import assert from 'node:assert/strict';
import { createTouchView } from './touchView.js';

const near = (a, b, d = 0.1) => assert.ok(Math.abs(a - b) <= d, `${a} vs ${b}`);
function settle(v) {
  const sum = { x: 0, y: 0, zoom: 0 };
  for (let i = 0; i < 200; i++) {
    const m = v.step(1 / 60);
    if (!m) break;
    for (const k in sum) sum[k] += m[k];
  }
  return sum;
}
const f = (id, x, y) => ({ id, x, y });

test('a swipe comes out whole, and eased', () => {
  const v = createTouchView();
  v.update([f(1, 100, 100)], 0);
  for (let i = 1; i <= 10; i++) v.update([f(1, 100 + 10 * i, 100 - 5 * i)], i * 16);
  assert.ok(Math.abs(v.step(1 / 60).x) < 40, 'not all at once');
  const v2 = createTouchView();
  v2.update([f(1, 100, 100)], 0);
  v2.update([f(1, 120, 100)], 16);
  v2.update([f(1, 200, 50)], 32);
  const s = settle(v2);
  near(s.x, 100);
  near(s.y, -50);
});

test('two fingers swipe and pinch at once, and a third or a lift does not jump', () => {
  const v = createTouchView();
  v.update([f(1, 100, 200)], 0);
  v.update([f(1, 100, 200), f(2, 200, 200)], 10);
  near(settle(v).x, 0);
  v.update([f(1, 80, 220), f(2, 280, 220)], 26);
  const s = settle(v);
  near(s.x, 30);
  near(s.y, 20);
  near(s.zoom, Math.log(2), 0.01);
  v.update([f(2, 280, 220)], 40);
  assert.deepEqual(settle(v), { x: 0, y: 0, zoom: 0 });
  v.update([f(2, 290, 220)], 56);
  near(settle(v).x, 10);
});

test('two quick taps in one place reset, anything else does not', () => {
  const tap = (v, x, ms, long = 60) => { v.update([f(ms, x, 200)], ms); return v.update([], ms + long); };
  const v = createTouchView();
  assert.equal(tap(v, 100, 0), false);
  assert.equal(tap(v, 110, 200), true);
  assert.equal(tap(v, 110, 400), false, 'a third tap starts over');
  assert.equal(tap(createTouchView(), 100, 0), false);
  const slow = createTouchView();
  tap(slow, 100, 0);
  assert.equal(tap(slow, 100, 700), false);
  const apart = createTouchView();
  tap(apart, 100, 0);
  assert.equal(tap(apart, 300, 200), false);
  const swipe = createTouchView();
  tap(swipe, 100, 0);
  swipe.update([f(9, 100, 200)], 200);
  swipe.update([f(9, 150, 200)], 220);
  assert.equal(swipe.update([], 240), false);
});
