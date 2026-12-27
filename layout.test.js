import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { layoutKey, layoutOrigin, coursePlaceLabel } from './trackSchema.js';

const library = JSON.parse(readFileSync(new URL('./efoil-tracks-2026.json', import.meta.url))).tracks;
const byName = name => library.find(t => t.name === name).track;
const clone = t => JSON.parse(JSON.stringify(t));

test('copies of a layout at different places share a key', () => {
  const heathrow = layoutKey(byName('Race Days 2026 - Heathrow'));
  assert.ok(heathrow);
  assert.equal(layoutKey(byName('Race Days 2026 - Martinchel')), heathrow);
  assert.equal(layoutKey(byName('Race Days 2026 - Template')), heathrow);
});

test('the default rounding equals the same rounding written out', () => {
  assert.equal(
    layoutKey(byName('Official Speedtrack - Tuorinniemi')),
    layoutKey(byName('Official Speedtrack - Valkenburgse meer'))
  );
});

test('a different rounding order is a different layout', () => {
  const base = byName('Official Speedtrack - Martinchel');
  const other = clone(base);
  other.visits.reverse();
  other.visits[0].side = 'left';
  assert.notEqual(layoutKey(other), layoutKey(base));
});

test('every Official Speedtrack is one layout', () => {
  const keys = ['Martinchel', 'Tuorinniemi', 'Valkenburgse meer', 'Empuria Brava Lake']
    .map(place => layoutKey(byName(`Official Speedtrack - ${place}`)));
  assert.equal(new Set(keys).size, 1);
});

test('place, rotation, start position and racing lines do not change the layout', () => {
  const base = byName('Race Days 2026 - Heathrow');
  const t = clone(base);
  t.geo = { origin: { lat: 10, lng: 20 }, rotationDeg: 90 };
  t.startPosition = { x: 0, y: 0, headingDeg: 0 };
  t.racingLines = [];
  t.name = 'Elsewhere';
  assert.equal(layoutKey(t), layoutKey(base));
});

test('moving the whole course keeps the layout, moving one buoy does not', () => {
  const base = byName('Race Days 2026 - Heathrow');
  const moved = clone(base);
  for (const b of moved.buoys) { b.x += 37; b.y -= 12; }
  const s = moved.gate.start;
  s.x1 += 37; s.x2 += 37; s.y1 -= 12; s.y2 -= 12;
  if (moved.gate.finish) {
    const f = moved.gate.finish;
    f.x1 += 37; f.x2 += 37; f.y1 -= 12; f.y2 -= 12;
  }
  assert.equal(layoutKey(moved), layoutKey(base));
  assert.deepEqual(layoutOrigin(moved), { x: layoutOrigin(base).x + 37, y: layoutOrigin(base).y - 12 });

  const nudged = clone(base);
  nudged.buoys[nudged.visits ? nudged.visits[0].buoy : 0].x += 5;
  assert.notEqual(layoutKey(nudged), layoutKey(base));
});

test('a course without turn buoys has no layout', () => {
  assert.equal(layoutKey({ buoys: [] }), null);
  assert.equal(layoutKey(null), null);
});

test('the place is the part after the last dash', () => {
  assert.equal(coursePlaceLabel('Race Days 2026 - Heathrow'), 'Heathrow');
  assert.equal(coursePlaceLabel('Bodrum Race 2026'), 'Bodrum Race 2026');
  assert.equal(coursePlaceLabel('Belgium GP - Technical Reversed'), 'Technical Reversed');
});
