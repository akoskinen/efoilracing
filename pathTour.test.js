import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TOUR, courseMark, courseSeen, pathHidden, pathLines, planTour, rememberPath, rememberSeen, tourPose
} from './pathTour.js';

const tracks = JSON.parse(readFileSync(new URL('./efoil-tracks-2026.json', import.meta.url))).tracks;
const lines = tracks.flatMap(t => (t.track.racingLines || []).filter(l => l.points?.length >= 2)
  .map(l => ({ name: t.name, points: l.points })));
const box = () => {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};

test('every course is flown in 8 to 10 seconds, from the start of its line to the end', () => {
  assert.ok(lines.length > 10);
  for (const { name, points } of lines) {
    const plan = planTour(points);
    assert.ok(plan.seconds >= 8 && plan.seconds <= 10, name);
    assert.equal(plan.progress(0), 0);
    assert.ok(plan.progress(plan.seconds) > 0.9999, name);
    for (let s = 0; s + 0.1 < plan.seconds; s += 0.1) assert.ok(plan.progress(s + 0.1) > plan.progress(s), name);
  }
});

test('the camera never whips round and never jumps, and stays by the line it shows', () => {
  for (const { name, points } of lines) {
    const plan = planTour(points);
    for (let s = 0; s < plan.seconds; s += 1 / 60) {
      const a = plan.camera(s);
      const b = plan.camera(s + 1 / 60);
      assert.ok(Math.abs(b.heading - a.heading) * 60 * 180 / Math.PI < TOUR.turnDegS * 1.1, `${name} turns`);
      assert.ok(Math.hypot(b.x - a.x, b.y - a.y) * 60 < plan.total / plan.seconds * 1.35, `${name} jumps`);
      const near = Math.min(...points.map(p => Math.hypot(p.x - a.x, p.y - a.y)));
      assert.ok(near < plan.heightM * 0.9, `${name} is ${near.toFixed(0)} m off its line`);
    }
  }
});

test('the faster it goes, the higher', () => {
  const lap = r => Array.from({ length: 90 }, (_, i) => ({ x: r * Math.cos(i / 14), y: r * Math.sin(i / 14) }));
  const small = planTour(lap(40));
  const big = planTour(lap(150));
  assert.ok(big.heightM > small.heightM);
  assert.ok(big.heightM <= TOUR.highM && small.heightM >= TOUR.lowM);
  assert.equal(tourPose(50).slowHeightM, 50);
  assert.equal(tourPose(50).fastHeightM, 50);
});

test('no line, no flight', () => {
  assert.equal(planTour(null), null);
  assert.equal(planTour([{ x: 0, y: 0 }]), null);
  assert.equal(planTour([{ x: 0, y: 0 }, { x: 3, y: 0 }]), null);
});

test('a course without a path takes that of the same layout elsewhere, in its own place', () => {
  const by = name => tracks.find(t => t.name === name).track;
  const from = by('Official Speedtrack - Tuorinniemi');
  const to = by('Official Speedtrack - Valkenburgse meer');
  const all = tracks.map(t => t.track);
  assert.equal(pathLines(from, all), from.racingLines);
  assert.equal(to.racingLines?.length || 0, 0);
  const [line] = pathLines(to, [from]);
  const off = t => Math.min(...(t === to ? line : from.racingLines[0]).points.map(p => Math.hypot(p.x - t.buoys[0].x, p.y - t.buoys[0].y)));
  assert.ok(Math.abs(off(to) - off(from)) < 1);
  assert.equal(line.ghost, undefined);
  assert.equal(to.racingLines?.length || 0, 0, 'the course itself is left alone');
  assert.deepEqual(pathLines(by('FRL - Miami 2026'), all), []);
  assert.deepEqual(pathLines({ buoys: [] }, all), []);
});

test('a course is seen once, until its buoys move, and a hidden path stays hidden', () => {
  const store = box();
  const track = structuredClone(tracks.find(t => t.track.racingLines?.length).track);
  const mark = courseMark('a', track);
  assert.equal(courseSeen(store, mark), false);
  rememberSeen(store, mark);
  rememberSeen(store, mark);
  assert.equal(courseSeen(store, mark), true);
  assert.equal(JSON.parse(store.getItem('efoil_seen_courses')).length, 1);
  assert.equal(courseSeen(store, courseMark('b', track)), false);
  track.buoys[track.buoys.length - 1].x += 5;
  assert.notEqual(courseMark('a', track), mark);
  rememberPath(store, mark, false);
  assert.equal(pathHidden(store, mark), true);
  rememberPath(store, mark, true);
  assert.equal(pathHidden(store, mark), false);
  const broken = { getItem() { throw Error('no'); }, setItem() { throw Error('no'); } };
  assert.equal(courseSeen(broken, mark), false);
  rememberSeen(broken, mark);
});
