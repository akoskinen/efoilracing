import test from 'node:test';
import assert from 'node:assert/strict';
import { createBubbles, BUBBLES_MAX, VEILS, VEIL_N, VEIL_S, washWide } from './bubbles.js';
import { DEEP_S, leftAbove } from './chaseDeep.js';
import { boxRound } from './chaseCam.js';
import { pictureRoom } from './chaseBuoys3d.js';

const PROP = VEILS - 2;

test('seen from above the wash is white behind the foil, then wide and faint, then gone', () => {
  assert.ok(leftAbove(PROP, 0) > 0.85);
  for (let band = 0; band < VEILS; band++) {
    assert.ok(leftAbove(band, 2) < 0.2, `band ${band}`);
    assert.equal(leftAbove(band, DEEP_S), 0);
    for (let s = 0.8; s < DEEP_S; s += 0.1) assert.ok(leftAbove(band, s) >= leftAbove(band, s + 0.1));
  }
  // The strings off the wing go sooner than the wash.
  assert.ok(leftAbove(0, 1) < 0.5 * leftAbove(PROP, 1));
  assert.ok(washWide(0) < 0.06 && washWide(1) > 0.3);
  assert.ok(washWide(0.5) - washWide(0) > washWide(2) - washWide(1.5));
});

function ride() {
  const b = createBubbles(1);
  const prop = x => ({ at: [x, 0, -0.5, 1, 0.5], angle: x * 9, side: [0, 1, 0], up: [0, 0, 1], back: [-1, 0, 0], radiusM: 0.08, blades: 2 });
  for (let i = 0; i <= 400; i++) {
    const t = i / 30;
    const x = 13 * t;
    b.step(t, [[x, -0.5, -0.5, 1, 0.5], [x, 0.5, -0.5, 1, 0.5], [x, 0, -0.3, 1, 0.3]], null, prop(x));
  }
  return b;
}
const room = () => ({ pos: new Float32Array(BUBBLES_MAX * 3), size: new Float32Array(BUBBLES_MAX), alpha: new Float32Array(BUBBLES_MAX) });

test('air older than asked for is left out, and is faint before it goes', () => {
  const b = ride();
  const all = room();
  const some = room();
  const now = 400 / 30;
  const n = b.fill(all, now, [0, 0, 0]);
  const m = b.fill(some, now, [0, 0, 0], null, 3);
  assert.ok(m < n && m > 100);
  // 13 m/s: three seconds are 39 m, and the eddies carry it a metre or so.
  const head = 13 * now;
  for (let i = 0; i < m; i++) assert.ok(some.pos[i * 3] > head - 39 - 6);
  for (let i = 0; i < m; i++) if (some.pos[i * 3] < head - 38) assert.ok(some.alpha[i] < 0.05);
  // And the next call without a limit is whole again.
  assert.equal(b.fill(room(), now, [0, 0, 0]), n);
});

test('each band says how long it lasts', () => {
  assert.equal(VEIL_S.length, VEILS);
  const out = { pos: new Float32Array(VEILS * VEIL_N * 3), tan: new Float32Array(VEILS * VEIL_N * 3), look: new Float32Array(VEILS * VEIL_N * 4) };
  assert.ok(ride().veils(out, 400 / 30, [0, 0, 0]));
  const width = s => {
    for (let i = 0; i < VEIL_N; i++) if (out.look[(PROP * VEIL_N + i) * 4 + 2] * VEIL_S[PROP] >= s) return out.look[(PROP * VEIL_N + i) * 4];
  };
  assert.ok(width(2) > 2 * width(0.2));
});

test('the box round one side of the lens stays in the picture', () => {
  assert.deepEqual(boxRound([], 100, 50), [0, 0, 0, 0]);
  assert.deepEqual(boxRound([[-900, 20.4], [900, 30], [900, 800], [-900, 800]], 100, 50, 0), [0, 20, 100, 30]);
  assert.deepEqual(boxRound([[40, 20], [60, 30]], 100, 50, 8), [32, 12, 36, 26]);
  assert.deepEqual(boxRound([[0, 90], [50, 99]], 100, 50, 0).slice(2), [50, 0]);
});

test('the buoys’ picture holds one that fills the view, and is never huge', () => {
  for (const [w, h] of [[390, 844], [844, 390], [1032, 1376], [1376, 1032], [1440, 860], [2560, 1300]]) {
    const [rw, rh] = pictureRoom(w, h);
    assert.ok(rw >= w && rh >= h, `${w} ${h}`);
    assert.ok(rw * rh <= Math.max(1.1e6, 2.2 * w * h), `${w} ${h}: ${rw} ${rh}`);
  }
  assert.deepEqual(pictureRoom(6000, 6000), [4096, 4096]);
});
