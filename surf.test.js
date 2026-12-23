import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SURF_LIMITS, SURF_SPOTS, placeSurf, surfAt, surfSpotNear, surfWaves } from './surf.js';
import { validateTrack } from './trackSchema.js';

const PPM = 4;
const spot = SURF_SPOTS[0];
const place = (h) => placeSurf(spot, { x: 0, y: 0 }, PPM, h);

// Walk a line across the wave, along the way it travels, s metres down the crest.
function across(p, waves, s, from = -40, to = 60, step = 0.25) {
  const w = waves.reduce((a, b) => (Math.abs(b.t - 6) < Math.abs(a.t - 6) ? b : a));
  const out = [];
  for (let u = from; u <= to; u += step) {
    const a = p.speed * w.t + u;
    const hit = surfAt(p, waves, p.x + (p.dx * a - p.dy * s) * PPM, p.y + (p.dy * a + p.dx * s) * PPM, {});
    if (hit) out.push({ ...hit });
  }
  return out;
}

const waveAt = (p, t) => { for (let k = 0; k < 400; k++) { const w = surfWaves(p, k * 0.1); if (w.some(v => Math.abs(v.t - t) < 0.06)) return w; } return null; };

test('the surf spot is found near Peniche and nowhere else', () => {
  assert.ok(surfSpotNear(spot.lat, spot.lng));
  assert.ok(!surfSpotNear(48.24, 11.55));
  assert.ok(!surfSpotNear(43.7776, 7.5084));
});

test('there is a tube where the lip has just landed, and none on the shoulder', () => {
  const p = place();
  const waves = waveAt(p, 6);
  assert.ok(waves);
  const inTube = across(p, waves, (6 - 1.6 * p.slow) * p.peel);
  assert.ok(inTube.some(h => h.cover > 0.8), 'covered under the lip');
  const shoulder = across(p, waves, (6 + 5 * p.slow) * p.peel);
  assert.ok(shoulder.length > 0);
  assert.ok(shoulder.every(h => !(h.cover > 0.05)), 'open face on the shoulder');
});

test('the open face has no steps in it', () => {
  const p = place();
  const waves = waveAt(p, 6);
  const line = across(p, waves, (6 + 5 * p.slow) * p.peel);
  for (let i = 1; i < line.length; i++) assert.ok(Math.abs(line[i].h - line[i - 1].h) < 0.5);
});

test('a bigger wave is higher and travels faster, within the limits', () => {
  const small = place(3);
  const big = place(8);
  assert.ok(big.speed > small.speed && big.slow > small.slow);
  const top = p => Math.max(...across(p, waveAt(p, 6), 6 * p.peel).map(h => h.waveM));
  assert.ok(top(big) > 2 * top(small));
  assert.equal(place(50).speed, place(SURF_LIMITS[1]).speed);
});

test('every surf spot has a place on the map that loads', () => {
  const lib = JSON.parse(readFileSync(new URL('./surf-spots.json', import.meta.url), 'utf8'));
  const venues = JSON.parse(readFileSync(new URL('./data/venues/index.json', import.meta.url), 'utf8')).venues;
  for (const t of lib.tracks) {
    assert.deepEqual(validateTrack(t.track).errors, []);
    assert.ok(surfSpotNear(t.place.lat, t.place.lng), `${t.name} has waves`);
    assert.ok(venues.some(v => Math.abs(v.lat - t.place.lat) < 0.01 && Math.abs(v.lng - t.place.lng) < 0.01), `${t.name} is baked`);
  }
});
