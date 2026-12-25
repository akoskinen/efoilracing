import test from 'node:test';
import assert from 'node:assert/strict';
import { SUN_UNDER, beamStep, tintLift, waterFog } from './underwater.js';
import { BUBBLES_MAX, TRAIL_S, createBubbles, mastAir, tipAir, stray } from './bubbles.js';
import { SURF_UNDER_VERT, SURF_VERT, SURF_SPOTS, placeSurf, surfAt, surfDepth, surfStart, surfWaves } from './surf.js';
import { climbTo, makeCamera } from './chaseCam.js';
import { underHz } from './waterSound.js';

const near = (a, b, e, why) => assert.ok(Math.abs(a - b) < e, `${why || ''} ${a} is not ${b}`);

/** A place on a wave `T` seconds after it breaks, `u` wave heights in front of its crest. */
function onWave(T, spot = SURF_SPOTS[0], h = 4) {
  const p = placeSurf(spot, { x: 0, y: 0 }, 1, h);
  const s = 20 * p.slow;
  const t = surfStart(p, 3) + T * p.slow + s / p.peel;
  const waves = surfWaves(p, t);
  const w = waves.find(v => v.i === 3);
  const at = u => {
    const a = p.speed * w.t - s * s / (1400 * p.wide) + u;
    return [p.x + p.dx * a - p.dy * s, p.y + p.dy * a + p.dx * s];
  };
  return { p, waves, at };
}

test('depth in a wave is wet below its face, dry above it, and nothing far off', () => {
  for (const spot of SURF_SPOTS) for (const T of [-3, -0.5]) {
    const { p, waves, at } = onWave(T, spot);
    let seen = 0;
    for (let u = -6; u < 6; u += 0.5) {
      const [x, y] = at(u);
      const top = surfAt(p, waves, x, y, {}, true)?.h;
      const under = surfDepth(p, waves, x, y, (top || 0) - 1);
      const over = surfDepth(p, waves, x, y, (top || 0) + 1);
      if (!under || top == null) continue;
      seen++;
      assert.ok(under.depth > 0 && under.depth <= 1.05, `${spot.name} T ${T} u ${u}: ${under.depth}`);
      assert.ok(over.depth < 0 && over.depth >= -1.05, `${spot.name} T ${T} u ${u}: ${over.depth}`);
      near(under.up, 1, 0.35, `${spot.name} water overhead`);
      near(Math.hypot(...under.n), 1, 1e-6);
    }
    assert.ok(seen > 5, `${seen}`);
    assert.equal(surfDepth(p, waves, p.x + 1e6, p.y, -1), null);
  }
});

test('the inside of the tube is air, and the way out of the wall points into it', () => {
  const { p, waves, at } = onWave(1.2);
  let dry = 0;
  let wall = null;
  for (let u = -2; u < 6; u += 0.1) {
    const d = surfDepth(p, waves, ...at(u), 1.2);
    if (!d) continue;
    if (d.depth < 0) dry++;
    else if (!dry) wall = d;
  }
  assert.ok(dry > 3, 'a hole through the wave');
  assert.ok(wall.n[0] * p.dx + wall.n[1] * p.dy > 0.3, 'out of the wall is toward the beach');
});

test('the camera can look up from an eye of its own', () => {
  const cam = makeCamera({ lx: 0, ly: 0, scale: 1, pitch: 2, bearing: 0, viewW: 800, viewH: 600, distance: 50, eye: { x: -3, y: 4, z: -6 } });
  assert.deepEqual([cam.eyeX, cam.eyeY, cam.eyeZ], [-3, 4, -6]);
  assert.ok(cam.cp < 0, 'over the horizon');
});

test('under water the sun stands higher than in the air', () => {
  near(Math.hypot(...SUN_UNDER), 1, 1e-9);
  assert.ok(SUN_UNDER[2] > 0.75);
  const [down, up] = [waterFog(null, -1), waterFog(null, 1)];
  down.forEach((v, i) => assert.ok(v < up[i]));
  assert.deepEqual(tintLift(null), [1, 1, 1]);
});

test('a wing tip draws air at speed, most of it near the surface', () => {
  assert.equal(tipAir(12, -0.1), 0, 'none out of the water');
  assert.equal(tipAir(2, 0.4), 0, 'none when slow');
  assert.ok(tipAir(12, 0.1) > 1.8 * tipAir(12, 0.6));
  assert.ok(mastAir(12, 50) > mastAir(12, 0) && mastAir(1, 0) === 0);
});

test('a trail starts at the wing, opens behind it and stays under the surface', () => {
  const b = createBubbles();
  const out = { pos: new Float32Array(BUBBLES_MAX * 3), size: new Float32Array(BUBBLES_MAX), alpha: new Float32Array(BUBBLES_MAX) };
  let t = 5;
  let x = 0;
  for (let i = 0; i < 240; i++) {
    t += 1 / 60;
    x += 12 / 60;
    b.step(t, [[x, -0.2, -0.4, 1, 0.4], [x, 0.2, -0.4, 1, 0.4], [x, 0, 0, 1, 0]]);
  }
  const n = b.fill(out, t, [x, 0, 0]);
  assert.ok(n > 500 && n <= BUBBLES_MAX, `${n}`);
  let first = -9;
  const wide = [0, 0];
  for (let i = 0; i < n; i++) {
    const [px, py, pz] = out.pos.slice(i * 3, i * 3 + 3);
    assert.ok(pz <= 0.001, `${pz} m`);
    assert.ok(px < 0.4 && px > -12 * TRAIL_S - 1, `${px}`);
    assert.ok(out.alpha[i] >= 0 && out.alpha[i] <= 1 && out.size[i] > 0);
    if (py > 0.1) {
      first = Math.max(first, px);
      if (px > -1) wide[0] = Math.max(wide[0], Math.abs(py - 0.2));
      if (px < -10) wide[1] = Math.max(wide[1], Math.abs(py - 0.2));
    }
  }
  assert.ok(first > -0.3, `starts ${first} m behind`);
  assert.ok(wide[1] > wide[0], `${wide}`);
  // Somewhere else a new one starts, and the old one stays where it was. Nothing
  // is drawn in between.
  b.step(t + 0.02, [[x + 500, 0, 0, 1, 1], [x + 500, 0, 0, 1, 1], [x + 500, 0, 0, 1, 0]]);
  const m = b.fill(out, t + 0.02, [x, 0, 0]);
  assert.ok(m > 500);
  for (let i = 0; i < m; i++) assert.ok(out.alpha[i] < 0.02 || out.pos[i * 3] < x + 2 || out.pos[i * 3] > x + 498, `${out.pos[i * 3]}`);
  // In the end the sea has taken it back.
  b.step(t + TRAIL_S + 2, [[x + 500, 0, 0, 1, 0], [x + 500, 0, 0, 1, 0], [x + 500, 0, 0, 1, 0]]);
  assert.equal(b.fill(out, t + TRAIL_S + 2, [x, 0, 0]), 0);
});

test('a trail wanders further from its path the older it is', () => {
  const off = age => {
    let far = 0;
    for (let x = 0; x < 60; x += 0.5) far = Math.max(far, Math.hypot(...stray(x, 3, -0.6, age, [0, 0, 0])));
    return far;
  };
  assert.ok(off(0) < 0.01, `${off(0)}`);
  assert.ok(off(2) > off(0.5) && off(9) > 1.5 * off(2), `${off(0.5)} ${off(2)} ${off(9)}`);
});

test('going in leaves a cloud that is soon gone', () => {
  const b = createBubbles();
  const out = { pos: new Float32Array(BUBBLES_MAX * 3), size: new Float32Array(BUBBLES_MAX), alpha: new Float32Array(BUBBLES_MAX) };
  b.dive(10, 0, 0, -0.4);
  assert.ok(b.fill(out, 10.1, [0, 0, 0]) > 100);
  assert.equal(b.fill(out, 12, [0, 0, 0]), 0);
});

test('the sound goes dull under water', () => {
  assert.equal(underHz(0), 20000);
  near(underHz(1), 420, 1e-6);
  assert.ok(underHz(0.5) < 4000);
});

test('a held stick takes the camera through the surface at one pace', () => {
  let h = 1.2;
  const steps = [];
  for (let i = 0; i < 60; i++) {
    const to = climbTo(h, -0.02, 6);
    steps.push(h - to);
    h = to;
  }
  assert.ok(h < -1, `it gets under: ${h}`);
  assert.ok(Math.max(...steps) - Math.min(...steps) < 1e-9, 'no slower at the water');
  near(climbTo(20, -0.02, 25), 20 * Math.exp(-0.02), 1e-9, 'high up as before');
});

test('the beams of light keep their place for a slow eye and never flash by for a fast one', () => {
  near(beamStep(0.001, 1 / 60), 0.001, 1e-4);
  for (const ms of [5, 12, 25]) assert.ok(beamStep(ms / 60, 1 / 60) * 60 < 1.4, `${ms} m/s`);
  assert.equal(beamStep(50, 1 / 60), 0, 'a jump of the camera is no movement');
});

test('the wave from inside is softened, and from outside as it was', () => {
  assert.notEqual(SURF_UNDER_VERT, SURF_VERT);
  assert.ok(SURF_VERT.includes('float ds = 0.4;') && !SURF_UNDER_VERT.includes('float ds = 0.4;'));
});
