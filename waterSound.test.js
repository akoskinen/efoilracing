import test from 'node:test';
import assert from 'node:assert/strict';
import { stillness, washAmount, STILL_FADE_KMH } from './waterSound.js';

test('the water is full when still and gone by the fade speed', () => {
  assert.equal(stillness(0), 1);
  assert.equal(stillness(STILL_FADE_KMH), 0);
  assert.equal(stillness(40), 0);
  assert.equal(stillness(-1), 1);
  let last = 1;
  for (let kmh = 0; kmh <= STILL_FADE_KMH; kmh += 0.5) {
    const s = stillness(kmh);
    assert.ok(s <= last + 1e-12, `falls with speed at ${kmh}`);
    last = s;
  }
});

test('the wash rolls in only after slowing from speed', () => {
  assert.equal(washAmount(0, 0), 0, 'never moved');
  assert.equal(washAmount(0, 3), 0, 'barely moved');
  assert.ok(washAmount(0, 30) > 0.9, 'just stopped from 30 km/h');
  assert.equal(washAmount(30, 30), 0, 'still riding');
  assert.ok(washAmount(2, 20) > 0 && washAmount(2, 20) < washAmount(0, 30));
});
