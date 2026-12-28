import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addTurn, createHistory, deleteBuoy, deleteSelection, deleteTurn, setBuoyType } from './trackEdit.js';

const course = (visits = [0, 1, 2]) => ({
  buoys: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }],
  visits: visits.map(buoy => ({ buoy, side: 'right' }))
});
const xs = t => t.buoys.map(b => b.x);
const order = t => t.visits.map(v => v.buoy);

test('deleting a buoy picked on the map takes every turn round it', () => {
  const t = course([0, 1, 2, 1]);
  assert.equal(deleteSelection(t, { kind: 'visit', index: 1, onMap: true }), true);
  assert.deepEqual(xs(t), [0, 20]);
  assert.deepEqual(order(t), [0, 1]);
});

test('deleting a turn in the list keeps a buoy another turn rounds', () => {
  const t = course([0, 1, 2, 1]);
  deleteSelection(t, { kind: 'visit', index: 1 });
  assert.deepEqual(xs(t), [0, 10, 20]);
  assert.deepEqual(order(t), [0, 2, 1]);
  // The last turn round it takes the buoy along, so no duplicate stays behind.
  deleteTurn(t, 2);
  assert.deepEqual(xs(t), [0, 20]);
  assert.deepEqual(order(t), [0, 1]);
});

test('deleting what is not there changes nothing', () => {
  const t = course();
  const before = JSON.stringify(t);
  assert.equal(deleteSelection(t, null), false);
  assert.equal(deleteSelection(t, { kind: 'visit', index: 9 }), false);
  assert.equal(deleteBuoy(t, 9), false);
  assert.equal(JSON.stringify(t), before);
});

test('a buoy turned into a marker leaves the course order, and comes back selected', () => {
  const t = course();
  assert.deepEqual(setBuoyType(t, 1, 'marker'), { kind: 'buoy', index: 1 });
  assert.deepEqual(order(t), [0, 2]);
  const sel = setBuoyType(t, 1, 'turn');
  assert.equal(t.visits[sel.index].buoy, 1);
  assert.equal(t.buoys[1].type, 'turn');
});

test('a turn is added where asked, never outside the list', () => {
  const t = course();
  assert.deepEqual(addTurn(t, 2, 1, 'left'), { kind: 'visit', index: 1 });
  assert.deepEqual(order(t), [0, 2, 1, 2]);
  assert.equal(addTurn(t, 0, 99).index, 4);
});

test('undo and redo step through changes only', () => {
  const h = createHistory(3);
  h.start('a', 1);
  assert.equal(h.undo(), null);
  assert.equal(h.note('a', 2), false);
  assert.equal(h.canUndo, false);
  h.note('b'); h.note('c');
  assert.equal(h.undo().state, 'b');
  assert.deepEqual(h.undo(), { state: 'a', tag: 2 });
  assert.equal(h.redo().state, 'b');
  h.note('d');
  assert.equal(h.canRedo, false);
  for (const s of 'efgh') h.note(s);
  let last;
  for (let s = h.undo(); s; s = h.undo()) last = s;
  assert.equal(last.state, 'e');
});
