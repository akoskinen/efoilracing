import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkWriteToken, deleteLapsAsking, putCatalogueTrack, removeCatalogueTrack, putTrackLibrary, fetchTrackLibrary, LIBRARY_KEY, CLOUD_URL, writeToken
} from './cloud.js';

// A stand-in for the track board in cloudflare/worker.js.
function fakeBoard({ failKey = null, status = 200 } = {}) {
  const rows = new Map();
  const puts = [];
  globalThis.fetch = async (url, opts = {}) => {
    const path = String(url).slice(CLOUD_URL.length);
    const key = decodeURIComponent(path.replace('/tracks/', ''));
    if ((opts.method || 'GET') === 'PUT') {
      if (status !== 200 || key === failKey) return new Response('{}', { status: status === 200 ? 500 : status });
      puts.push(key);
      rows.set(key, JSON.parse(opts.body));
      return new Response('{"ok":true}');
    }
    if (!rows.has(key)) return new Response('{"error":"not found"}', { status: 404 });
    return new Response(JSON.stringify({ key, track: rows.get(key) }));
  };
  return { rows, puts };
}

const course = id => ({ id, name: 'Course ' + id, track: { name: id, buoys: [] } });

test('a published library writes every course, then the list last', async () => {
  const board = fakeBoard();
  const seen = [];
  const res = await putTrackLibrary([course('a1'), course('b2'), course('c3')], { exportedAt: 'x' },
    (done, total) => seen.push(`${done}/${total}`));
  assert.equal(res.count, 3);
  assert.equal(board.puts.at(-1), LIBRARY_KEY);
  assert.deepEqual(board.rows.get(LIBRARY_KEY).ids, ['a1', 'b2', 'c3']);
  assert.deepEqual(seen.at(-1), '3/3');

  const lib = await fetchTrackLibrary();
  assert.deepEqual(lib.tracks.map(t => t.id), ['a1', 'b2', 'c3']);
  assert.equal(lib.exportedAt, 'x');
});

test('a failed course leaves the old list in place', async () => {
  const board = fakeBoard();
  await putTrackLibrary([course('a1')]);
  const failing = fakeBoard({ failKey: 'b2' });
  failing.rows.set(LIBRARY_KEY, board.rows.get(LIBRARY_KEY));
  await assert.rejects(putTrackLibrary([course('a1'), course('b2')]));
  assert.deepEqual(failing.rows.get(LIBRARY_KEY).ids, ['a1']);
});

test('a rejected token reports 401', async () => {
  fakeBoard({ status: 401 });
  await assert.rejects(putTrackLibrary([course('a1')]), err => err.status === 401);
});

test('a board with no library gives null, so the bundled file is used', async () => {
  fakeBoard();
  assert.equal(await fetchTrackLibrary(), null);
});

test('courses without a usable id are refused before anything is sent', async () => {
  const board = fakeBoard();
  await assert.rejects(putTrackLibrary([course('a1'), { name: 'x', track: {} }]));
  assert.equal(board.puts.length, 0);
});

// A stand-in for DELETE /laps that takes only the token 'right'.
function fakeLaps(ids, { broken = false } = {}) {
  const kept = new Map();
  globalThis.localStorage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: k => kept.delete(k) };
  const laps = new Set(ids);
  globalThis.fetch = async (url, opts) => {
    if (broken) throw new TypeError('Failed to fetch');
    if (opts.headers.authorization !== 'Bearer right') return new Response('{}', { status: 401 });
    const asked = JSON.parse(opts.body).ids;
    if (asked.length > 100) return new Response('{}', { status: 400 });
    asked.forEach(id => laps.delete(id));
    return new Response('{"ok":true}');
  };
  return laps;
}

test('deleting a lap asks for the write token, again if it was wrong, and keeps the right one', async t => {
  t.after(() => { delete globalThis.localStorage; });
  const laps = fakeLaps(['a', 'b']);
  const answers = ['wrong', ' right '];
  const asked = [];
  assert.equal(await deleteLapsAsking(['a'], text => { asked.push(text); return answers.shift(); }), 'ok');
  assert.deepEqual([...laps], ['b']);
  assert.equal(asked.length, 2);
  assert.notEqual(asked[0], asked[1]);
  assert.equal(writeToken(), 'right');
  // The next one does not ask.
  assert.equal(await deleteLapsAsking(['b'], () => assert.fail('asked')), 'ok');
  assert.equal(laps.size, 0);
});

test('no token or no connection deletes nothing', async t => {
  t.after(() => { delete globalThis.localStorage; });
  const laps = fakeLaps(['a']);
  assert.equal(await deleteLapsAsking(['a'], () => null), 'cancelled');
  assert.equal(laps.size, 1);
  fakeLaps(['a'], { broken: true });
  assert.equal(await deleteLapsAsking(['a'], () => 'right'), 'failed');
  assert.equal(writeToken(), 'right');
});

test('more laps than the board takes at once go in parts', async t => {
  t.after(() => { delete globalThis.localStorage; });
  const ids = Array.from({ length: 230 }, (_, i) => 'lap' + i);
  const laps = fakeLaps(ids);
  assert.equal(await deleteLapsAsking(ids, () => 'right'), 'ok');
  assert.equal(laps.size, 0);
});

test('the first change to the catalogue puts all of it on the board, later ones only the course', async () => {
  const board = fakeBoard();
  const shipped = [course('a1'), course('b2')];
  await putCatalogueTrack({ ...course('b2'), name: 'New name' }, shipped);
  assert.deepEqual(board.rows.get(LIBRARY_KEY).ids, ['a1', 'b2']);
  assert.equal(board.rows.get('b2').name, 'New name');

  board.puts.length = 0;
  await putCatalogueTrack({ ...course('a1'), name: 'Other' }, shipped);
  assert.deepEqual(board.puts, ['a1']);

  await putCatalogueTrack(course('c3'), shipped);
  assert.deepEqual(board.rows.get(LIBRARY_KEY).ids, ['a1', 'b2', 'c3']);

  await removeCatalogueTrack('a1', shipped);
  assert.deepEqual((await fetchTrackLibrary()).tracks.map(t => t.id), ['b2', 'c3']);
});

test('the last course cannot be removed, or everyone would get the old list back', async () => {
  const board = fakeBoard();
  await putTrackLibrary([course('a1')]);
  await assert.rejects(removeCatalogueTrack('a1', []));
  assert.deepEqual(board.rows.get(LIBRARY_KEY).ids, ['a1']);
});

test('the board says whether a password is right', async () => {
  const answers = [[401, 'refused'], [400, 'ok'], [503, 'offline']];
  for (const [status, said] of answers) {
    globalThis.fetch = async () => new Response('{}', { status });
    assert.equal(await checkWriteToken('some-token'), said);
  }
  globalThis.fetch = async () => { throw new Error('no network'); };
  assert.equal(await checkWriteToken('some-token'), 'offline');
  assert.equal(await checkWriteToken(''), 'refused');
});
