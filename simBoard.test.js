import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const store = new Map();
globalThis.localStorage = {
  getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k)
};
const {
  fetchMe, fetchOwnLap, fetchOwnLaps, fetchSimBoard, fetchSimLap, forgetKey, keepKey, keptKey, lapFrames, lapWaits, newSecret, pickCountry, redeemSignIn, riderCountry,
  sendLap, sendWaiting, setupFromText, setupText, signOut, startSignIn, withOwnLaps
} = await import('./simBoard.js');
const { backwards, matchLayout } = await import('./realLaps.js');

const library = JSON.parse(readFileSync(new URL('./efoil-tracks-2026.json', import.meta.url))).tracks;
const track = library.find(t => t.name === 'Official Speedtrack - Tuorinniemi').track;
const other = library.find(t => t.name.startsWith('Menton')).track;
const LAYOUT = {
  code: 'international-speedtrack', name: 'International Speedtrack', version: 3, sim_board: true,
  buoys: [{ n: 1, x: 0, y: 0 }, { n: 2, x: 61.429, y: 33.564 }, { n: 3, x: 105, y: 0 }],
  line: { a: { x: 0, y: 0 }, b: { x: 43.571, y: -33.564 }, width_m: 55, travel_deg: 37.608 }
};
const KEY = { token: 'test-key', expiresAt: '2099-01-01T00:00:00+00:00', rider: 'Test R.' };
const LAP = {
  time: 4.0123, board: 'A board', setup: { front: 'havoc105', back: 'carve33', prop: 'fixed' },
  frames: Array.from({ length: 240 }, (_, i) => ({ time: 0.007 + i / 60, x: 100 + i / 6, y: 60, speedKmh: 36 }))
};

let asked = [];
let answers = {};
globalThis.fetch = async (url, { method = 'GET', headers = {}, body } = {}) => {
  const path = url.replace(/^.*\/sim\/v1/, '');
  const name = `${method} ${path}`;
  asked.push({ name, headers, body: body && JSON.parse(body) });
  if (name === 'GET /layouts' && !answers[name]) return Response.json({ data: [LAYOUT] });
  let answer = answers[name];
  if (Array.isArray(answer)) answer = answer.length > 1 ? answer.shift() : answer[0];
  if (!answer) throw new TypeError('offline');
  return Response.json(answer.body ?? {}, { status: answer.status ?? 200 });
};
const sent = () => asked.filter(a => a.name === 'POST /me/sim-laps');
const now = { wait: async () => {} };
beforeEach(() => { asked = []; answers = {}; store.clear(); });

test('the server only ever hears the hash of the secret until the code is redeemed', async () => {
  const { verifier, challenge } = await newSecret();
  assert.match(verifier, /^[\w-]{43,128}$/);
  assert.equal(challenge, createHash('sha256').update(verifier).digest('base64url'));
  answers['POST /auth/start'] = { body: { data: { code: 'K7Q-4MD', link: 'https://example.test/K7Q-4MD', expiresIn: 300 } } };
  const start = await startSignIn();
  assert.equal(start.code, 'K7Q-4MD');
  assert.deepEqual(Object.keys(asked[0].body), ['challenge']);
  assert.ok(!store.size, 'the secret is kept in memory only');
});

test('a link that is no web address is not shown', async () => {
  answers['POST /auth/start'] = { body: { data: { code: 'K7Q-4MD', link: 'javascript:alert(1)', expiresIn: 300 } } };
  await assert.rejects(startSignIn(now));
});

test('one hiccup while asking for a code does not show, two do', async () => {
  const good = { body: { data: { code: 'K7Q-4MD', link: 'https://example.test/K7Q-4MD', expiresIn: 300 } } };
  answers['POST /auth/start'] = [{ status: 503 }, good];
  assert.equal((await startSignIn(now)).code, 'K7Q-4MD');
  assert.equal(asked.length, 2);
  assert.notEqual(asked[0].body.challenge, asked[1].body.challenge);
  asked = [];
  delete answers['POST /auth/start'];   // no answer at all
  await assert.rejects(startSignIn(now));
  assert.equal(asked.length, 2);
});

test('waiting, signed in, and a code that ran out', async () => {
  const start = { code: 'K7Q-4MD', verifier: 'v' };
  answers['POST /auth/redeem'] = [{ status: 202, body: { data: { status: 'waiting' } } }, { status: 429 }, { body: { data: { status: 'signed-in', ...KEY } } }];
  assert.equal(await redeemSignIn(start), 'waiting');
  assert.equal(await redeemSignIn(start), 'waiting');
  assert.equal(keptKey(), null);
  assert.equal(await redeemSignIn(start), 'signed-in');
  assert.equal(keptKey().rider, 'Test R.');
  answers['POST /auth/redeem'] = { status: 404 };
  assert.equal(await redeemSignIn(start), 'over');
});

test('a key past its day is no key', () => {
  keepKey({ ...KEY, expiresAt: '2020-01-01T00:00:00+00:00' });
  assert.equal(keptKey(), null);
});

test('who is signed in, and signing out', async () => {
  keepKey(KEY);
  answers['GET /me'] = { body: { data: { rider: 'Test R.', simBest: { 'international-speedtrack': { time_ms: 24120, rank: 3 }, 'martis-track': null } } } };
  assert.deepEqual(await fetchMe(), {
    rider: 'Test R.', bests: [{ code: 'international-speedtrack', name: 'International Speedtrack', time: 24.12, rank: 3 }]
  });
  assert.equal(asked[0].headers.Authorization, 'Bearer test-key');
  answers['DELETE /me/key'] = { status: 204 };
  await signOut();
  assert.equal(keptKey(), null);
  assert.equal(asked.at(-1).headers.Authorization, 'Bearer test-key');
  keepKey(KEY);
  answers['GET /me'] = { status: 401 };
  assert.equal(await fetchMe(), null);
  assert.equal(keptKey(), null);
});

test('the country comes from the app, until the rider picks another', async () => {
  const me = data => { answers['GET /me'] = { body: { data: { rider: 'Test R.', ...data } } }; };
  assert.equal(riderCountry(), null, 'nobody is signed in');
  keepKey(KEY);
  me({ simBest: { a: null }, laps: { a: [] } });
  await fetchMe();
  assert.equal(riderCountry(), null, 'no lap says it');
  // The newest lap that has one, from the simulator or the water.
  me({
    simBest: { a: { time_ms: 24120, date: '2026-12-20', country: 'SE' }, b: null },
    laps: { a: [{ date: '2026-12-30', country: '' }, { date: '2026-12-28', country: 'FI' }, { date: '2026-06-01', country: 'NO' }] }
  });
  await fetchMe();
  assert.equal(riderCountry(), 'FI');
  me({});
  await fetchMe();
  assert.equal(riderCountry(), 'FI', 'kept while the app says nothing new');
  me({ country: 'EE', simBest: { a: { time_ms: 24120, date: '2026-12-20', country: 'SE' } } });
  await fetchMe();
  assert.equal(riderCountry(), 'EE', 'the profile itself wins, once the server sends it');
  pickCountry('se');
  await fetchMe();
  assert.equal(riderCountry(), 'SE');
  pickCountry('');
  assert.equal(riderCountry(), '', 'none on purpose');
  forgetKey();
  assert.equal(riderCountry(), null);
});

test('the course\u2019s metres go to the layout\u2019s and back', () => {
  const place = matchLayout(LAYOUT, track);
  const back = backwards(place);
  for (const p of [{ x: 0, y: 0 }, { x: 61.4, y: 33.5 }, { x: -20, y: 7 }]) {
    const q = back(place(p));
    assert.ok(Math.hypot(q.x - p.x, q.y - p.y) < 1e-6);
  }
});

test('the frames run from 0 to exactly the lap time, 20 a second', () => {
  const frames = lapFrames(LAP.frames, 4012);
  assert.equal(frames[0][0], 0);
  assert.equal(frames.at(-1)[0], 4.012);
  // The ends are run out to the line at the board's own pace.
  assert.ok(Math.abs(frames[0][1] - (100 - 0.07)) < 0.01);
  for (let i = 1; i < frames.length; i++) {
    const dt = frames[i][0] - frames[i - 1][0];
    assert.ok(dt > 0.005 && dt < 0.08, `${dt}`);
  }
  assert.ok(frames.length > 70 && frames.length < 90);
  assert.equal(frames[5][3], 90, 'east');
  assert.equal(frames[5][4], 36);
  assert.deepEqual(lapFrames([], 4012), []);
});

test('a very long lap still fits', () => {
  const long = Array.from({ length: 36000 }, (_, i) => ({ time: i / 60, x: i / 6, y: 0, speedKmh: 36 }));
  const frames = lapFrames(long, 600000);
  assert.ok(frames.length <= 6000);
  assert.equal(frames.at(-1)[0], 600);
});

test('a lap is sent with the layout\u2019s own version, and the answer said in words', async () => {
  keepKey(KEY);
  answers['POST /me/sim-laps'] = { status: 201, body: { data: { best: true, rank: 3 } } };
  assert.deepEqual(await sendLap({ ...track, draw() {} }, LAP, now), { ok: true, text: 'Saved. You are number 3 on the eFoil Racing board.' });
  const [{ body, headers }] = sent();
  assert.equal(headers.Authorization, 'Bearer test-key');
  assert.equal(body.layout, 'international-speedtrack');
  assert.equal(body.layout_version, 3);
  assert.equal(body.time_ms, 4012);
  assert.equal(body.setup, '105 Havoc \u00b7 33 Carve \u00b7 Fixed propeller');
  answers['POST /me/sim-laps'] = { status: 201, body: { data: { best: false, rank: 3 } } };
  answers['GET /me'] = { body: { data: { rider: 'Test R.', simBest: { 'international-speedtrack': { time_ms: 3980, rank: 3 } } } } };
  assert.equal((await sendLap(track, LAP, now)).text, 'Saved. Your best on the eFoil Racing board is still 3.980.');
});

test('a refused lap says why', async () => {
  keepKey(KEY);
  answers['POST /me/sim-laps'] = { status: 422, body: { message: 'No.', problems: ['Buoy 3 is passed on the wrong side.'] } };
  const { ok, text } = await sendLap(track, LAP, now);
  assert.equal(ok, false);
  assert.match(text, /Buoy 3 is passed on the wrong side\.$/);
  assert.equal(sent().length, 1);
});

test('nothing is sent signed out, or from a course the app doesn\u2019t know', async () => {
  assert.equal(await sendLap(track, LAP, now), null);
  keepKey(KEY);
  assert.equal(await sendLap(other, LAP, now), null);
  assert.equal(sent().length, 0);
});

test('a lost answer is asked for again as the same run', async () => {
  keepKey(KEY);
  answers['POST /me/sim-laps'] = [{ status: 503 }, { status: 201, body: { data: { best: true, rank: 1 } } }];
  assert.equal((await sendLap(track, LAP, now)).ok, true);
  assert.equal(sent().length, 2);
  assert.equal(sent()[0].body.run_id, sent()[1].body.run_id);
  delete answers['POST /me/sim-laps'];
  assert.match((await sendLap(track, LAP, now)).text, /not on it/);
});

test('a key that ran out keeps the lap until the rider is signed in again', async () => {
  keepKey(KEY);
  answers['POST /me/sim-laps'] = { status: 401 };
  assert.equal((await sendLap(track, LAP, now)).signIn, true);
  assert.equal(keptKey(), null);
  assert.ok(lapWaits());
  keepKey({ ...KEY, token: 'new-key' });
  answers['POST /me/sim-laps'] = { status: 201, body: { data: { best: true, rank: 2 } } };
  assert.match((await sendWaiting(now)).text, /number 2/);
  assert.equal(sent().at(-1).headers.Authorization, 'Bearer new-key');
  assert.ok(!lapWaits());
});

test('the setup is read back only when every part is ours', () => {
  assert.deepEqual(setupFromText(setupText(LAP.setup)), LAP.setup);
  assert.equal(setupFromText('200 Surf v2, 32 Glide, folding prop'), null);
  assert.equal(setupFromText(null), null);
});

test('the board, and a lap of it back on our course', async () => {
  const row = { ref: 'abc', rider: 'Piet V.', time_ms: 4012, date: '2026-12-29', country: 'NL', sim_board: 'A board', sim_setup: setupText(LAP.setup) };
  answers['GET /layouts/international-speedtrack/sim-laps'] = { body: { data: [row] } };
  const [lap] = await fetchSimBoard(track);
  assert.equal(lap.nickname, 'Piet V.');
  assert.equal(lap.kind, 'sim');
  assert.deepEqual(lap.setup, LAP.setup);
  const back = backwards(matchLayout(LAYOUT, track));
  answers['GET /sim-laps/abc'] = { body: { data: { ...row, frames: lapFrames(LAP.frames, 4012, back) } } };
  const { ghostData } = await fetchSimLap('abc', track);
  assert.ok(Math.abs(ghostData[0].x - 99.93) < 0.02 && Math.abs(ghostData[0].y - 60) < 0.02);
  assert.equal(ghostData.at(-1).time, 4.012);
  assert.equal(await fetchSimBoard(other), null);
});

forgetKey();

const REAL = { ref: 'aa11', rider: 'Test R.', time_ms: 27500, date: '2026-07-11', board: { brand: 'Lift Foils', model: 'L5 Pro' }, ghost: true };

test('the rider\u2019s own laps from the water are asked for with their key, and only on the app\u2019s courses', async () => {
  assert.deepEqual(await fetchOwnLaps(track), []);
  assert.equal(asked.length, 0, 'signed out, nothing is asked');
  keepKey(KEY);
  answers['GET /me'] = { body: { data: { rider: 'Test R.', laps: { 'international-speedtrack': [REAL], 'martis-track': [{ ...REAL, ref: 'bb22' }] } } } };
  assert.deepEqual(await fetchOwnLaps(other), []);
  const laps = await fetchOwnLaps(track);
  assert.deepEqual(laps.map(l => [l.id, l.kind, l.own, l.time]), [['app:aa11', 'real', true, 27.5]]);
  assert.equal(asked.at(-1).headers.Authorization, 'Bearer test-key');
  assert.deepEqual([...store.keys()], ['efoil_app_key'], 'the laps are not kept');
});

test('one of them comes with its ride, on our course', async () => {
  keepKey(KEY);
  const frames = Array.from({ length: 101 }, (_, i) => [i * 0.275, i / 2, 0, 90, 36]);
  answers['GET /me/laps/aa11'] = { body: { data: { ...REAL, frames } } };
  const lap = await fetchOwnLap('aa11', track);
  const at = matchLayout(LAYOUT, track)({ x: 0, y: 0 });
  assert.equal(lap.ghostData.at(-1).time, 27.5);
  assert.ok(Math.hypot(lap.ghostData[0].x - at.x, lap.ghostData[0].y - at.y) < 1e-6);
  assert.ok(asked.every(a => !a.name.startsWith('GET /laps/')), 'never asked for as a shared one');
});

test('a key that ran out is an error, not an empty list', async () => {
  keepKey(KEY);
  answers['GET /me'] = { status: 401 };
  await assert.rejects(fetchOwnLaps(track), err => err.status === 401);
  assert.equal(keptKey(), null);
});

test('a lap that is shared too stands once, and the rest are only the rider\u2019s', () => {
  const lap = id => ({ id });
  assert.deepEqual(withOwnLaps([lap('a'), lap('b')], [{ ...lap('b'), own: true }, { ...lap('c'), own: true }]),
    [{ id: 'a' }, { id: 'b', own: true }, { id: 'c', own: true, onlyYou: true }]);
});
