import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WORLD_PX_PER_M, courseTransform, haversineMeters, latLngToWorldPx, metersToLatLng } from './trackSchema.js';

const library = JSON.parse(readFileSync(new URL('./efoil-tracks-2026.json', import.meta.url)));
const courses = Object.values(library.tracks || library).map(t => ({ ...(t.track || t), name: t.name }));

test('a metre is as long on every course, in every direction, as the board is drawn', () => {
  assert.ok(courses.length > 10);
  for (const c of courses) {
    const at = c.startPosition;
    const t = courseTransform(c.geo, at);
    const world = (x, y) => {
      const ll = metersToLatLng(c.geo, x, y);
      const w = latLngToWorldPx(ll.lat, ll.lng, t.zoom);
      return { ll, x: w.x * t.scale + t.offsetX, y: w.y * t.scale + t.offsetY };
    };
    const zero = world(at.x, at.y);
    assert.ok(Math.hypot(zero.x, zero.y) < 1e-3, c.name);
    for (const [dx, dy] of [[200, 0], [0, 200], [-300, 300]]) {
      const p = world(at.x + dx, at.y + dy);
      const px = Math.hypot(p.x - zero.x, p.y - zero.y);
      // Course metres, and metres measured on the globe.
      assert.ok(Math.abs(px / Math.hypot(dx, dy) / WORLD_PX_PER_M - 1) < 0.004, `${c.name} ${px}`);
      assert.ok(Math.abs(px / haversineMeters(zero.ll, p.ll) / WORLD_PX_PER_M - 1) < 0.004, c.name);
    }
  }
});

test('the game has no second scale', () => {
  const engine = readFileSync(new URL('./engine.js', import.meta.url), 'utf8');
  const body = engine.match(/function pixelsPerMeter\(\) \{[\s\S]*?\n\}/)[0];
  assert.match(body, /if \(geoCanvasTransform\) return WORLD_PX_PER_M;/);
});
