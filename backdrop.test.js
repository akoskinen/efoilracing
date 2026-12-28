import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { takePicture } from './backdrop.js';

const layer = (width, height) => ({ width, height });
function target() {
  const drawn = [];
  return { drawn, getContext: () => ({ fillRect() {}, drawImage: l => drawn.push(l) }) };
}

test('the backdrop is a small copy of every layer, the lowest first', () => {
  const [ground, city, game] = [layer(1600, 1000), layer(1600, 1000), layer(800, 500)];
  const t = target();
  assert.equal(takePicture(t, [ground, city, game]), true);
  assert.deepEqual([t.width, t.height], [200, 125]);
  assert.deepEqual(t.drawn, [ground, city, game]);
});

test('no picture from a canvas without a size, and an empty layer is left out', () => {
  assert.equal(takePicture(target(), [layer(0, 0)]), false);
  const t = target();
  const game = layer(800, 500);
  assert.equal(takePicture(t, [layer(0, 0), game]), true);
  assert.deepEqual(t.drawn, [game]);
});

test('a finger can scroll the leaderboard: the page does not cancel its drags', () => {
  const engine = fs.readFileSync(new URL('./engine.js', import.meta.url), 'utf8');
  const guard = engine.match(/addEventListener\('touchmove', \(e\) => \{\s*if \(.*closest\('([^']+)'\)\) return;/);
  assert.ok(guard);
  assert.ok(guard[1].split(/,\s*/).includes('.lb-scroll'));
});
