import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WEEK_MS, cleanNickname, anonymousExpiry, devLoginAllowed,
  googleIssuerOk, appleIssuerOk, audienceOk, tokenFresh, claimable, validBrowserId
} from './accounts.js';

test('a nickname is the trimmed display name, at most 24 characters', () => {
  assert.equal(cleanNickname('  Ada  '), 'Ada');
  assert.equal(cleanNickname('x'.repeat(40)).length, 24);
  assert.equal(cleanNickname('A\u0000da'), 'Ada');
  assert.equal(cleanNickname('   '), '');
});

test('an anonymous lap expires seven days later', () => {
  const now = new Date('2026-12-05T12:00:00.000Z');
  const exp = new Date(anonymousExpiry(now));
  assert.equal(exp.getTime() - now.getTime(), WEEK_MS);
});

test('the computer sign-in is only offered on a local worker', () => {
  assert.equal(devLoginAllowed('127.0.0.1'), true);
  assert.equal(devLoginAllowed('localhost'), true);
  assert.equal(devLoginAllowed('efoil-racing.efoil-riders-workspace.workers.dev'), false);
});

test('google and apple tokens must be from that provider and this app', () => {
  assert.equal(googleIssuerOk('https://accounts.google.com'), true);
  assert.equal(googleIssuerOk('https://appleid.apple.com'), false);
  assert.equal(appleIssuerOk('https://appleid.apple.com'), true);
  assert.equal(audienceOk('app.client', 'app.client'), true);
  assert.equal(audienceOk(['app.client', 'other'], 'app.client'), true);
  assert.equal(audienceOk('someone-else', 'app.client'), false);
  assert.equal(audienceOk('app.client', ''), false);
  assert.equal(tokenFresh({ exp: 1_000 }, 1_000), true);
  assert.equal(tokenFresh({ exp: 1_000 }, 2_000), false);
});

test('only this browser can claim its own unexpired anonymous laps', () => {
  const browser = 'a'.repeat(32);
  assert.equal(validBrowserId(browser), true);
  const lap = { anon_id: browser, rider_id: null, expires_at: '2026-12-12T00:00:00.000Z' };
  assert.equal(claimable(lap, browser, '2026-12-06T00:00:00.000Z'), true);
  assert.equal(claimable(lap, 'b'.repeat(32), '2026-12-06T00:00:00.000Z'), false);
  assert.equal(claimable({ ...lap, rider_id: 'rider' }, browser, '2026-12-06T00:00:00.000Z'), false);
  assert.equal(claimable({ ...lap, expires_at: '2026-12-01T00:00:00.000Z' }, browser, '2026-12-06T00:00:00.000Z'), false);
  assert.equal(claimable({ anon_id: null, rider_id: null, expires_at: null }, browser, '2026-12-06T00:00:00.000Z'), false);
});
