import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { BOARD_COLOURS, colourAfter, colourById, loadBoardState, saveBoardState } from './boards.js';
import { STANDARD_SETUP } from './foilSetup.js';
import { TABS, turnView, VIEW, zoomView } from './boardSetup.js';

const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };

test('Blue Java is the standard, and the other colours have a picture', () => {
  assert.equal(BOARD_COLOURS[0].id, 'blue');
  assert.equal(BOARD_COLOURS[0].skin, null);
  for (const c of BOARD_COLOURS.slice(1)) {
    const file = new URL('assets/board/' + c.skin, import.meta.url);
    assert.ok(existsSync(file), c.skin);
    // The same size as the one in the model, or the logos land beside their places.
    const jpg = readFileSync(file);
    let i = 2;
    while (jpg[i + 1] !== 0xc0 && jpg[i + 1] !== 0xc2) i += 2 + jpg.readUInt16BE(i + 2);
    assert.deepEqual([jpg.readUInt16BE(i + 7), jpg.readUInt16BE(i + 5)], [1400, 1700]);
  }
});

test('stepping goes round all colours both ways', () => {
  assert.equal(colourAfter('blue', 1).id, 'white');
  assert.equal(colourAfter('hex', 1).id, 'blue');
  assert.equal(colourAfter('blue', -1).id, 'hex');
});

test('a player who had one of the old boards gets Blue Java and keeps the ghost name setting', () => {
  store.clear();
  assert.deepEqual(loadBoardState(), { colour: 'blue', setup: STANDARD_SETUP, showLabel: true });
  store.set('efoil_rider_v1', JSON.stringify({ id: 'manel', showLabel: false, tunes: { manel: { topKmh: 70 } } }));
  assert.deepEqual(loadBoardState(), { colour: 'blue', setup: STANDARD_SETUP, showLabel: false });
  const setup = { front: 'lcx72', back: 'glide36', prop: 'folding' };
  saveBoardState({ colour: 'hex', setup, showLabel: true });
  assert.deepEqual(loadBoardState(), { colour: 'hex', setup, showLabel: true });
  store.set('efoil_board_v1', '{broken');
  assert.equal(loadBoardState().colour, 'blue');
  assert.equal(colourById('gone').id, 'blue');
});

test('the board can be seen from under and above, and closer, within limits', () => {
  const v = { ...VIEW };
  turnView(v, 0, 5000);
  assert.ok(v.tilt > 1.3 && v.tilt < Math.PI / 2);
  turnView(v, 0, -9000);
  assert.ok(v.tilt < -1.3 && v.tilt > -Math.PI / 2);
  for (let i = 0; i < 50; i++) zoomView(v, 1.2);
  assert.ok(v.near < 4);
  for (let i = 0; i < 90; i++) zoomView(v, 0.8);
  assert.ok(v.near > 0.5);
});

test('each part that can be chosen has its own look', () => {
  assert.deepEqual(TABS.map(t => t.id), ['board', 'front', 'back', 'prop']);
});
