// Which list of shared courses the sim starts with: the board's, or the bundled file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickLibrary } from './trackSchema.js';

const BOARD = { tracks: ['board'] };
const FILE = { tracks: ['file'] };
const after = (ms, value) => new Promise((ok, no) => setTimeout(() => value instanceof Error ? no(value) : ok(value), ms));
const pick = async (board, file) => {
  let asked = 0;
  const { source } = await pickLibrary(board, () => { asked++; return file(); }, { askMs: 30, useMs: 60 });
  return { source, asked };
};
const warn = console.warn;
test.before(() => { console.warn = () => {}; });
test.after(() => { console.warn = warn; });

test('a quick board is used, and the file is never fetched', async () => {
  assert.deepEqual(await pick(after(5, BOARD), () => after(5, FILE)), { source: 'cloud', asked: 0 });
});

test('the board has until the second mark, even with the file already there', async () => {
  assert.deepEqual(await pick(after(45, BOARD), () => after(1, FILE)), { source: 'cloud', asked: 1 });
});

test('a board that hangs gives way to the file', async () => {
  assert.equal((await pick(new Promise(() => {}), () => after(5, FILE))).source, 'bundled');
});

test('a late board still wins over a file that is later', async () => {
  assert.equal((await pick(after(90, BOARD), () => after(300, FILE))).source, 'cloud');
});

test('a board that fails or has no list hands over at once', async () => {
  for (const board of [after(1, new Error('down')), after(1, null), after(1, { tracks: [] })]) {
    const t = performance.now();
    assert.equal((await pick(board, () => after(1, FILE))).source, 'bundled');
    assert.ok(performance.now() - t < 28);
  }
});

test('a missing file does not spoil a late board', async () => {
  assert.equal((await pick(after(90, BOARD), () => after(1, new Error('404')))).source, 'cloud');
});

test('with neither there is an error', async () => {
  await assert.rejects(pick(after(50, new Error('down')), () => after(1, new Error('404'))), /404/);
});
