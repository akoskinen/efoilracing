import assert from 'node:assert/strict';
import test from 'node:test';
import { BACK_WINGS, cleanSetup, FRONT_WINGS, glideDecel, glideM, partAfter, PARTS, rideBars, setupRide, STANDARD_SETUP } from './foilSetup.js';
import { backWingShape, fixedChord, fixedPropShape, frontWingShape, WING_SIZES, wingTip } from './foilShapes.js';
import { bladeCover, PROP } from './propeller.js';
import { RIDE_TUNING } from './rideHeight.js';
import { BOARD_LIFT_KMH, STANDARD_TUNE } from './riders.js';

test('the standard setup rides exactly as every board did before', () => {
  const r = setupRide(STANDARD_SETUP);
  assert.deepEqual(r.tune, STANDARD_TUNE);
  assert.deepEqual(r.height, RIDE_TUNING);
  assert.equal(r.liftKmh, BOARD_LIFT_KMH);
  assert.equal(r.coast, 1);
  assert.deepEqual(setupRide(undefined), r);
});

test('without power the fixed propeller glides 14 m from 30 km/h, the folding one 50', () => {
  const far = more => glideM(setupRide({ ...STANDARD_SETUP, ...more }));
  assert.ok(Math.abs(far({}) - 14) < 0.5, far({}));
  assert.ok(Math.abs(far({ prop: 'folding' }) - 50) < 1, far({ prop: 'folding' }));
  assert.ok(far({ prop: 'folding', front: 'vario90' }) > far({ prop: 'folding' }));
  // It always slows, in the air and on the water, and stops.
  for (const prop of ['fixed', 'folding']) for (const foil of [0, 0.5, 1]) for (const ms of [0, 1, 4, 14]) {
    assert.ok(glideDecel(ms, foil, setupRide({ prop })) > 0.2);
  }
});

test('a smaller back wing is twitchier, a bigger one steadier with more drag', () => {
  const by = id => setupRide({ ...STANDARD_SETUP, back: id });
  assert.ok(by('glide25').steady < by('carve33').steady && by('carve33').steady < by('glide36').steady && by('glide36').steady < by('surf38').steady);
  assert.ok(by('flo21x').steady < by('glide25').steady && by('flo21x').tune.topKmh > by('glide25').tune.topKmh);
  assert.ok(by('glide25').tune.topKmh > by('surf38').tune.topKmh);
  assert.ok(by('glide25').height.kickUpMs > by('surf38').height.kickUpMs);
});

test('no setup is lost off the end of a bar, and each choice changes the ride', () => {
  const seen = new Set();
  for (const f of FRONT_WINGS) for (const b of BACK_WINGS) for (const p of PARTS.prop) {
    const setup = { front: f.id, back: b.id, prop: p.id };
    for (const line of rideBars(setup)) assert.ok(line.share > 0.05 && line.share < 0.97, `${f.name} ${b.name} ${p.name} ${line.name} ${line.share}`);
    seen.add(JSON.stringify(setupRide(setup)));
  }
  assert.equal(seen.size, 60);
});

test('the 120 High Aspect glides farthest and flies earliest, for some top speed', () => {
  const by = (front, prop = 'folding') => setupRide({ ...STANDARD_SETUP, front, prop });
  for (const { id } of FRONT_WINGS) {
    if (id === 'high120') continue;
    assert.ok(glideM(by('high120')) > glideM(by(id)) && by('high120').liftKmh < by(id).liftKmh, id);
    assert.ok(by('high120').tune.topKmh < by(id).tune.topKmh, id);
  }
});

test('unknown parts become the standard ones, and stepping goes round', () => {
  assert.deepEqual(cleanSetup(null), STANDARD_SETUP);
  assert.deepEqual(cleanSetup({ front: 'lcx72', back: 'gone' }), { ...STANDARD_SETUP, front: 'lcx72' });
  assert.equal(partAfter('front', 'high120', 1).id, 'havoc105');
  assert.equal(partAfter('back', 'flo21x', -1).id, 'surf38');
});

// How much a closed skin holds, and that no point or normal is broken.
function volume({ pos, nor, index }) {
  assert.ok([...pos, ...nor].every(Number.isFinite));
  let v = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => pos.subarray(index[i + k] * 3, index[i + k] * 3 + 3));
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return v;
}
const span = (pos, k) => { let [a, b] = [9, -9]; for (let i = k; i < pos.length; i += 3) { a = Math.min(a, pos[i]); b = Math.max(b, pos[i]); } return [a, b]; };

test('every wing is a solid of its real span, its front edge the foremost point', () => {
  for (const { id } of FRONT_WINGS) {
    const s = frontWingShape(id);
    assert.ok(volume(s) > 0, id);
    const [left, right] = span(s.pos, 0);
    assert.ok(Math.abs((right - left) * 50 - WING_SIZES[id].span) < 0.5, id);
    assert.ok(Math.abs(span(s.pos, 2)[1] - 0.5) < 0.004, id);
    assert.ok(Math.abs(wingTip(id).halfM * 2 - WING_SIZES[id].span / 100) < 1e-9);
  }
  for (const { id } of BACK_WINGS) {
    const s = backWingShape(id);
    assert.ok(volume(s) > 0, id);
    // Behind the propeller's circle or well under it.
    assert.ok(span(s.pos, 1)[1] < PROP.y - PROP.radius, id);
  }
});

for (const id of ['flow31', 'carve33']) test(`the ${id} has its winglets up`, () => {
  const { pos } = backWingShape(id);
  const half = WING_SIZES[id].span / 100;   // model units
  let [tip, mid] = [-9, -9];
  for (let i = 0; i < pos.length; i += 3) {
    if (Math.abs(pos[i]) > half * 0.92) tip = Math.max(tip, pos[i + 1]);
    else if (Math.abs(pos[i]) > half * 0.2 && Math.abs(pos[i]) < half * 0.4) mid = Math.max(mid, pos[i + 1]);
  }
  assert.ok(tip - mid > 0.02, `tip ${tip}, wing ${mid}`);
});

test('the fixed propeller fills its circle, and three blades blur a third of the way round', () => {
  const s = fixedPropShape();
  assert.ok(volume(s) > volume(fixedPropShape(false)));
  let far = 0;
  for (let i = 0; i < s.pos.length; i += 3) far = Math.max(far, Math.hypot(s.pos[i] - PROP.x, s.pos[i + 1] - PROP.y));
  assert.ok(Math.abs(far - PROP.radius) < 0.003);
  assert.ok(fixedChord(0.6) > fixedChord(0.3) && fixedChord(1) < 0.01);
  const third = 2 * Math.PI / 3;
  assert.equal(bladeCover(0, 0, 0, 0.2, 3), 1);
  assert.equal(bladeCover(third, 0, 0, 0.2, 3), 1);
  assert.equal(bladeCover(third / 2, 0, 0, 0.2, 3), 0);
  assert.ok(Math.abs(bladeCover(1, 0, third * 50, 0.2, 3) - 0.4 / third) < 1e-9);
});
