import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bladeChord, bladeCover, bladeSet, createPropeller, FULL_RPM, PROP, propAir } from './propeller.js';
import { BUBBLES_MAX, createBubbles } from './bubbles.js';

const run = (p, seconds, ride) => { for (let t = 0; t < seconds; t += 1 / 60) p.step(1 / 60, ride); return p; };

test('flat out it turns about 5000 times a minute, and winds up to it', () => {
  const p = createPropeller();
  run(p, 0.1, { throttle: 1, kmh: 0, topKmh: 50 });
  assert.ok(p.rpm > 200 && p.rpm < FULL_RPM * 0.6, `after 0.1 s ${p.rpm}`);
  run(p, 4, { throttle: 1, kmh: 50, topKmh: 50 });
  assert.ok(Math.abs(p.rpm - FULL_RPM) < 350, `flat out ${p.rpm}`);
  assert.ok(p.open > 0.99);
});

test('without power the blades fold and stop, though the board glides on', () => {
  const p = run(createPropeller(), 3, { throttle: 1, kmh: 45, topKmh: 50 });
  run(p, 1.5, { throttle: 0, kmh: 40, topKmh: 50 });
  assert.equal(p.rpm, 0);
  assert.ok(p.open < 0.02, `open ${p.open}`);
});

test('a ghost has power while it holds its speed, and none as it brakes', () => {
  const p = createPropeller();
  for (let t = 0; t < 2; t += 1 / 60) p.follow(1 / 60, 40, 50);
  assert.ok(p.rpm > 2500, `${p.rpm}`);
  let kmh = 40;
  for (let t = 0; t < 1.5; t += 1 / 60) p.follow(1 / 60, kmh -= 10 / 60, 50);
  assert.ok(p.open < 0.05, `open ${p.open}`);
});

test('the blur holds as much blade as there is', () => {
  for (const sweep of [0.4, 1, 3, 3.3, 4.4, 9]) {
    const half = 0.2;
    let sum = 0;
    for (let k = 0; k < 720; k++) sum += bladeCover(k / 720 * 2 * Math.PI, 1.1, sweep, half) / 720;
    assert.ok(Math.abs(sum - 2 * half / Math.PI) < 0.01, `sweep ${sweep}: ${sum}`);
  }
  assert.equal(bladeCover(1, 1, 0, 0.1), 1);
  assert.equal(bladeCover(1 + Math.PI / 2, 1, 0, 0.1), 0);
});

test('the blades bite at top speed: set for a little more way than the board makes', () => {
  const way = 50 / 3.6 / (FULL_RPM / 60);
  const set = 2 * Math.PI * 0.7 * PROP.radius / 2 * Math.tan(bladeSet(0.7));
  assert.ok(set > way && set < way * 1.25, `set for ${set} m a turn, makes ${way}`);
  // Wide ovals, widest well out, and closed at the tip.
  assert.ok(bladeChord(0.62) > 1.8 * bladeChord(0.25) && bladeChord(1) < 0.002);
});

test('its bubbles wind round its way, a blade\'s length out, and stay under water', () => {
  const b = createBubbles();
  const p = createPropeller();
  const far = [0, 0, 0, 0, 0];
  let x = 0;
  let t = 0;
  for (; t < 2; t += 1 / 60) {
    x += 13 / 60;
    p.step(1 / 60, { throttle: 1, kmh: 47, topKmh: 50 });
    b.step(t, [far, far, [x, 0, -0.5, 0, 0.5]], null, {
      at: [x, 0, -0.4, propAir(p.revs), 0.4], angle: p.angle,
      side: [0, 1, 0], up: [0, 0, 1], back: [-1, 0, 0], radiusM: PROP.radius / 2
    });
  }
  const out = { pos: new Float32Array(BUBBLES_MAX * 3), size: new Float32Array(BUBBLES_MAX), alpha: new Float32Array(BUBBLES_MAX) };
  const n = b.fill(out, t - 1 / 60, [x, 0, 0]);
  assert.ok(n > 1000 && n <= BUBBLES_MAX, `${n}`);
  let near = 0;
  let ring = 0;
  for (let i = 0; i < n; i++) {
    const [ahead, side, up] = out.pos.subarray(i * 3, i * 3 + 3);
    assert.ok(Number.isFinite(ahead + side + up) && up <= 0);
    if (ahead < -0.7 || out.alpha[i] < 0.2) continue;
    near++;
    const r = Math.hypot(side, up + 0.4);
    if (r > PROP.radius * 0.4 && r < PROP.radius * 0.6) ring++;
  }
  assert.ok(near > 200 && ring / near > 0.9, `${ring} of ${near}`);
});

test('the board is a Laird 5\'2: its size, and its middle ahead of the mast', () => {
  const file = fs.readFileSync(new URL('./assets/board/efoil.glb', import.meta.url));
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)));
  const deck = json.meshes[0].primitives.find(p => p.extras.part === 'deck');
  const { min, max } = json.accessors[deck.attributes.POSITION];
  // Model units are half a metre. engine.js has the same length and place.
  const engine = fs.readFileSync(new URL('./engine.js', import.meta.url), 'utf8');
  const said = name => Number(engine.match(new RegExp(`const ${name} = ([\\d.]+)`))[1]);
  assert.ok(Math.abs((max[2] - min[2]) / 2 - said('BOARD_LENGTH_M')) < 0.01);
  assert.ok(Math.abs((max[2] + min[2]) / 4 - said('DECK_AHEAD_OF_MAST_M')) < 0.01);
  assert.ok(Math.abs((max[0] - min[0]) / 2 - 0.593) < 0.01, 'about 59 cm wide');
  assert.ok(Math.abs(max[0] + min[0]) < 1e-3, 'alike on both sides');
});

test('the board model has the propeller\'s parts, and the wing is its foremost edge', () => {
  const file = fs.readFileSync(new URL('./assets/board/efoil.glb', import.meta.url));
  const len = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + len));
  const prims = json.meshes[0].primitives;
  assert.deepEqual(prims.map(p => p.extras.part), ['body', 'hub', 'bladeA', 'bladeB', 'deck']);
  const a = json.accessors[prims[0].attributes.POSITION];
  const at = 28 + len + json.bufferViews[a.bufferView].byteOffset;
  let front = [0, 0, -9];
  let wing = -9;
  let over = -9;
  for (let i = 0; i < a.count; i++) {
    const p = [0, 4, 8].map(o => file.readFloatLE(at + i * 12 + o));
    if (p[1] > 0.12) continue;
    if (p[2] > front[2]) front = p;
    if (Math.abs(p[0]) > 0.03) wing = Math.max(wing, p[2]);
    // Higher than the wing's own skin is thick there: the fuselage.
    else if (p[1] > 0.029) over = Math.max(over, p[2]);
  }
  // Model units are half a metre: at least a centimetre ahead.
  assert.ok(front[1] < 0.02 && front[2] - wing < 0.01, `foremost ${front}, wing ${wing}`);
  assert.ok(wing - over > 0.02, `wing ${wing}, fuselage ${over}`);
});
