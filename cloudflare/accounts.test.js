import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WEEK_MS, cleanNickname, nicknameKey, anonymousExpiry, devLoginAllowed,
  googleIssuerOk, appleIssuerOk, audienceOk, tokenFresh, claimable, validBrowserId,
  ridingFrom, standings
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

test('two spellings of one nickname are the same name', () => {
  assert.equal(nicknameKey('  Ada '), nicknameKey('ada'));
  assert.notEqual(nicknameKey('Ada'), nicknameKey('Ada 2'));
});

test('riding counts laps and the days they fell on', () => {
  const summary = ridingFrom([
    { kind: 'sim', ridden_at: '2026-12-01T10:00:00.000Z' },
    { kind: 'sim', ridden_at: '2026-12-01T18:00:00.000Z' },
    { kind: 'real', ridden_at: '2026-12-05T08:00:00.000Z' }
  ]);
  assert.deepEqual(summary, {
    laps: 3, days: 2, sim: 2, real: 1, firstAt: '2026-12-01', lastAt: '2026-12-05'
  });
});

test('a rider holds one place per course, and a tie shares it', () => {
  const mine = [
    { trackKey: 'helsinki', best: 80, laps: 2 },
    { trackKey: 'menton', best: 70, laps: 1 }
  ];
  const competitors = [
    { trackKey: 'helsinki', best: 80 },
    { trackKey: 'helsinki', best: 75 },
    { trackKey: 'helsinki', best: 80 },
    { trackKey: 'menton', best: 70 }
  ];
  const places = standings(mine, competitors);
  assert.equal(places[0].rank, 2);
  assert.equal(places[0].field, 3);
  assert.equal(places[1].rank, 1);
  assert.equal(places[1].field, 1);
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
