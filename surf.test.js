import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DROP_VERT, SURF_CREST_Q, SURF_FRAG, SURF_LIMITS, SURF_Q, SURF_SPOTS, surfTable, SURF_VERT, crestJitter, crestRough, placeSurf, lipSections, lipShut, surfAt, surfHeard, surfHeight, surfLandings, surfNext, surfShare, SURF_SET, surfLineup, surfOut, surfSea, surfSpotNear, surfStart, surfUsualM, surfWaves } from './surf.js';
import { CHASE_DEFAULTS, CHASE_SURF, surfChase } from './chaseCam.js';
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
        // A wave only just rising, a hand high, is shorter than these steps.
        if (hit && hit.waveM < 0.2 || last?.hit && last.hit.waveM < 0.2) { last = { hit }; continue; }
        if (last && !(hit && last.hit && Math.abs(hit.u - last.hit.u) < 5)) {
          assert.ok(Math.abs((hit ? hit.h : 0) - (last.hit ? last.hit.h : 0)) < 0.02, `a step at ${h} m`);
        }
        last = { hit };
      }
    }
  }
});

test('each lip lands once, then in heavy sections along the crest until the beach', () => {
  for (const h of [3, 30]) {
    const p = place(h);
    // Four whole waves: up to just before the fifth one's lip lands.
    const from = surfStart(p, 14);
    const span = surfStart(p, 18) - from;
    const all = surfLandings(p, from, from + span);
    const first = all.filter(l => l.part === 1);
    assert.equal(first.length, 4);
    const cut = [];
    for (let k = 0; k < 200; k++) cut.push(...surfLandings(p, from + span * k / 200, from + span * (k + 1) / 200));
    assert.equal(cut.length, all.length);
    for (const hit of all) {
      // On the water just in front of a wave that is there, where it throws there.
      const waves = surfWaves(p, hit.t);
      const on = surfAt(p, waves, hit.x, hit.y, {}, true);
      assert.ok(on && on.u > 0, `lands in front of its crest (${on && on.u})`);
      assert.ok(Math.abs(on.T - 0.87) < 0.25, `as the lip comes down there, not at ${on.T}`);
    }
  }
});

test('the crashes have no beat, and a small wave has few and fading ones', () => {
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const many = h => {
    const p = place(h);
    return Array.from({ length: 60 }, (_, i) => lipSections(p, i).slice(1));
  };
  const count = h => mean(many(h).map(l => l.length));
  assert.ok(count(1) < 1.5 && count(2) < 3.5 && count(1) < count(2) && count(2) < count(4) && count(4) < count(10));
  // Every one on a small wave is softer than the one before.
  for (const h of [1, 2, 3]) {
    for (const l of many(h)) l.forEach((x, k) => assert.ok(x.part < (k ? l[k - 1].part : 0.61), `${h} m`));
  }
  // Pauses of all lengths, from one crash to the next and from wave to wave.
  const spread = a => Math.sqrt(mean(a.map(v => (v - mean(a)) ** 2))) / mean(a);
  for (const h of [3, 30]) {
    const gaps = many(h).flatMap(l => l.slice(1).map((x, k) => x.t - l[k].t));
    assert.ok(spread(gaps) > 0.5 && Math.min(...gaps) >= 0.39, `${spread(gaps)}`);
  }
  const p = place(3);
  const waits = Array.from({ length: 60 }, (_, i) => surfStart(p, i + 1) - surfStart(p, i));
  assert.ok(spread(waits) > 0.08 && Math.abs(mean(waits) - p.everyS) < 0.3);
  for (const h of [1, 3, 10, 30]) {
    const q = place(h);
    for (let i = 0; i < 60; i++) assert.ok((surfStart(q, i + 1) - surfStart(q, i)) * q.speed > 17 * q.heightM, `${h} m waves overlap`);
  }
});

test('the roar starts when the lip lands, surges, and fizzles out at the beach', () => {
  for (const h of [3, 30]) {
    const p = place(h);
    const big = [38, 39].find(i => surfShare(i) === 1);
    const w0 = surfStart(p, big);
    // An ear that stays 3 heights in front of the wave, off to one side.
    const at = t => {
      const a = p.speed * t + 3 * h;
      return surfHeard(p, surfWaves(p, w0 + t).filter(w => w.i === big), p.x + (p.dx * a - p.dy * 20) * PPM, p.y + (p.dy * a + p.dx * 20) * PPM, 3).level;
    };
    assert.equal(at(0.8 * p.slow), 0);
    const mid = Array.from({ length: 120 }, (_, k) => at(3 * p.slow + k * 0.1));
    assert.ok(Math.max(...mid) > 0.4 && Math.max(...mid) > 1.1 * Math.min(...mid), 'it surges');
    const end = p.runM / p.speed;
    assert.ok(at(end + 0.8 * p.layS) < 0.4 * at(end - 0.5), 'and fizzles');
  }
});

test('it is loud in front of a breaking wave and quiet behind it', () => {
  for (const h of [3, 30]) {
    const p = place(h);
    const w = { i: 0, t: 5 * p.slow, h };
    const at = (off, eyeM = 2, waves = [w]) => {
      const a = p.speed * w.t + off;
      return surfHeard(p, waves, p.x + p.dx * a * PPM, p.y + p.dy * a * PPM, eyeM);
    };
    const front = at(4 * h);
    const back = at(-4 * h);
    assert.ok(front.dull < 0.01 && front.lee < 0.01);
    assert.ok(back.dull > 0.95 && back.lee > 0.8);
    assert.ok(back.level < front.level / 4);
    assert.ok(at(-30 * h, 2 * h).dull > 0.9, 'a chase camera far behind does not hear over it');
    assert.ok(at(-4 * h, 8 * h).dull < 0.01, 'from well above you do');
    assert.equal(at(-4 * h, 2, [{ ...w, t: -3 }]).level, 0, 'nothing breaks yet');
    // No jump as it passes over you.
    let last = at(-6 * h).level;
    for (let u = -6 * h; u < 6 * h; u += h / 50) {
      const now = at(u).level;
      assert.ok(Math.abs(now - last) < 0.06, `h ${h}: ${last} to ${now} at ${u}`);
      last = now;
    }
    const hit = surfLandings(p, 100, 100 + p.everyS)[0];
    const ear = off => lipShut(p, hit, hit.x + p.dx * off * PPM, hit.y + p.dy * off * PPM, 2);
    assert.ok(ear(3 * h) < 0.01 && ear(-6 * h) > 0.9);
  }
});

test('the light along an unbroken crest has no dark thread in it', () => {
  const t = surfTable();
  const thin = (k, q) => t[(k * SURF_Q + q) * 7 + 5];
  // The first second of the table, long before the lip throws.
  for (let k = 0; k < 10; k++) {
    for (let q = SURF_CREST_Q - 3; q < SURF_CREST_Q + 40; q++) {
      assert.ok(Math.abs(thin(k, q + 1) - thin(k, q)) < 0.05, `row ${q}: ${thin(k, q)} to ${thin(k, q + 1)}`);
    }
  }
});

test('nothing that runs on the clock is scaled by a height that changes', () => {
  // A wave keeps its full height to the end, while its own height dies down.
  const spot = SURF_SPOTS[0];
  const p = placeSurf(spot, { x: 0, y: 0 }, 4, 30);
  const end = p.runM / p.speed;
  const at = t => surfWaves(p, t).find(w => w.i === 0);
  const early = at(end * 0.5);
  const late = at(end + p.layS * 0.6);
  assert.equal(late.full, early.full);
  assert.ok(late.h < 0.6 * early.h);
  // The spray's lives are counted from the running time, so a life that
  // shrinks with the wave runs through them all at once (the flicker).
  const big = DROP_VERT.match(/float big = ([^;]+);/)[1];
  assert.ok(big.includes('u_surfFull') && !big.includes('u_surfWave'));
  assert.ok(DROP_VERT.match(/float life = ([^;]+);/)[1].endsWith('* big'));
  assert.match(SURF_FRAG, /float fall = 1\.25 \* u_surfFull \*/);
});

test('a peak crumbles down a long face, with no tube and no reef', () => {
  const s = SURF_SPOTS.find(v => v.shape === 'peak');
  assert.equal(s.reef, false);
  const p = placeSurf(s, { x: 0, y: 0 }, PPM);
  let high = 0;
  let foam = 0;
  for (let t = 0; t < 60; t += 0.5) {
    const waves = surfWaves(p, t);
    for (const w of waves) {
      for (let u = -60; u < 80; u += 4) {
        const a = p.speed * w.t + u;
        const hit = surfAt(p, waves, p.x + (p.dx * a - p.dy * w.off) * PPM, p.y + (p.dy * a + p.dx * w.off) * PPM, {});
        if (!hit) continue;
        assert.ok(Number.isFinite(hit.h) && !(hit.cover > 0));
        high = Math.max(high, hit.h);
        foam = Math.max(foam, hit.foam || 0);
      }
    }
  }
  assert.ok(high > 8 && high < 18, `${high} m`);
  assert.ok(foam > 0.8);
});

test('the peak wanders from wave to wave, the tube stays put', () => {
  const offs = s => {
    const p = placeSurf(s, { x: 0, y: 0 }, PPM);
    const seen = new Map();
    for (let t = 0; t < 300; t += 2) for (const w of surfWaves(p, t)) seen.set(w.i, w.off);
    return [...seen.values()];
  };
  const peak = offs(SURF_SPOTS.find(v => v.shape === 'peak'));
  assert.ok(Math.max(...peak) - Math.min(...peak) > 30);
  assert.ok(peak.every(o => Math.abs(o) <= 70));
  assert.ok(offs(SURF_SPOTS.find(v => v.shape === 'tube')).every(o => !o));
});

test('a ride starts behind the break: no wave of any size reaches it breaking', () => {
  for (const spot of SURF_SPOTS) for (const h of [1, 2, spot.heightM, 10, 30]) {
    const p = placeSurf(spot, { x: 0, y: 0 }, 4, h);
    const at = surfLineup(p);
    const rx = (at.x - p.x) / p.ppm;
    const ry = (at.y - p.y) / p.ppm;
    // Out to sea of where the lip first throws, but close enough to watch.
    assert.ok(rx * p.dx + ry * p.dy < 0);
    assert.ok(Math.hypot(rx, ry) < 10 * p.heightM + p.shiftM);
    // The peak is in the picture (within 35 degrees), and the look is in to the beach.
    const look = [Math.cos(at.heading), Math.sin(at.heading)];
    assert.ok(look[0] * p.dx + look[1] * p.dy > 0.3);
    assert.ok((-rx * look[0] - ry * look[1]) / Math.hypot(rx, ry) > Math.cos(35 * Math.PI / 180));
    let passed = 0;
    for (let t = 0; t < 1500; t += 0.25) {
      const hit = surfAt(p, surfWaves(p, t), at.x, at.y);
      if (!hit) continue;
      assert.equal(hit.foam, 0);
      if (Math.abs(hit.u) < hit.waveM) { passed++; assert.ok(hit.T < -3.5, `${spot.name} ${h} m: ${hit.T}`); }
    }
    assert.ok(passed > 20, 'waves still pass under the rider');
  }
});

test("the map dives to the start at each spot's usual height: 4 m at Peniche, 15 m at Nazaré", () => {
  const { tracks } = JSON.parse(readFileSync(new URL('surf-spots.json', import.meta.url), 'utf8'));
  assert.deepEqual(SURF_SPOTS.map(surfUsualM), [4, 15]);
  for (const { place, track } of tracks) {
    const spot = surfSpotNear(place.lat, place.lng);
    const at = surfLineup(placeSurf(spot, { x: 0, y: 0 }, 1, surfUsualM(spot)));
    const { x, y, headingDeg } = track.startPosition;
    assert.ok(Math.hypot(at.x - x, -at.y - y) < 0.2, `${track.name}: ${at.x} ${-at.y}`);
    assert.ok(Math.abs(-at.heading * 180 / Math.PI - headingDeg) < 1);
  }
});

test('the camera waits low at a surf spot, unless the rider set their own', () => {
  const at = surfChase(CHASE_DEFAULTS);
  assert.equal(at.slowHeightM, CHASE_SURF.slowHeightM);
  assert.equal(at.fastHeightM, CHASE_DEFAULTS.fastHeightM);
  const own = { ...CHASE_DEFAULTS, slowHeightM: 40 };
  assert.equal(surfChase(own), own);
});

test('waves come in sets: the first is the smallest, the third and fourth the biggest', () => {
  let thirds = 0;
  for (let set = -5; set < 45; set++) {
    const h = Array.from({ length: SURF_SET }, (_, k) => surfShare(set * SURF_SET + k));
    const wave = h.slice(0, 5);
    assert.equal(Math.min(...wave), wave[0]);
    assert.equal(Math.max(...wave), 1);
    assert.deepEqual([...wave].sort((a, b) => b - a).slice(0, 2).sort(), [wave[2], wave[3]].sort());
    assert.ok(h[5] < wave[0], 'and a lull after it');
    if (wave[2] === 1) thirds++;
  }
  assert.ok(thirds > 12 && thirds < 38);
});

test('the height shown grows as a wave comes in and shrinks as it runs out', () => {
  for (const spot of SURF_SPOTS) for (const m of [1, surfUsualM(spot), 30]) {
    const p = placeSurf(spot, { x: 0, y: 0 }, PPM, m);
    // The biggest wave of a set.
    const i = [2, 3].find(k => surfShare(k) === 1);
    const h = [];
    for (let t = -p.comeS + 0.5; t < p.runM / p.speed + p.layS; t += 0.25) {
      const w = surfWaves(p, surfStart(p, i) + t).find(v => v.i === i);
      if (w) h.push(surfHeight(p, w));
    }
    const top = h.indexOf(Math.max(...h));
    assert.ok(Math.abs(h[top] - m) < 0.06 * m, `${spot.name}: ${h[top]} of ${m} m`);
    assert.ok(h[0] < 0.2 * m && h.at(-1) < 0.2 * m);
    for (let k = 1; k < h.length; k++) {
      assert.ok(Math.abs(h[k] - h[k - 1]) < 0.12 * m, 'no jumps');
      if (k < top) assert.ok(h[k] >= h[k - 1] - 0.01 * m);
    }
  }
});

test('from the lineup there is always a next wave to announce', () => {
  for (const spot of SURF_SPOTS) for (const m of [1, surfUsualM(spot), 30]) {
    const p = placeSurf(spot, { x: 0, y: 0 }, PPM, m);
    const at = surfLineup(p);
    let last = -Infinity;
    for (let t = 0; t < 600; t += 0.5) {
      const w = surfNext(p, t, at.x, at.y);
      assert.ok(w.i === last || w.i === last + 1 || last === -Infinity, `${spot.name} ${m} m at ${t} s`);
      // Nothing already on the water is nearer.
      const hit = surfAt(p, surfWaves(p, t), at.x, at.y, {}, true);
      if (hit && hit.u > 0) assert.equal(hit.i, w.i);
      last = w.i;
    }
  }
});
