import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BROAD, CYPRESS, PALM, packTrees, readTrees, treeMesh } from './townTrees.js';

const some = [
  { kind: PALM, x: 12.3, y: -40, base: 3.1, tall: 9.5, radius: 2.2 },
  { kind: CYPRESS, x: -200, y: 300.5, base: 60, tall: 14, radius: 1.5 },
  { kind: BROAD, x: 0, y: 0, base: 2, tall: 8, radius: 3.4 }
];

test('trees survive being packed and read', () => {
  assert.deepEqual(readTrees(packTrees(some)), some);
});

test('a tree stands on its foot and is as tall and wide as the scan says', () => {
  for (const t of some) {
    for (const far of [100, 900]) {
      const m = treeMesh([t], () => far);
      let [low, top, out] = [Infinity, -Infinity, 0];
      for (let i = 0; i < m.pos.length; i += 3) {
        low = Math.min(low, m.pos[i + 2]);
        top = Math.max(top, m.pos[i + 2]);
        out = Math.max(out, Math.hypot(m.pos[i] - t.x, m.pos[i + 1] - t.y));
      }
      assert.ok(Math.abs(top - (t.base + t.tall)) < 0.16 * t.tall, `kind ${t.kind} top ${top}`);
      assert.ok(low > t.base - 1 && low < t.base + 0.3 * t.tall, `kind ${t.kind} foot ${low}`);
      assert.ok(out < t.radius * 1.5 + 0.5, `kind ${t.kind} reaches ${out}`);
      assert.equal(m.way.length / 4, m.pos.length / 3);
      assert.ok(m.index.every(i => i < m.pos.length / 3));
    }
  }
});

test('every venue that has trees has the file, and not too many for a phone', () => {
  const { venues } = JSON.parse(readFileSync(new URL('data/venues/index.json', import.meta.url), 'utf8'));
  for (const v of venues.filter(v => v.trees)) {
    const b = readFileSync(new URL(`data/venues/${v.id}-trees.bin`, import.meta.url));
    const trees = readTrees(new Int16Array(b.buffer, b.byteOffset, b.length / 2));
    assert.ok(trees.length > 100);
    assert.ok(trees.every(t => t.tall > 2 && t.tall < 40 && t.radius > 0.5 && t.base > 0));
    const m = treeMesh(trees, ({ x, y }) => Math.hypot(x - 150, y - 60));
    assert.ok(m.index.length / 3 < 300000, `${m.index.length / 3} triangles`);
  }
});
