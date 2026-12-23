import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SURF_LIMITS, SURF_SPOTS, SURF_VERT, crestJitter, crestRough, placeSurf, surfAt, surfLandings, surfOut, surfSea, surfSpotNear, surfWaves } from './surf.js';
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

test('a giant wave breaks further out, comes less often and keeps clear of the next', () => {
  const usual = place();
  assert.equal(surfOut(spot).m, 0);
  assert.deepEqual(surfSea(spot), spot.swell);
  let last = usual;
  for (const h of [5, 8, 15, 30]) {
    const p = place(h);
    assert.ok(surfOut(spot, h).m > 0 && p.runM > last.runM && p.everyS > last.everyS);
    // It is gone where the usual one is, before the beach.
    assert.ok(Math.abs(p.runM + p.layS * p.speed - surfOut(spot, h).m - (usual.runM + usual.layS * usual.speed)) < 0.01);
    // A section reaches 9 heights back and 8 ahead.
    assert.ok(p.everyS * p.speed > 17 * p.heightM, `${h} m waves overlap`);
    // The lip still peels one way.
    for (let s = 0; s < 300; s += 2) {
      const T = x => -x / p.peel / p.slow + crestJitter(x, 1, { i: 3 }, p.slow);
      assert.ok(T(s + 2) < T(s) + 0.02, `${h} m at ${s}`);
    }
    last = p;
  }
  const sea = surfSea(spot, 30);
  assert.ok(sea.heightM < 5 && sea.periodS > 12);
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

test('the crest is lumpy, but no cliff, and does not flicker', () => {
  const p = place();
  const waves = waveAt(p, 6);
  const tops = [];
  for (let s = 45; s <= 65; s += 0.5) tops.push(Math.max(...across(p, waves, s, -3, 3, 0.1).map(h => h.h)));
  assert.ok(Math.max(...tops) - Math.min(...tops) > 0.15, 'uneven');
  for (let i = 1; i < tops.length; i++) assert.ok(Math.abs(tops[i] - tops[i - 1]) < 0.25, `step at ${i}`);
  for (let s = 0; s < 150; s += 0.7) {
    const now = crestRough(s, 1, { i: 3, t: 6 }, 1);
    assert.ok(Math.abs(now) <= 1.05);
    assert.ok(Math.abs(crestRough(s, 1, { i: 3, t: 6 + 1 / 60 }, 1) - now) < 0.03);
    // The lip still peels one way: no place throws before the one inside it.
    const T = x => -x / 5.5 + crestJitter(x, 1, { i: 3 }, 1);
    assert.ok(T(s + 0.7) < T(s) + 0.02);
  }
});

test('the crest drawn is the crest ridden: the same sums in both', () => {
  const src = readFileSync(new URL('./surf.js', import.meta.url), 'utf8');
  const js = src.slice(src.indexOf('export function crestRough'), src.indexOf('const ROUGH'));
  const nums = text => (text.match(/\d+\.\d+/g) || []).map(Number);
  const gl = SURF_VERT.slice(SURF_VERT.indexOf('float crestRough'), SURF_VERT.indexOf('float surfHeight'));
  // The wave's own number reaches the shader ready-made, as u_surfSeed.
  const seed = [1.37, 6.2832];
  for (const v of nums(js)) if (!seed.includes(v)) assert.ok(nums(gl).includes(v), `${v} is missing in the shader`);
});

test('a wing under the surface does not feel the lumps on the crest', () => {
  const p = place();
  const waves = waveAt(p, 6);
  const w = waves.reduce((a, b) => (Math.abs(b.t - 6) < Math.abs(a.t - 6) ? b : a));
  const jolt = deep => {
    const h = [];
    for (let s = 45; s <= 70; s += 0.25) {
      const a = p.speed * w.t - s * s / 1400 + 0.3;
      h.push(surfAt(p, waves, p.x + (p.dx * a - p.dy * s) * PPM, p.y + (p.dy * a + p.dx * s) * PPM, {}, deep).h);
    }
    let sum = 0;
    for (let i = 1; i < h.length - 1; i++) sum += Math.abs(h[i + 1] - 2 * h[i] + h[i - 1]);
    return sum;
  };
  assert.ok(jolt(true) < jolt(false) / 4, `${jolt(true)} against ${jolt(false)}`);
});

test('the water runs out level behind a wave and ahead of the next, however high', () => {
  for (const h of [3.2, 12, 30]) {
    const p = place(h);
    for (let time = 500; time < 500 + p.everyS; time += 1.7) {
      const waves = surfWaves(p, time);
      let last = null;
      for (let a = -900; a < p.runM; a += 0.5) {
        const hit = surfAt(p, waves, p.x + (p.dx * a - p.dy * 60) * PPM, p.y + (p.dy * a + p.dx * 60) * PPM, {}, true);
        // Where one wave's water ends and the open sea or the next one begins.
        if (last && !(hit && last.hit && Math.abs(hit.u - last.hit.u) < 5)) {
          assert.ok(Math.abs((hit ? hit.h : 0) - (last.hit ? last.hit.h : 0)) < 0.02, `a step at ${h} m`);
        }
        last = { hit };
      }
    }
  }
});

test('each lip lands once, however the time is cut up, at the front of the wave', () => {
  for (const h of [3, 30]) {
    const p = place(h);
    const all = surfLandings(p, 100, 100 + p.everyS * 4);
    assert.equal(all.length, 4);
    const cut = [];
    for (let t = 100; t < 100 + p.everyS * 4 - 1e-6; t += p.everyS / 50) cut.push(...surfLandings(p, t, t + p.everyS / 50));
    assert.equal(cut.length, 4);
    for (const hit of all) {
      const w = surfWaves(p, hit.t).find(v => Math.abs(v.h - hit.h) < 1e-6);
      const ahead = ((hit.x - p.x) * p.dx + (hit.y - p.y) * p.dy) / PPM - p.speed * w.t;
      assert.ok(ahead > h * 0.8 && ahead < h * 1.6, `${ahead} m ahead of a ${h} m crest`);
    }
  }
});
