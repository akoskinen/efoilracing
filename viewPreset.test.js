import test from 'node:test';
import assert from 'node:assert/strict';
import { nextPreset, CHASE_CLOSE } from './viewPreset.js';
import { CHASE_DEFAULTS, CHASE_PHONE, CHASE_TABLET, CHASE_LIMITS } from './chaseCam.js';

test('from anywhere to the usual view, then close, then back', () => {
  assert.equal(nextPreset(null), 'default');
  assert.equal(nextPreset(undefined), 'default');
  assert.equal(nextPreset('default'), 'close');
  assert.equal(nextPreset('close'), 'default');
});

test('close is much closer than the usual view on every screen', () => {
  for (const usual of [CHASE_DEFAULTS, CHASE_PHONE, CHASE_TABLET]) {
    assert.ok(CHASE_CLOSE.behindM < usual.fastBehindM / 2 && CHASE_CLOSE.heightM < usual.fastHeightM / 2);
  }
  assert.ok(CHASE_CLOSE.heightM > CHASE_LIMITS.heightM[0] && CHASE_CLOSE.behindM > CHASE_LIMITS.behindM[0]);
});
