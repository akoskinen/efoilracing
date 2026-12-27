import test from 'node:test';
import assert from 'node:assert/strict';
import { buoyAim, buoyStops, buoyZoom, createBuoyCamera, glide, padlockPose, PADLOCK, rivalOf, shotAfter, shotList, stopAt } from './replayShots.js';

const HALF_V = 37 * Math.PI / 180;

test('the camera key goes through every rider, then the buoys, and round again', () => {
  const list = shotList(3);
  let at = { view: 'chase', rider: 0 };
  const seen = [];
  for (let i = 0; i < 7; i++) { seen.push(`${at.view}${at.rider}`); at = shotAfter(list, at.view, at.rider, 1); }
  assert.deepEqual(seen, ['chase0', 'padlock0', 'chase1', 'padlock1', 'chase2', 'padlock2', 'buoy0']);
  assert.deepEqual(at, { view: 'chase', rider: 0 });
  // Watching the buoys with another rider is still the buoys.
  assert.deepEqual(shotAfter(list, 'buoy', 2, 1), { view: 'chase', rider: 0 });
  assert.deepEqual(shotAfter(list, 'chase', 0, -1), { view: 'buoy', rider: 0 });
});

test('a lap alone has no padlock', () => {
  assert.deepEqual(shotList(1).map(s => s.view), ['chase', 'buoy']);
  assert.deepEqual(shotList(1, { buoys: false }).map(s => s.view), ['chase']);
});

test('the padlock is on the second for the fastest, and on the next faster one for the others', () => {
  assert.deepEqual([0, 1, 2, 5].map(rivalOf), [1, 0, 1, 4]);
});

test('the padlock is close at both ends and 50 m up halfway', () => {
  const at = u => padlockPose(u, 0, 10, 0, 1, HALF_V);
  assert.ok(Math.abs(at(0).heightM - PADLOCK.lowM) < 1e-6 && Math.abs(at(1).heightM - PADLOCK.lowM) < 1e-6);
  assert.ok(Math.abs(at(0.5).heightM - 50) < 1e-6);
  assert.ok(at(0.5).down > 50 * Math.PI / 180, 'looks well down from up there');
  for (let u = 0.02; u <= 0.5; u += 0.02) assert.ok(at(u).heightM > at(u - 0.02).heightM);
});

test('both riders are in the padlock picture, wherever the rival is', () => {
  for (const u of [0, 0.2, 0.5, 0.8]) for (const far of [6, 15, 40, 90]) for (let a = 0; a < 6.28; a += 0.5) {
    const dx = Math.cos(a) * far;
    const dy = Math.sin(a) * far;
    const p = padlockPose(u, 0, dx, dy, 1, HALF_V);
    const toRider = Math.atan2(p.heightM, p.behindM);
    assert.ok(Math.abs(toRider - p.down) <= PADLOCK.edge * HALF_V + 1e-9);
    if (far < 15) continue;
    const ex = -Math.cos(p.az) * p.behindM;
    const ey = -Math.sin(p.az) * p.behindM;
    const side = Math.atan2(dy - ey, dx - ex) - p.az;
    assert.ok(Math.abs(Math.atan2(Math.sin(side), Math.cos(side))) < 0.35, `rival ${far} m at ${a}`);
    assert.ok(Math.abs(Math.atan2(p.heightM, Math.hypot(dx - ex, dy - ey)) - p.down) < HALF_V);
  }
});

test('a rival who has left the water lets go of the camera', () => {
  assert.ok(Math.abs(padlockPose(0.5, 1, -30, 5, 0, HALF_V).az - 1) < 1e-9);
});

test('glide starts and stops without a jerk, the short way round', () => {
  const s = { v: 3, rate: 0 };
  let was = s.v;
  let rate = 0;
  for (let i = 0; i < 240; i++) {
    glide(s, -3, 0.6, 1 / 60, true);
    const now = Math.atan2(Math.sin(s.v - was), Math.cos(s.v - was)) * 60;
    assert.ok(Math.abs(now - rate) < 0.12);
    assert.ok(now > -1e-3, 'on through pi, not back');
    rate = now;
    was = s.v;
  }
  assert.ok(Math.abs(Math.sin(s.v + 3)) < 1e-3);
});

// The Speedtrack: out from 1 by 2 to 3, back by 2 to 1.
const SPOTS = [{ x: 0, y: 0 }, { x: 61, y: 34 }, { x: 105, y: 0 }];
const lapPath = marks => {
  const path = [];
  let t = 0;
  for (let i = 1; i < marks.length; i++) {
    const [ax, ay] = marks[i - 1];
    const [bx, by] = marks[i];
    const n = Math.round(Math.hypot(bx - ax, by - ay));
    for (let k = 0; k < n; k++) path.push({ t: t++ / 11, x: ax + (bx - ax) * k / n, y: ay + (by - ay) * k / n });
  }
  return path;
};
const SPEEDTRACK = lapPath([[4, 0], [61, 37], [108, 0], [104, -3], [61, 36], [-2, 1], [0, -3], [4, 0]]);

test('the camera is at each buoy in turn, and cuts halfway to the next', () => {
  const stops = buoyStops(SPEEDTRACK, SPOTS, [0, 1, 2, 1, 0]);
  assert.deepEqual(stops.map(s => s.spot), [0, 1, 2, 1, 0]);
  assert.equal(stops[0].fromS, -Infinity);
  for (let i = 1; i < stops.length; i++) {
    const before = SPEEDTRACK.filter(p => p.t >= stops[i - 1].passS && p.t < stops[i].fromS).length;
    const after = SPEEDTRACK.filter(p => p.t >= stops[i].fromS && p.t < stops[i].passS).length;
    assert.ok(Math.abs(before - after) <= 2, `${before} and ${after}`);
  }
  assert.equal(stopAt(stops, -3).spot, 0);
  assert.equal(stopAt(stops, stops[2].passS).spot, 2);
  assert.equal(stopAt(stops, 1e6).spot, 0);
});

test('buoys of the other lane are left out, and without an order the near ones are found', () => {
  const both = [...SPOTS, ...SPOTS.map(s => ({ x: s.x, y: s.y + 60 }))];
  assert.deepEqual(buoyStops(SPEEDTRACK, both, [0, 1, 2, 1, 0, 3, 4, 5, 4, 3]).map(s => s.spot), [0, 1, 2, 1, 0]);
  assert.deepEqual(buoyStops(SPEEDTRACK, SPOTS, []).map(s => s.spot), [0, 1, 2, 1, 0]);
  // An order that is only a list of the buoys.
  assert.deepEqual(buoyStops(SPEEDTRACK, SPOTS, [2, 1, 0]).map(s => s.spot), [2, 1, 0]);
  assert.deepEqual(buoyStops(SPEEDTRACK, both, [2, 3, 0, 5, 4, 1]).map(s => s.spot), [0, 1, 2, 1, 0]);
  assert.deepEqual(buoyStops(SPEEDTRACK, [], []), []);
  assert.equal(stopAt([], 3), null);
});

test('from the buoy the rider stays in the picture going by, and the look never jumps', () => {
  const at = t => ({ x: t * 13, y: 1.2 });
  let was = null;
  for (let t = -4; t < 4; t += 1 / 60) {
    const a = buoyAim(at, { x: 0, y: 0 }, t);
    const p = at(t);
    const off = Math.atan2(p.y, p.x) - a.yaw;
    assert.ok(Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.75);
    if (was != null) assert.ok(Math.abs(Math.atan2(Math.sin(a.yaw - was), Math.cos(a.yaw - was))) < 0.13);
    was = a.yaw;
  }
});

test('the lens at a buoy is long far off and wide close by', () => {
  assert.equal(buoyZoom(0), 0.72);
  assert.ok(buoyZoom(40) > 2);
  assert.ok(buoyZoom(500) < 3.3);
});

test('at the buoys another rider is a smooth swing, the next buoy a cut', () => {
  const eyes = [{ x: 0, y: 0 }, { x: 70, y: 30 }];
  const near = t => ({ x: t * 12 - 20, y: 3 });
  const far = t => ({ x: 60 - t * 12, y: 35 });
  const dt = 1 / 60;
  const camera = createBuoyCamera();
  let was = null;
  const run = (from, to, shot) => {
    const seen = { cuts: 0, turn: 0, move: 0, zoom: 0 };
    for (let t = from; t < to - 1e-9; t += dt) {
      const p = camera.step({ ...shot, eye: eyes[shot.spot], t, dt });
      if (p.cut) seen.cuts++;
      else {
        seen.turn = Math.max(seen.turn, Math.abs(Math.atan2(Math.sin(p.yaw - was.yaw), Math.cos(p.yaw - was.yaw))));
        seen.move = Math.max(seen.move, Math.hypot(p.x - was.x, p.y - was.y));
        seen.zoom = Math.max(seen.zoom, Math.abs(Math.log(p.zoom / was.zoom)));
      }
      was = p;
    }
    return seen;
  };
  run(0, 1, { rider: 'a', spot: 0, at: near });
  // Another rider on their way to another buoy, and back again halfway over.
  for (const seen of [run(1, 1.4, { rider: 'b', spot: 1, at: far }), run(1.4, 5, { rider: 'a', spot: 0, at: near })]) {
    assert.equal(seen.cuts, 0);
    assert.ok(seen.turn < 0.14, `turns ${seen.turn} in a frame`);
    assert.ok(seen.move < 2, `moves ${seen.move} m in a frame`);
    assert.ok(seen.zoom < 0.08, `zooms ${seen.zoom} in a frame`);
  }
  // It ends up exactly on the buoy, looking at the rider.
  assert.ok(Math.hypot(was.x, was.y) < 0.05);
  assert.ok(Math.abs(was.yaw - buoyAim(near, eyes[0], 5 - dt).yaw) < 0.01);
  assert.equal(run(5, 5.5, { rider: 'a', spot: 1, at: near }).cuts, 1);
  assert.deepEqual([was.x, was.y], [70, 30]);
});
