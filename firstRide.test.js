import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { firstVisit, firstRideCountdown, munichTrack, rideGuideStage } from './firstRide.js';
import { LAST_RIDE_STORAGE_KEY } from './trackSchema.js';

function storage() {
  const values = new Map();
  return { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
}

test('only the first visit without a track choice gets an automatic flight', () => {
  const local = storage();
  const home = new URLSearchParams();
  assert.ok(firstVisit(local, home, false));
  assert.equal(firstVisit(local, home, false), false);
  assert.equal(firstVisit(storage(), home, true), false);
  for (const link of ['track=draft', 'track=saved_miami', 'data=shared']) {
    assert.equal(firstVisit(storage(), new URLSearchParams(link), false), false);
  }
  const returning = storage();
  returning.setItem(LAST_RIDE_STORAGE_KEY, 'miami');
  assert.equal(firstVisit(returning, home, false), false);
});

test('Munich resolves in the shipped library and after a course ID change', () => {
  const library = JSON.parse(readFileSync(new URL('./efoil-tracks-2026.json', import.meta.url)));
  const course = munichTrack(library.tracks);
  assert.equal(course.name, 'SFT - Munich 2026');
  const renamed = { ...course, id: 'republished', name: 'SFT München' };
  assert.equal(munichTrack([renamed]), renamed);
  assert.equal(munichTrack([{ track: {}, name: 'Munich' }]), undefined);
  assert.equal(munichTrack([]), undefined);
});

test('only a full second after presenting the complete globe launches the flight', () => {
  const timer = firstRideCountdown();
  assert.equal(timer.step(5000, false), false); // textures still uploading
  assert.equal(timer.step(6000, true), false); // first complete draw
  assert.equal(timer.step(6016, true), false);
  for (let t = 6116; t <= 6916; t += 100) assert.equal(timer.step(t, true), false);
  timer.reset(); // tab hidden, no animation frames until the user returns
  assert.equal(timer.step(20000, true), false);
  assert.equal(timer.step(20100, true), false);
  assert.equal(timer.step(20200, true), false);
  assert.equal(timer.step(20216, false), false); // map needs another draw
  assert.equal(timer.step(21000, true), false);
  for (let t = 21016; t <= 21916; t += 100) assert.equal(timer.step(t, true), false);
  assert.equal(timer.step(22015, true), false);
  assert.equal(timer.step(22016, true), true);
  assert.equal(timer.signal.aborted, true);
  assert.equal(timer.step(24500, true), false);
});

test('a long frame during startup cannot consume the idle second', () => {
  const timer = firstRideCountdown();
  timer.step(0, true);
  timer.step(1500, true);
  assert.equal(timer.step(4000, true), false);
  for (let t = 4100; t < 4900; t += 100) assert.equal(timer.step(t, true), false);
  assert.equal(timer.step(4900, true), true);
});

test('taking control during loading or the idle second cancels the flight permanently', () => {
  for (const ready of [false, true]) {
    const timer = firstRideCountdown();
    timer.step(10, ready);
    timer.cancel();
    assert.equal(timer.step(1010, true), false);
    assert.equal(timer.step(3010, true), false);
  }
});

test('the first-ride guide waits for audio and follows the camera through landing', () => {
  assert.equal(rideGuideStage(true, undefined, false), '');
  assert.equal(rideGuideStage(true, undefined, true), 'controls');
  assert.equal(rideGuideStage(false, 0, true), 'controls');
  assert.equal(rideGuideStage(false, 4999, true), 'controls');
  assert.equal(rideGuideStage(false, 5000, true), 'munich');
  assert.equal(rideGuideStage(false, 11999, true), 'munich');
  // Landing, interruption, a manual dive and a returning visit all lack an intro clock.
  assert.equal(rideGuideStage(false, undefined, true), '');
});
