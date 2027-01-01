import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { normalizeLap } from './cloud.js';
import { setupCode, STANDARD_SETUP } from './foilSetup.js';

const read = name => fs.readFileSync(new URL('./cloudflare/' + name, import.meta.url), 'utf8');
// cloudflare/ has no package.json saying it is a module, so load it as text.
const { default: worker } = await import('data:text/javascript,' + encodeURIComponent(read('worker.js')));

// D1 as far as the worker uses it, on a database made by `sql`.
function board(...sql) {
  const db = new DatabaseSync(':memory:');
  for (const s of sql) db.exec(s);
  const prepare = text => {
    let args = [];
    const st = db.prepare(text);
    return {
      bind(...a) { args = a; return this; },
      all: async () => ({ results: st.all(...args) }),
      first: async () => st.get(...args) || null,
      run: async () => ({ meta: st.run(...args) })
    };
  };
  const ask = async (path, body) => {
    const res = await worker.fetch(new Request('https://board' + path, body && { method: 'POST', body: JSON.stringify(body) }), { DB: { prepare } });
    return { status: res.status, ...(await res.json()) };
  };
  return { db, ask };
}

const lap = {
  id: 'lap-00000001', trackKey: 'munich', nickname: 'Test', time: 61.5, distance: 700, date: '2026-12-26T10:00:00Z', kind: 'sim',
  brand: 'Lift Foils', board: "Lift5 Laird 5'2", topKmh: 48, country: 'FI', setup: 'lcx72/glide36/folding', colour: 'white',
  ghostData: [{ time: 0, x: 0, y: 0 }, { time: 1, x: 1, y: 0 }]
};

for (const [name, sql] of [
  ['a new board', [read('schema.sql')]],
  // The live one has had the first change already.
  ['the live board after the change', [read('schema.sql').replace(',\n  setup TEXT,\n  colour TEXT', ''), read('migrate-2026-12-26-lap-setup.sql')]]
]) test(`${name} keeps a lap's setup, in the list and with its ghost`, async () => {
  const { ask } = board(...sql);
  assert.equal((await ask('/laps', lap)).ok, true);
  const { laps } = await ask('/laps?track=munich');
  assert.equal(laps.length, 1);
  assert.deepEqual(normalizeLap(laps[0]).setup, { front: 'lcx72', back: 'glide36', prop: 'folding' });
  const full = normalizeLap((await ask('/laps/lap-00000001')).lap);
  assert.equal(setupCode(full.setup), lap.setup);
  assert.equal(normalizeLap(laps[0]).colour, 'white');
  assert.equal(full.colour, 'white');
  assert.equal(full.country, 'FI');
  assert.equal(full.topKmh, 48);
  assert.equal(full.ghostData.length, 2);
});

test('a lap without a setup, or with nonsense for one, is kept without', async () => {
  const { ask } = board(read('schema.sql'));
  await ask('/laps', { ...lap, setup: undefined });
  await ask('/laps', { ...lap, id: 'lap-00000002', setup: '<b>/x/y' });
  await ask('/laps', { ...lap, id: 'lap-00000003', setup: { front: 'lcx72' } });
  const { laps } = await ask('/laps?track=munich');
  assert.deepEqual(laps.map(l => l.setup), ['', '', '']);
  await ask('/laps', { ...lap, id: 'lap-00000004', colour: 'x"onload' });
  const odd = (await ask('/laps/lap-00000004')).lap;
  assert.equal(odd.colour, '');
  assert.equal(normalizeLap({ ...odd, colour: 'purple' }).colour, null);
});

test('laps saved before the change stay, without a setup', () => {
  const { db } = board(read('schema.sql').replace(',\n  setup TEXT,\n  colour TEXT', ''),
    `INSERT INTO laps (id, track_key, nickname, time_s, ridden_at, kind, brand, board) VALUES ('old-000001', 'munich', 'Old', 60, 'x', 'sim', 'a', 'b')`,
    read('migrate-2026-12-26-lap-setup.sql'));
  assert.equal(db.prepare('SELECT setup FROM laps').get().setup, null);
});

test('a lap says what it was ridden on, or nothing, never a guess', () => {
  const setup = extra => normalizeLap({ ...lap, ...extra }).setup;
  assert.deepEqual(setup({ setup: STANDARD_SETUP }), STANDARD_SETUP);
  assert.equal(setup({ setup: undefined }), null);
  assert.equal(setup({ setup: 'newwing/carve33/fixed' }), null);
  assert.equal(setup({ setup: { front: 'lcx72' } }), null);
  // Saved on the device and read back.
  assert.deepEqual(normalizeLap(JSON.parse(JSON.stringify(normalizeLap(lap)))).setup, setup());
});

// ── Guests, signed-in riders and what is kept ──

const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
let nr = 0;
const ride = (ask, nickname, time, extra) => ask('/laps', { ...lap, id: `ride-${String(++nr).padStart(6, '0')}`, nickname, time, date: new Date(Date.now() - 60000 + nr * 10).toISOString(), guest: A, ...extra });
const names = laps => laps.map(l => `${l.nickname} ${l.time}`);
const fresh = () => board(read('schema.sql'));

test('the first guest keeps the name, the next ones get a number', async () => {
  const { ask } = fresh();
  assert.equal((await ride(ask, 'Superman', 30)).nickname, 'Superman');
  assert.deepEqual(await ask('/names', { name: ' superman', guest: B }), { status: 200, name: 'superman 2', taken: true });
  assert.deepEqual(await ask('/names', { name: 'Superman', guest: A }), { status: 200, name: 'Superman', taken: false });
  assert.equal((await ride(ask, 'Superman', 31, { guest: B })).nickname, 'Superman 2');
  // Again, and under the number too, it is still theirs.
  assert.equal((await ride(ask, 'Superman', 29, { guest: B })).nickname, 'Superman 2');
  assert.equal((await ride(ask, 'superman 2', 28, { guest: 'c'.repeat(32) })).nickname, 'superman 3');
  // Asking takes nothing.
  assert.equal((await ask('/names', { name: 'Lois', guest: B })).name, 'Lois');
  assert.equal((await ask('/names', { name: 'Lois', guest: A })).name, 'Lois');
});

test('a long name is cut to make room for its number', async () => {
  const { ask } = fresh();
  const long = 'Abcdefghij Klmnopqrst Uv';
  assert.equal(long.length, 24);
  for (const [i, guest] of ['1', '2', '3'].entries()) {
    const { nickname } = await ride(ask, long, 30, { guest: guest.repeat(32) });
    assert.equal(nickname, i ? `Abcdefghij Klmnopqrst ${i + 1}` : long);
  }
});

test('the name of a signed-in rider is theirs, whoever had it', async () => {
  const { ask } = fresh();
  await ride(ask, 'Piet V.', 30);
  const signed = await ride(ask, 'Piet V.', 27, { verified: true, guest: undefined });
  assert.equal(signed.nickname, 'Piet V.');
  assert.equal((await ride(ask, 'Piet V.', 26)).nickname, 'Piet V. 2');
  const { laps } = await ask('/laps?track=munich&verified=1');
  assert.deepEqual(names(laps), ['Piet V. 27']);
  assert.equal(laps[0].verified, true);
});

test('a guest\u2019s faster lap takes the place of the slower ones, other riders\u2019 stay', async () => {
  const { ask, db } = fresh();
  for (const t of [33, 31, 32, 30]) await ride(ask, 'Superman', t);
  // The newest counts again once the faster one is over a week old.
  await ride(ask, 'Superman', 35);
  await ride(ask, 'Lois', 34);
  await ride(ask, 'Superman', 36, { trackKey: 'menton' });
  for (const t of [33, 31, 32, 30]) await ride(ask, 'Piet V.', t, { verified: true });
  const kept = name => db.prepare('SELECT time_s FROM laps WHERE nickname = ? ORDER BY time_s').all(name).map(r => r.time_s);
  assert.deepEqual(kept('Superman'), [30, 35, 36]);
  assert.deepEqual(kept('Lois'), [34]);
  assert.deepEqual(kept('Piet V.'), [30, 31, 32, 33]);
});

test('after a week only the fastest of each season is left, and what is in a shared replay', async () => {
  const { ask, db } = fresh();
  const put = (id, time, date, more = '') => db.exec(`INSERT INTO laps (id, track_key, nickname, name_key, time_s, ridden_at, kind, brand, board, rider_id, verified, shared)
    VALUES ('${id}', 'munich', 'Superman', 'superman', ${time}, '${date}', 'sim', 'a', 'b', (SELECT owner FROM names WHERE key = 'superman'), 0, 0)`);
  await ride(ask, 'Superman', 40);
  put('best-of-2025', 29, '2025-06-01T10:00:00Z');
  put('slow-of-2025', 31, '2025-06-02T10:00:00Z');
  put('sent-of-2025', 32, '2025-06-03T10:00:00Z');
  db.exec(`INSERT INTO laps (id, track_key, nickname, name_key, time_s, ridden_at, kind, brand, board) VALUES ('from-before', 'munich', 'Superman', 'superman', 50, '2025-06-04T10:00:00Z', 'sim', 'a', 'b')`);
  assert.equal((await ask('/laps/keep', { ids: ['sent-of-2025'] })).ok, true);
  await ride(ask, 'Superman', 45);
  const left = db.prepare('SELECT id FROM laps ORDER BY time_s').all().map(r => r.id);
  // The one from before guests had names is never touched.
  assert.deepEqual(left.filter(id => !id.startsWith('ride-')), ['best-of-2025', 'sent-of-2025', 'from-before']);
  assert.equal(left.length, 5);
});

test('a page from before this saves as it did, and nothing of it is cleared away', async () => {
  const { ask, db } = fresh();
  for (const t of [33, 31, 32, 30]) await ride(ask, 'Superman', t, { guest: undefined });
  await ride(ask, 'Superman', 29);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM laps').get().n, 5);
});

test('one rider can\u2019t fill the list', async () => {
  const { ask } = fresh();
  for (let t = 20; t < 32; t++) await ride(ask, 'Piet V.', t, { verified: true });
  await ride(ask, 'Lois', 40);
  assert.deepEqual(names((await ask('/laps?track=munich&most=2')).laps), ['Piet V. 20', 'Piet V. 21', 'Lois 40']);
  assert.equal((await ask('/laps?track=munich')).laps.length, 13);
});

test('the same lap sent twice is one lap, under the name it got', async () => {
  const { ask, db } = fresh();
  await ride(ask, 'Superman', 30);
  const again = { ...lap, nickname: 'Superman', guest: B };
  assert.equal((await ask('/laps', again)).nickname, 'Superman 2');
  assert.equal((await ask('/laps', again)).nickname, 'Superman 2');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM laps').get().n, 2);
});

test('nobody learns a guest\u2019s number, and a clock that runs ahead is put right', async () => {
  const { ask, db } = fresh();
  await ride(ask, 'Superman', 30, { date: '2099-01-01T00:00:00Z' });
  const { laps } = await ask('/laps?track=munich');
  assert.ok(Date.parse(laps[0].date) <= Date.now());
  assert.ok(!JSON.stringify(laps).includes('rider'.concat('_id')) && !('riderId' in laps[0]));
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM names').all()).includes(A));
});

test('the live board takes the change, and every lap on it stays as it was', async () => {
  const before = read('schema.sql')
    .replace(/,\n  name_key TEXT[\s\S]*?DEFAULT 0\n\)/, '\n)').replace(/,\n  shared[^\n]*/, '')
    .replace(/CREATE TABLE IF NOT EXISTS names[\s\S]*?\);/, '').replace(/CREATE INDEX[^\n]*name_key\);/, '');
  const { db, ask } = board(before,
    `INSERT INTO laps (id, track_key, nickname, time_s, ridden_at, kind, brand, board) VALUES ('old-000001', 'munich', ' Antti ', 60, '2026-12-01T10:00:00Z', 'sim', 'a', 'b')`);
  assert.ok(!db.prepare('PRAGMA table_info(laps)').all().some(c => c.name === 'name_key'));
  const was = { ...db.prepare('SELECT * FROM laps').get() };
  db.exec(read('migrate-2027-01-01-riders.sql'));
  assert.deepEqual({ ...db.prepare('SELECT * FROM laps').get() }, { ...was, name_key: 'antti', rider_id: null, verified: 0, shared: 0 });
  await ride(ask, 'Antti', 59);
  assert.equal((await ask('/laps?track=munich')).laps.length, 2);
});
