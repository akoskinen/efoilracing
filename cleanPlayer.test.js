import test from 'node:test';
import assert from 'node:assert/strict';
import { startClean } from './cleanPlayer.js';

const player = () => {
  const log = [];
  let src = 'http://x/music.mp3';
  return { log, load: () => log.push('load'), get src() { return src; }, set src(v) { src = v; log.push(v); } };
};
const settle = () => new Promise(r => setTimeout(r, 0));

test('a track is emptied before every start but its first, from one download', async t => {
  let asked = 0;
  t.mock.method(globalThis, 'fetch', async () => { asked++; return new Response('music'); });
  t.mock.method(URL, 'createObjectURL', () => 'blob:copy');
  const audio = player();
  startClean(audio);
  assert.deepEqual(audio.log, [], 'nothing to empty yet');
  await settle();
  startClean(audio);
  startClean(audio);
  assert.deepEqual(audio.log, ['blob:copy', 'load']);
  assert.equal(asked, 1);
});

test('without the copy the track is loaded again, and the copy asked for again', async t => {
  let asked = 0;
  t.mock.method(globalThis, 'fetch', async () => { asked++; throw new Error('offline'); });
  const audio = player();
  startClean(audio);
  startClean(audio);
  assert.deepEqual(audio.log, ['load'], 'the copy is still on its way');
  assert.equal(asked, 1);
  await settle();
  startClean(audio);
  assert.deepEqual(audio.log, ['load', 'load']);
  assert.equal(asked, 2);
});
