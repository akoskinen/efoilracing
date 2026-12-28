import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAST_SHEET_FULL, SPLASH_LIFE_S, clearSpray, mastClimb, mastSheetOffset, mastDrops, spray, sprayAround, sprayFade, stepSpray, createSpray, stepCloud
} from './chaseSpray.js';

test('the mast sheet is short as it starts and halfway to the board at full speed', () => {
  assert.equal(mastClimb(0), 0);
  assert.equal(mastClimb(14 / 3.6), 0);
  assert.ok(Math.abs(mastClimb(32 / 3.6) - 0.25) < 1e-6);
  assert.equal(mastClimb(50 / 3.6), MAST_SHEET_FULL);
  assert.equal(mastClimb(70 / 3.6), MAST_SHEET_FULL);
  assert.equal(MAST_SHEET_FULL, 0.5);
});

test('a leaned mast carries the sheet halfway along that same lean', () => {
  const side = 0.8;
  const up = 0.8;
  const water = mastSheetOffset(side, up, 0);
  assert.equal(water.lateral, 0);
  assert.equal(water.up, 0);
  const top = mastSheetOffset(side, up, 0.5);
  assert.equal(top.lateral, 0.4);
  assert.equal(top.up, 0.4);
  const full = Math.hypot(side, up);
  assert.ok(Math.abs(Math.hypot(top.lateral, top.up) - full * 0.5) < 1e-6);
});

test('a mast droplet stays bright until the water, then the ring fades in a second', () => {
  assert.ok(sprayFade(0.4, 0.7, true) > 0.95);
  assert.ok(sprayFade(0.4, 0.7, false) < 0.7);
  clearSpray();
  const src = {
    x: 0, y: 0, heading: 0, speedMs: 50 / 3.6, foil: 1, rollRad: 0.9,
    ppm: 10, chordM: 0.06,
    mast: { sideM: 0.45, upM: 0.35, aftM: 0.03 }
  };
  let most = 0;
  for (let i = 0; i < 600; i++) {
    stepSpray(1 / 60, src);
    most = Math.max(most, spray.marks.length);
  }
  // A few rings, so the ride is not a white trail, but not none. The drops are
  // random: about 46 at the most, and past 60 once in a few hundred rides.
  assert.ok(most > 0 && most < 90, most);
  for (let i = 0; i < spray.count; i++) {
    if (spray.mast[i]) assert.ok(spray.z[i] >= 0);
  }
  const quiet = { ...src, speedMs: 0, foil: 0, mast: null };
  for (let i = 0; i < Math.ceil((SPLASH_LIFE_S + 0.4) * 60); i++) stepSpray(1 / 60, quiet);
  assert.equal(spray.marks.length, 0);
  assert.equal(spray.count, 0);
  clearSpray();
});

test('at full speed the mast leaves a dense, low plume, and an eye in it hears it', () => {
  clearSpray();
  assert.equal(sprayAround(0, 0, 0.3), 0);
  assert.ok(mastDrops(50 / 3.6) > 4 * mastDrops(25 / 3.6), 'slow, it only dribbles');
  assert.equal(mastDrops(10 / 3.6), 0);
  const ppm = 10;
  const speedMs = 52 / 3.6;
  let x = 0;
  for (let i = 0; i < 180; i++) {
    x += speedMs * ppm / 60;
    stepSpray(1 / 60, {
      x, y: 0, heading: 0, speedMs, foil: 1, rollRad: 0, ppm, chordM: 0.06,
      mast: { sideM: 0, upM: 0.5, aftM: 0.06 }
    });
  }
  assert.ok(spray.count > 1500 && spray.count < 6000, spray.count);
  let high = 0;
  for (let i = 0; i < spray.count; i++) high = Math.max(high, spray.z[i]);
  assert.ok(high < 0.75, `stays under the deck or close to it (${high})`);
  const inside = sprayAround(x - 2 * ppm, 0, 0.2);
  const beside = sprayAround(x - 2 * ppm, 3 * ppm, 0.5);
  assert.ok(inside > 0.7, inside);
  assert.ok(beside > 0.05 && beside < inside * 0.7, beside);
  assert.ok(sprayAround(x - 17 * ppm, 0, 4) < 0.01, 'not from the usual chase camera');
  clearSpray();
});

test('on a wave the plume trails along the face, behind the board, not level into the air', () => {
  clearSpray();
  const ppm = 4;
  const dt = 1 / 60;
  // A wall leaning 60°, running east at 20 m/s, the board heading north on it.
  const lean = Math.PI / 3;
  const up = [-Math.cos(lean), 0, Math.sin(lean)];
  const n = [Math.sin(lean), 0, Math.cos(lean)];
  const f = [0, -1, 0];
  const r = [Math.cos(lean), 0, -Math.sin(lean)];
  const flowMs = [20 + 16 * up[0], 0, 16 * up[2]];
  const board = { x: 0, y: 0, z: 5 };
  // It climbs with the water it stands in.
  for (let k = 0; k < 60; k++) {
    board.x += flowMs[0] * dt * ppm;
    board.y += -20 * dt * ppm;
    board.z += flowMs[2] * dt;
    stepSpray(dt, {
      x: board.x, y: board.y, heading: -Math.PI / 2, speedMs: 20, foil: 1, rollRad: 0, ppm, chordM: 0.06,
      mast: { sideM: 0, upM: 0.5, aftM: 0.06 }, level: board.z, lift: 0,
      wave: { f, r, n, up, bend: 0.03, x: board.x, y: board.y, flowMs }
    });
  }
  assert.ok(spray.count > 200);
  let off = 0;
  let behind = 0;
  for (let i = 0; i < spray.count; i++) {
    const d = [(spray.x[i] - board.x) / ppm, (spray.y[i] - board.y) / ppm, spray.z[i]];
    off += d[0] * n[0] + d[2] * n[2];
    behind += d[1];
  }
  off /= spray.count;
  behind /= spray.count;
  assert.ok(behind > 1, `behind ${behind}`);
  assert.ok(off > 0 && off < 0.6, `off the face ${off}`);
  clearSpray();
});

test('a paused spray hangs still, streaks and all, and makes no sound', () => {
  const cloud = createSpray();
  const src = { x: 0, y: 0, heading: 0, speedMs: 13, ppm: 4, foil: 1, rollRad: 0, chordM: 0.06, mast: { sideM: 0, upM: 0.5, aftM: 0.06 }, rail: null, splash: null, tip: null };
  for (let i = 0; i < 60; i++) stepCloud(cloud, 1 / 60, { ...src, x: i * 13 * 4 / 60 });
  assert.ok(cloud.count > 100);
  const all = () => JSON.stringify([cloud.count, cloud.boardVx, cloud.boardVy, [...cloud.x], [...cloud.y], [...cloud.z], [...cloud.vx]]);
  const before = all();
  // The camera may go to another board and back meanwhile: the source moves, the drops don't.
  for (let i = 0; i < 30; i++) stepCloud(cloud, 0, { ...src, x: 900, heading: 2 });
  assert.equal(all(), before);
  assert.equal(cloud.frozen, true);
  stepCloud(cloud, 1 / 60, { ...src, x: 60 * 13 * 4 / 60 });
  assert.equal(cloud.frozen, false);
  assert.ok(cloud.count > 100);
});
