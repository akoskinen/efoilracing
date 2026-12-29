import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { NEAR_GRID, readTown } from './townFile.js';
import { frontCover, readFront } from './townFront.js';

const at = name => new URL(`data/venues/${name}`, import.meta.url);
const { venues } = JSON.parse(readFileSync(at('index.json'), 'utf8'));
const load = name => { const b = readFileSync(at(name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };

test('a filmed seafront is all there, on land and light enough for a phone', () => {
  const with_ = venues.filter(v => v.front);
  assert.ok(with_.length > 0);
  for (const v of with_) {
    const f = readFront(load(`${v.id}-front.bin`));
    assert.equal(f.parts.length, v.front);
    let triangles = 0;
    f.parts.forEach((p, i) => {
      const n = p.pos.length / 3;
      triangles += p.index.length / 3;
      assert.ok(p.index.every(k => k < n));
      for (let k = 0; k < p.pos.length; k += 3) {
        assert.ok(Math.abs(p.pos[k]) < 640 && Math.abs(p.pos[k + 1]) < 640 && p.pos[k + 2] > -8 && p.pos[k + 2] < 130);
      }
      // The big picture, and a small one for touch screens.
      assert.ok(existsSync(at(`${v.id}-front-${i + 1}.jpg`)) && existsSync(at(`${v.id}-front-${i + 1}s.jpg`)));
    });
    assert.ok(triangles < 160000, `${triangles} triangles`);
  }
});

test('the painted houses go where the film stands, and only there', () => {
  const v = venues.find(v => v.front);
  const { buildings } = readTown(new Int16Array(load(`${v.id}-town.bin`)));
  const cover = frontCover(readFront(load(`${v.id}-front.bin`)), NEAR_GRID);
  const gone = buildings.filter(b => cover.most(b.ring));
  assert.ok(gone.length > 60 && gone.length < 0.2 * buildings.length, `${gone.length} houses`);
  assert.equal(cover.at(120, 60), false); // the course itself
});
