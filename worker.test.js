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
