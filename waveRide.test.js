import test from 'node:test';
import assert from 'node:assert/strict';
import { SURF_SPOTS, placeSurf, roadAt, roadFrom, surfAt, surfCeiling, surfCut, surfStart, surfWaves } from './surf.js';
import { boardAxes, craftWing, createPump, createWaveRide, leanAxes, waveSurface } from './waveRide.js';

const DT = 1 / 60;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// A board on wave 0, 60 m along its crest: T seconds from the throw, u wave
// heights ahead of the crest, `deg` from the way the wave runs.
function setOut({ h = 3.2, T, u, kmh, deg }) {
  const p = placeSurf(SURF_SPOTS[0], { x: 0, y: 0 }, 1, h);
  const s0 = 60 * p.slow;
  const base = Math.atan2(p.dy, p.dx);
  const sea = { place: p, ppm: 1, swellAt: () => 0, heightAt: (x, y) => surfAt(p, sea.waves, x, y, {}, true)?.h || 0 };
  const me = { t: surfStart(p, 0) + T * p.slow + s0 / p.peel, ms: kmh / 3.6, hd: base + deg * Math.PI / 180, base, p, sea, seen: [] };
  sea.waves = surfWaves(p, me.t);
  const w = sea.waves.find(v => v.i === 0);
  const a = p.speed * w.t - s0 * s0 / (1400 * p.wide) + u * w.h;
  me.x = p.dx * a - p.dy * s0 + p.x;
  me.y = p.dy * a + p.dx * s0 + p.y;
  me.ride = createWaveRide(undefined, () => 0.7);
  me.step = (steer = null) => {
    me.t += DT;
    sea.waves = surfWaves(p, me.t);
    const st = me.ride.state;
    if (me.ride.busy()) Object.assign(me, me.ride.fly(DT, sea, { x: me.x, y: me.y, lean: 0, deckM: 0.5 }));
    else {
      const at = st.at;
      if (steer) steer(me, at);
      else me.ms = Math.max(0, me.ms + ((at ? -9.81 * at.f[2] : 0) - 0.32 - 0.0058 * me.ms ** 2) * DT);
      st.ax = at ? boardAxes(at.f, at.n) : boardAxes([Math.cos(me.hd), Math.sin(me.hd), 0], [0, 0, 1]);
      const go = me.ride.ride(DT, sea, { x: me.x, y: me.y, heading: me.hd, ms: me.ms, foil: me.ms > 4.2 ? 1 : 0 });
      me.ms = Math.max(0, me.ms + st.drift - st.scrub * DT);
      if (go) Object.assign(me, go);
      else { me.x += Math.cos(me.hd) * me.ms * DT; me.y += Math.sin(me.hd) * me.ms * DT; }
    }
    const e = st.event;
    if (e) me.seen.push({ ...e, why: st.why });
    if (e?.kind === 'land') { me.ms = e.ms; me.hd = e.heading; }
    if (e?.kind === 'up') me.ms = 0;
    return st;
  };
  return me;
}

test('the section is one road, out and back', () => {
  for (const T of [-5, -1, 0.5, 1.5, 2.4, 5]) {
    const cut = surfCut(T);
    for (const u of [0.4, 1, 3, 6]) {
      const from = roadFrom(cut, u);
      if (from.back) continue;
      assert.ok(Math.abs(roadAt(cut, from.a).u - u) < 1e-4, `T ${T} u ${u}`);
    }
  }
});

test('the wall in the tube has its true normals, past vertical', () => {
  const me = setOut({ T: 1.5, u: 0.7, kmh: 0, deg: 90 });
  const w = me.sea.waves.find(v => v.i === 0);
  const cut = surfCut(1.5);
  const at = q => waveSurface(me.p, w, 60, cut.a[q] * w.h, false, me.hd);
  assert.ok(at(90).n[2] > 0.95, 'flat in front');
  assert.ok(Math.abs(at(58).n[2]) < 0.3, 'a wall');
  assert.ok(at(47).n[2] < -0.8, 'a ceiling');
  for (const q of [90, 70, 58, 47]) {
    const s = at(q);
    assert.ok(Math.abs(Math.hypot(...s.f) - 1) < 1e-6);
    assert.ok(Math.abs(dot(s.f, s.n)) < 0.02, 'the nose lies along the water');
  }
});

test('up the wall fast, the board goes round the tube upside down', () => {
  const me = setOut({ T: 1, u: 0.8, kmh: 45, deg: 120 });
  let least = 1;
  let jump = 0;
  let last = null;
  for (let i = 0; i < 55 && !me.ride.busy(); i++) {
    const st = me.step();
    if (st.at) least = Math.min(least, st.at.n[2]);
    if (last && st.mode === 'face') jump = Math.max(jump, Math.hypot(me.x - last.x, me.y - last.y, st.z - last.z));
    last = { x: me.x, y: me.y, z: st.z };
  }
  assert.ok(least < -0.9, `only ${least}`);
  assert.ok(jump < 0.6, `jumped ${jump} m in a frame`);
});

test('head-on over the crest it takes off, and comes down again', () => {
  const me = setOut({ T: -4, u: 3, kmh: 45, deg: 180 });
  let top = 0;
  for (let i = 0; i < 180; i++) top = Math.max(top, me.step().mode === 'air' ? me.ride.state.topM : 0);
  assert.deepEqual(me.seen.slice(0, 2).map(e => e.kind), ['leave', 'land']);
  assert.ok(top > 1.5 && top < 5, `${top} m`);
});

test('an easy line along the face never leaves the water', () => {
  const me = setOut({ T: -2, u: 0.5, kmh: 36, deg: 50 });
  for (let i = 0; i < 300; i++) {
    me.step((b, at) => {
      if (!at) return;
      const want = Math.acos(Math.min(0.95, at.flow / b.ms - (0.45 - at.z / at.h) * 0.6));
      b.hd += Math.max(-2, Math.min(2, (b.base + want - b.hd) * 4)) * DT;
    });
    assert.equal(me.seen.length, 0, `${me.seen[0]?.kind} after ${i} frames`);
  }
});

test('a wave passes under a board that waits on the shoulder', () => {
  const me = setOut({ T: -7, u: 2, kmh: 0, deg: 180 });
  for (let i = 0; i < 300; i++) me.step();
  assert.equal(me.seen.length, 0);
});

test('too deep when the tube shuts is a crash, and the board comes up again', () => {
  const me = setOut({ T: 1.8, u: 0.4, kmh: 30, deg: 60 });
  for (let i = 0; i < 700 && !me.seen.some(e => e.kind === 'up'); i++) {
    // Holds its place, low on the wall.
    me.step((b, at) => { if (at) { b.ms = 7.5; b.hd = b.base + Math.acos(Math.min(1, at.flow / b.ms)); } });
  }
  assert.equal(me.seen[0].kind, 'crash');
  assert.equal(me.seen[0].why, 'shut');
  assert.ok(me.seen.some(e => e.kind === 'up'));
  assert.equal(me.ride.busy(), false);
  assert.ok(me.ride.state.ax.u[2] > 0.95, 'the right way up');
});

test('a drop from high up is a crash, a small one is a landing', () => {
  const flat = { ppm: 1, heightAt: () => 0, swellAt: () => 0 };
  const drop = z => {
    const ride = createWaveRide(undefined, () => 0.6);
    Object.assign(ride.state, { mode: 'air', z, v: [9, 0, 0], ax: boardAxes([1, 0, 0], [0, 0, 1]), t: 0.2 });
    let at = { x: 0, y: 0 };
    for (let i = 0; i < 200; i++) {
      at = ride.fly(DT, flat, { ...at, lean: 0, deckM: 0.5 });
      if (ride.state.event) return ride.state.event;
    }
    return null;
  };
  assert.equal(drop(1.5).kind, 'land');
  assert.equal(drop(8).kind, 'crash');
});

test('three pumps in time and a full pull make a jump, a held trigger does not', () => {
  const pump = createPump();
  const run = (secs, trigger, ready = true) => {
    let most = 0;
    for (let i = 0; i < secs * 60; i++) most = Math.max(most, pump.step(DT, trigger, ready));
    return most;
  };
  assert.equal(run(3, 1), 0);
  let got = 0;
  for (let i = 0; i < 3; i++) { got += run(0.35, 0); got += run(0.35, 0.8); }
  assert.equal(got, 0, 'not before the pull');
  run(0.35, 0);
  assert.ok(run(0.1, 1) > 0);
  // Slow taps to hold a speed are not a rhythm.
  pump.reset();
  for (let i = 0; i < 6; i++) { got += run(1, 0); got += run(1, 1); }
  assert.equal(got, 0);
});

test('a jump off flat water clears the wing', () => {
  const flat = { ppm: 1, heightAt: () => 0, swellAt: () => 0 };
  const ride = createWaveRide();
  ride.ride(DT, flat, { x: 0, y: 0, heading: 0, ms: 9, foil: 1 });
  ride.jump(3.4, { heading: 0, ms: 9 });
  let at = { x: 0, y: 0 };
  while (ride.busy()) at = ride.fly(DT, flat, { ...at, lean: 0, deckM: 0.5 });
  assert.equal(ride.state.event.kind, 'land');
  assert.ok(ride.state.topM > 0.5 && ride.state.topM < 1.5, `${ride.state.topM} m`);
});

test('leaning lowers the right rail, and the axes stay square', () => {
  const ax = leanAxes(boardAxes([1, 0, 0], [0, 0, 1]), 0.5, 0.2);
  assert.ok(ax.r[2] < 0);
  assert.ok(ax.f[2] > 0);
  for (const [a, b] of [[ax.f, ax.u], [ax.u, ax.r], [ax.r, ax.f]]) assert.ok(Math.abs(dot(a, b)) < 1e-9);
});

test('off the edge of the lip it never goes up through the wave', () => {
  let left = 0;
  for (const [T, kmh, deg] of [[1, 45, 120], [1.3, 40, 115], [1.6, 50, 130], [1.2, 55, 110]]) {
    const me = setOut({ T, u: 0.8, kmh, deg });
    for (let i = 0; i < 120 && !me.ride.busy(); i++) me.step();
    const st = me.ride.state;
    if (st.why !== 'wave' || st.back || st.ax.u[2] > 0) continue;
    left++;
    // Under a lip still over it, or out in the open where there is none.
    for (let i = 0; i < 90 && me.ride.state.mode === 'air'; i++) {
      const roof = surfCeiling(me.p, me.sea.waves, me.x, me.y);
      me.step();
      if (roof != null && i < 10) assert.ok(st.z < roof + 0.5, `T ${T}: ${st.z} m, the lip at ${roof} m`);
    }
    assert.ok(st.topM < 6, `${st.topM} m up`);
  }
  assert.ok(left > 1);
});

test('a board moved somewhere else starts there', () => {
  const me = setOut({ T: -2, u: 0.5, kmh: 36, deg: 50 });
  for (let i = 0; i < 10; i++) me.step();
  me.x += 500 * me.p.dx;
  me.y += 500 * me.p.dy;
  const { x, y } = me;
  me.step();
  assert.ok(Math.hypot(me.x - x, me.y - y) < 1);
});

// Over a wave toward the sea with the trigger held: the speed over the ground,
// frame by frame, and what the board says it is.
function overTheTop(h, kmh, frames = 360) {
  const me = setOut({ h, T: -9, u: 7.5, kmh, deg: 180 });
  const hold = kmh / 3.6;
  const out = [];
  for (let i = 0; i < frames; i++) {
    const { x, y } = me;
    me.step((m, at) => { m.ms = Math.min(Math.max(m.ms, hold), m.ms + ((at ? -9.81 * at.f[2] : 0) + 1.2) * DT); });
    const st = me.ride.state;
    out.push({ go: Math.hypot(me.x - x, me.y - y) / DT, over: st.over && Math.hypot(...st.over), mode: st.mode });
  }
  return out;
}

test('nothing jumps where a wave begins or ends', () => {
  const step = (run, i) => Math.abs(run[i].go - run[i - 1].go);
  for (const [h, kmh] of [[1.5, 33], [3.2, 33], [3.2, 28], [6, 40]]) {
    // Long enough to meet the next waves too, which come at uneven times.
    const run = overTheTop(h, kmh, 1500);
    assert.ok(run.some(f => f.mode === 'face') && run.some(f => f.mode === 'off'), `${h} m`);
    for (let i = 2; i < run.length; i++) assert.ok(step(run, i) < 0.35, `${h} m, frame ${i}: ${run[i - 1].go} to ${run[i].go} m/s`);
  }
  // Fast over a small wave, one frame can carry the board past the end of its shape.
  let ends = 0;
  for (const [h, kmh] of [[1, 45], [1.5, 41], [3.2, 50]]) {
    const run = overTheTop(h, kmh, 1500);
    for (let i = 2; i < run.length; i++) {
      if (run[i].mode !== 'off' && run[i - 1].mode !== 'off') continue;
      if (run[i].mode !== run[i - 1].mode) ends++;
      assert.ok(step(run, i) < 0.35, `${h} m, frame ${i}: ${run[i - 1].go} to ${run[i].go} m/s`);
    }
  }
  assert.ok(ends > 5, `${ends}`);
});

test('a board keeps its way over a crest', () => {
  const run = overTheTop(3.2, 33);
  const least = Math.min(...run.slice(2).map(f => f.go)) * 3.6;
  assert.ok(least > 24, `down to ${least} km/h`);
  // The speed shown is the speed it goes.
  for (const f of run.slice(2)) if (f.over) assert.ok(Math.abs(f.over - Math.hypot(f.go, 0)) < 0.8, `${f.over} for ${f.go}`);
});

test('a board leaning at a standstill stays on the water', () => {
  const mast = 0.85;
  for (const n of [[0, 0, 1], [0.3, -0.1, 0.95]]) {
    const l = Math.hypot(...n);
    const hang = n.map(v => v / l);
    for (const way of [0, 1, 2.5]) for (const deg of [-65, -30, 0, 30, 55, 65]) {
      const a = deg * Math.PI / 180;
      // The nose lies along the water, however that is tilted.
      const f = [Math.cos(way), Math.sin(way), 0];
      const ax = leanAxes(boardAxes(f.map((v, i) => v - dot(f, hang) * hang[i]), hang), a);
      // Off the foil the wing hangs a mast's length from a deck on the water.
      const wing = craftWing(ax, hang, -mast * Math.cos(a), -mast * Math.sin(a));
      const deck = wing.map((v, i) => v + ax.u[i] * mast);
      assert.ok(Math.hypot(...deck) < 1e-6, `${deg} deg: ${deck}`);
    }
  }
});

/** Out over a wave `h` metres high, or its white water at `T`: the highest and hardest it gets. */
function overIt(h, T, u, kmh, frames = 420) {
  const me = setOut({ h, T, u, kmh, deg: 180 });
  const out = { top: 0, pitch: 0, turn: 0 };
  let last = null;
  for (let i = 0; i < frames; i++) {
    me.step((m, at) => { m.ms = Math.max(kmh / 3.6 * 0.9, m.ms + ((at ? -9.81 * at.f[2] : 0) - 0.3) * DT); });
    const at = me.ride.state.at;
    if (me.ride.state.mode !== 'face') { last = null; continue; }
    out.top = Math.max(out.top, me.ride.state.z);
    out.pitch = Math.max(out.pitch, Math.abs(Math.asin(at.f[2])) * 180 / Math.PI);
    if (last) out.turn = Math.max(out.turn, Math.hypot(...at.f.map((v, k) => v - last[k])) / DT * 180 / Math.PI);
    last = at.f;
  }
  return { ...out, seen: me.seen.map(e => e.kind) };
}

test('a tiny wave passes under the board without throwing it', () => {
  for (const h of [0.5, 1]) {
    const r = overIt(h, -6, 6, 35);
    assert.deepEqual(r.seen, [], `${h} m`);
    assert.ok(r.top < h, `${r.top} m up on ${h} m`);
    assert.ok(r.pitch < 16, `${r.pitch} deg`);
    assert.ok(r.turn < 130, `${r.turn} deg/s`);
  }
});

test('low white water passes under a board on its foil', () => {
  const r = overIt(1.5, 6, 6, 35);
  assert.deepEqual(r.seen, []);
  assert.ok(r.top < 0.85, `${r.top} m`);
  assert.ok(r.turn < 130, `${r.turn} deg/s`);
});

test('white water takes hold of a hull gently', () => {
  const me = setOut({ h: 4, T: 6, u: 4, kmh: 6, deg: 180 });
  let last = null;
  for (let i = 0; i < 240; i++) {
    const { x, y } = me;
    me.step();
    const go = Math.hypot(me.x - x, me.y - y) / DT;
    if (last != null) assert.ok(Math.abs(go - last) < 0.6, `frame ${i}: ${last} to ${go} m/s`);
    last = go;
  }
});

// Swell 2 m high and 70 m long, going the board's way or against it.
const swellSea = (t, way) => ({ ppm: 1, swellAt: () => 0, heightAt: x => Math.sin((x - way * 10.5 * t) * 2 * Math.PI / 70) });

test('the board stays on the swell when a timed lap ends', () => {
  for (const way of [1, -1]) for (let lapS = 1; lapS < 9; lapS += 0.7) {
    const ride = createWaveRide(undefined, () => 0.7);
    let t = 0;
    let x = 0;
    const go = timed => {
      t += DT;
      x += 12.5 * DT;
      const o = { x, y: 0, heading: 0, ms: 12.5, foil: 1 };
      if (timed) ride.follow(DT, swellSea(t, way), o);
      else ride.ride(DT, swellSea(t, way), o);
      assert.ok(ride.state.gap < 0.001 && !ride.busy(), `${way}, a lap of ${lapS.toFixed(1)} s: ${ride.state.gap} m up`);
    };
    while (t < 1) go(false);
    while (t < 1 + lapS) go(true);
    while (t < 4 + lapS) go(false);
  }
});

test('a board a little off the water when a lap starts comes back down smoothly', () => {
  const ride = createWaveRide(undefined, () => 0.7);
  const flat = { ppm: 1, heightAt: () => 0, swellAt: () => 0 };
  const o = { x: 0, y: 0, heading: 0, ms: 12.5, foil: 1 };
  ride.ride(DT, flat, o);
  ride.state.gap = 0.2;
  let was = 0.2;
  for (let i = 0; i < 60; i++) {
    ride.follow(DT, flat, o);
    assert.ok(ride.state.gap <= was && was - ride.state.gap < 0.03);
    was = ride.state.gap;
  }
  assert.ok(was < 0.002);
});
