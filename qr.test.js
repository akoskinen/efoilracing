import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { qrCode, QUIET } from './qr.js';
import { cardRiders, cardSize, codeScale } from './shareReplay.js';

const link = n => ('https://sim.efoil.racing/?track=pmssg1m0q7ti4&replay=' + 'uZDTViW8zR4yF9dfZkymgPA.'.repeat(40)).slice(0, n);

// These three were read back with Apple's own QR reader on 29 December 2026.
test('the codes are the ones a reader understood', () => {
  for (const [n, size, sum] of [[40, 29, '816625985a70'], [150, 49, '8ef9e7b2ca4b'], [600, 85, '9ef2d7bb173d']]) {
    const g = qrCode(link(n));
    assert.equal(g.length, size);
    assert.equal(createHash('sha1').update(g.map(r => r.map(Number).join('')).join('')).digest('hex').slice(0, 12), sum);
  }
});

test('too long a text gives none', () => {
  assert.equal(qrCode('x'.repeat(4000)), null);
});

test('the code fits its card, also with twenty laps, and its squares stay big', () => {
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const card = cardSize(w, h);
    for (const n of [120, 560]) {
      const squares = qrCode(link(n)).length;
      const k = codeScale(squares, card.w);
      assert.ok(k >= 5);
      assert.ok((squares + 2 * QUIET) * k < card.w * 0.46);
    }
  }
});

test('a full field is cut to a few names', () => {
  const field = n => Array.from({ length: n }, (_, i) => i);
  assert.deepEqual(cardRiders(field(5)), { rows: field(5), more: 0 });
  assert.deepEqual(cardRiders(field(20)), { rows: field(4), more: 16 });
});
