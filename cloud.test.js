import { test } from 'node:test';
import assert from 'node:assert/strict';
import { putTrackLibrary, fetchTrackLibrary, LIBRARY_KEY, CLOUD_URL } from './cloud.js';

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
