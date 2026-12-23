import test from 'node:test';
import assert from 'node:assert/strict';
import { gustOffset } from './chaseWater.js';

test('the wind patches lie still on the sea while the camera moves', () => {
  // The same spot of water, 100 m east and 40 m north, seen from many places.
  const spot = (ex, ey) => {
    const at = gustOffset(ex, ey, 12.5);
    return [at[0] + (100 - ex) / 390, at[1] + (40 - ey) / 390];
  };
  const whole = v => Math.abs(v - Math.round(v));
  const [x0, y0] = spot(0, 0);
  for (let i = 1; i < 400; i++) {
    const [x, y] = spot(i * 3.7 - 600, i * -2.3 + 90);
    assert.ok(whole(x - x0) < 1e-9 && whole(y - y0) < 1e-9, `step ${i}`);
  }
});
