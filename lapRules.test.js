import test from 'node:test';
import assert from 'node:assert/strict';
import { guestId, inPeriod, leaderRows, nameKey, ownLaps, periodStart } from './lapRules.js';

const lap = (nickname, time, extra) => ({ id: `${nickname}${time}`, nickname, time, kind: 'sim', ...extra });
const ids = rows => rows.map(r => r.lap.id);
const many = (name, n, extra) => Array.from({ length: n }, (_, i) => lap(name, 30 + i, extra));

test('a guest has one row in every period, their fastest', () => {
  for (const period of ['day', 'week', 'season', 'all']) {
    const rows = leaderRows([lap('Superman', 27), lap('Lois', 28), lap('superman ', 29)], period);
    assert.deepEqual(ids(rows), ['Superman27', 'Lois28']);
    assert.deepEqual(rows[0].more.map(l => l.time), [29]);
  }
});

test('signed in: all of 24 hours, five of 7 days, one of the season and of all time', () => {
  const laps = many('Piet V.', 8, { verified: true });
  const counts = Object.fromEntries(['day', 'week', 'season', 'all'].map(p => [p, leaderRows(laps, p).length]));
  assert.deepEqual(counts, { day: 8, week: 5, season: 1, all: 1 });
  assert.equal(leaderRows(laps, 'week')[0].more.length, 3);
  assert.ok(leaderRows(laps, 'week').slice(1).every(r => !r.more.length));
});

test('a lap on the water and one in the simulator each get their row', () => {
  const rows = leaderRows([lap('Piet V.', 24, { verified: true }), lap('Piet V.', 26, { kind: 'real', verified: true })], 'all');
  assert.equal(rows.length, 2);
});

test('days count back from now, and the season is the calendar year', () => {
  const now = new Date('2027-01-04T09:00:00Z');
  assert.equal(periodStart('day', now).toISOString(), '2027-01-03T09:00:00.000Z');
  assert.equal(periodStart('week', now).toISOString(), '2026-12-28T09:00:00.000Z');
  assert.equal(periodStart('season', now).toISOString(), '2027-01-01T00:00:00.000Z');
  assert.equal(periodStart('all', now), null);
  assert.equal(inPeriod({ date: '2027-01-03T08:59:00Z' }, 'day', now), false);
  assert.equal(inPeriod({ date: '2027-01-03T09:01:00Z' }, 'day', now), true);
  assert.equal(inPeriod({ date: '' }, 'day', now), false);
  assert.equal(inPeriod({ date: '' }, 'all', now), true);
});

test('a lap of which only the day is known counts for all of that day', () => {
  const now = new Date('2027-01-04T18:00:00');
  assert.equal(inPeriod({ date: '2027-01-03T12:00:00', dayOnly: true }, 'day', now), true);
  assert.equal(inPeriod({ date: '2027-01-02T12:00:00', dayOnly: true }, 'day', now), false);
});

test('the same name however it is typed', () => {
  assert.equal(nameKey('  Super   MAN '), 'super man');
  assert.notEqual(nameKey('Superman'), nameKey('Superman 2'));
});

test('a browser keeps its number', t => {
  const store = new Map();
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  t.after(() => { delete globalThis.localStorage; });
  const id = guestId();
  assert.match(id, /^[a-f0-9-]{32,36}$/);
  assert.equal(guestId(), id);
  assert.equal(store.get('efoil_guest'), id);
});

test('a rider’s own best is the fastest under their names, on the water or not', () => {
  const ours = (nickname, time, extra) => lap(nickname, time, { hasGhost: true, ...extra });
  const laps = [
    ours('Kai', 40), ours('Antti K.', 43.49), ours('antti  koskinen', 43.66), ours('Antti K.', 42, { hasGhost: false }),
    ours('Antti K.', 43.1, { id: 'real', kind: 'real', realRef: 'r', own: true }),
    // Another rider of the app with a name of their own.
    ours('Piet V.', 41, { kind: 'real', realRef: 'p' })
  ];
  assert.deepEqual(ownLaps(laps, ['Antti K.', 'Antti Koskinen']).map(l => l.time), [43.1, 43.49, 43.66]);
  assert.deepEqual(ownLaps(laps, ['', 'Antti Koskinen']).map(l => l.time), [43.1, 43.66]);
  assert.deepEqual(ownLaps(laps.slice(0, 3), ['', '']), []);
});

test('the same lap on both boards is ours', () => {
  const both = [
    lap('Antti K.', 43.4912, { hasGhost: true }),
    lap('Antti K.', 43.491, { id: 'appsim:1', simRef: '1', hasGhost: true }),
    lap('Antti K.', 43.2, { id: 'appsim:2', simRef: '2', hasGhost: true })
  ];
  assert.deepEqual(ownLaps(both, ['Antti K.']).map(l => l.id), ['appsim:2', 'Antti K.43.4912']);
});
