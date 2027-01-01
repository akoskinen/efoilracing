import test from 'node:test';
import assert from 'node:assert/strict';
import { WING_SIZES, wingCut, wingTip } from './foilShapes.js';
import { BUBBLES_MAX, VEILS, VEIL_N, breachForce, createBubbles } from './bubbles.js';
import { LENS_M, createLensLine, lensRise } from './underwater.js';

const MAST_M = 0.85;
const leaned = (deg, pitch = 0) => ({ out: Math.sin(deg * Math.PI / 180), up: Math.cos(deg * Math.PI / 180), ahead: Math.sin(pitch) });

test('a leaned wing is cut where it meets the surface, not under its tip', () => {
  const rise = leaned(55);
  const depth = MAST_M - 0.69;
  const cut = wingCut('havoc105', rise, depth);
  const tip = wingTip('havoc105');
  assert.ok(Math.abs(cut.outM * rise.out + cut.upM * rise.up - depth) < 0.001);
  assert.ok(cut.outM < tip.halfM - 0.1, `${cut.outM}`);
  assert.ok(cut.tipM > 0.05 && cut.tipM < 0.15, `${cut.tipM}`);
  // And ahead of the mast, from the trailing edge to the leading one.
  assert.ok(cut.trailM > 0.05 && cut.leadM > cut.trailM + 0.05 && cut.leadM <= 0.25);
});

test('the higher it flies the further in it is cut, and low or level it is not cut at all', () => {
  const at = h => wingCut('havoc105', leaned(55), MAST_M - h);
  assert.equal(at(0.5), null);
  assert.equal(wingCut('havoc105', leaned(0), MAST_M - 0.7), null);
  assert.ok(at(0.72).outM < at(0.66).outM);
  for (const id of ['havoc105', 'surf100', 'lcx72', 'vario90', 'high120']) {
    assert.ok(WING_SIZES[id] && wingCut(id, leaned(55), MAST_M - 0.7), id);
  }
});

const room = () => ({ pos: new Float32Array(BUBBLES_MAX * 3), size: new Float32Array(BUBBLES_MAX), alpha: new Float32Array(BUBBLES_MAX) });
function ridden(breach, until = 5) {
  const air = createBubbles();
  for (let i = 0; i <= 60 * 5; i++) {
    const t = i / 60;
    const x = 13 * t;
    air.step(t, [[x, -0.3, -0.35, 0, 0.35], [x, 0.3, -0.35, 0, 0.35], [x, 0, 0, 0, 0]], [0, 0, 0], null,
      breach && t <= until ? { at: [x + 0.1, 0.11, 0, breachForce(13, 0.1), 0], down: [0, -0.1, -0.15] } : null);
  }
  return air;
}

test('a breach leaves air in the water from the cut on, all of it under the surface', () => {
  const out = room();
  assert.equal(ridden(false).fill(out, 5, [0, 0, 0]), 0);
  const n = ridden(true).fill(out, 5, [0, 0, 0]);
  assert.ok(n > 800 && n <= BUBBLES_MAX, `${n}`);
  let near = 0;
  for (let i = 0; i < n; i++) {
    assert.ok(out.pos[i * 3 + 2] <= 0.001 && out.pos[i * 3 + 2] > -1.5);
    assert.ok(out.pos[i * 3] < 65.1 + 1);
    if (Math.abs(out.pos[i * 3] - 65.1) < 1.5) near++;
  }
  assert.ok(near > 80, `${near} right behind the wing`);
});

test('once the wing is under again nothing new comes, and the old air stays behind', () => {
  const air = ridden(true, 3);
  const out = room();
  const n = air.fill(out, 5, [0, 0, 0]);
  assert.ok(n > 100);
  for (let i = 0; i < n; i++) assert.ok(out.pos[i * 3] < 13 * 3 + 1.5, `${out.pos[i * 3]}`);
  const veil = { pos: new Float32Array(VEILS * VEIL_N * 3), tan: new Float32Array(VEILS * VEIL_N * 3), look: new Float32Array(VEILS * VEIL_N * 4) };
  assert.equal(air.veils(veil, 5, [0, 0, 0]), true);
  for (let i = (VEILS - 1) * VEIL_N; i < VEILS * VEIL_N; i++) {
    if (veil.look[i * 4 + 1] > 0.02) assert.ok(veil.pos[i * 3] < 13 * 3 + 1.5);
  }
});

test('the waterline on the lens undulates a little, moves on with the clock and stands still with it', () => {
  const line = createLensLine();
  line.step(0.016, { ms: 10 });
  const shape = () => Array.from({ length: 60 }, (_, i) => lensRise(line.waves, i / 60 - 0.5));
  const a = shape();
  assert.ok(Math.max(...a) - Math.min(...a) > 0.003 && Math.max(...a.map(Math.abs)) < 0.01);
  line.step(0, { ms: 10 });
  assert.deepEqual(shape(), a);
  line.step(0.016, { ms: 12 });
  const moved = shape().map((v, i) => Math.abs(v - a[i]));
  assert.ok(Math.max(...moved) > 0 && Math.max(...moved) < 0.002, 'it drifts, it does not flicker');
  line.step(0.016, { depth: LENS_M });
  assert.ok(shape().every(v => v === 0));
});
