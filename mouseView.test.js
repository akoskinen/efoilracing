import test from 'node:test';
import assert from 'node:assert/strict';
import { createMouseView, GESTURE_MS } from './mouseView.js';

const ev = o => ({ deltaX: 0, deltaY: 0, deltaMode: 0, ...o });
const pad = (x, y, o) => ev({ deltaX: x, deltaY: y, wheelDeltaY: -3 * y, ...o });

test('two fingers on a trackpad swipe, and the picture follows them', () => {
  const v = createMouseView();
  const a = v.wheel(pad(0, 3), 0);
  assert.ok(a.y < 0 && a.zoom === 0, 'straight up is still a swipe');
  const b = v.wheel(pad(-30, 40), 16);
  assert.ok(b.x > 0 && b.y < 0 && b.zoom === 0);
  // A fast swipe passes 40 and 120 px too.
  assert.equal(v.wheel(pad(0, 120), 32).zoom, 0);
});

test('a mouse wheel zooms, toward you is out, in every browser', () => {
  const notches = {
    'Chrome on a Mac': { deltaY: 4.000244140625, wheelDeltaY: -120 },
    'Safari on a Mac': { deltaY: 4.000244140625, wheelDeltaY: -12 },
    'Safari, one whole line': { deltaY: 40, wheelDeltaY: -120 },
    'Chrome on Windows': { deltaY: 100, wheelDeltaY: -120 },
    Firefox: { deltaY: 3, deltaMode: 1, wheelDeltaY: -144 }
  };
  for (const [name, o] of Object.entries(notches)) {
    const out = createMouseView().wheel(ev(o), 0);
    assert.ok(out.zoom <= -0.08 && out.zoom >= -0.2 && !out.x && !out.y, `${name}: ${JSON.stringify(out)}`);
    assert.ok(createMouseView().wheel(ev({ ...o, deltaY: -o.deltaY, wheelDeltaY: -o.wheelDeltaY }), 0).zoom > 0, name);
  }
});

test('one gesture stays what it began as', () => {
  const v = createMouseView();
  v.wheel(ev({ deltaY: 100, wheelDeltaY: -120 }), 0);
  assert.ok(v.wheel(ev({ deltaY: 7, wheelDeltaY: -21 }), 50).zoom < 0);
  const t = 50 + GESTURE_MS + 1;
  assert.ok(!v.busy(t));
  assert.equal(v.wheel(pad(0, 7), t).zoom, 0);
  assert.ok(v.busy(t + 10));
});

test('a pinch zooms, and Safari telling it twice counts once', () => {
  const v = createMouseView();
  assert.ok(v.wheel(pad(0, -5, { ctrlKey: true }), 0).zoom > 0, 'fingers apart is in');
  v.pinchStart(1000);
  assert.ok(v.busy(5000));
  assert.ok(Math.abs(v.pinch(1.5, 1010) + v.pinch(2, 1020) - Math.log(2)) < 1e-9);
  assert.equal(v.wheel(pad(0, -5, { ctrlKey: true }), 1021).zoom, 0);
  v.pinchEnd();
  assert.equal(v.pinch(3, 1030), 0);
  assert.ok(!v.busy(1021 + GESTURE_MS));
});

test('Option or Command with a swipe zooms, for a Magic Mouse', () => {
  assert.ok(createMouseView().wheel(pad(0, 9, { altKey: true }), 0).zoom < 0);
  assert.ok(createMouseView().wheel(pad(0, -9, { metaKey: true }), 0).zoom > 0);
});
