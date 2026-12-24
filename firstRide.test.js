import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { firstVisit, munichTrack, rideGuideStage, startPlace } from './firstRide.js';
import { LAST_RIDE_STORAGE_KEY } from './trackSchema.js';

function storage() {
  const values = new Map();
  return { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
}

test('only the first visit without a track choice gets the Munich invitation', () => {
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

test('waiting on the controls never advances the guide to Munich', () => {
  assert.equal(rideGuideStage(true, undefined, false), '');
  assert.equal(rideGuideStage(true, undefined, true), 'controls');
  // Exploring the globe dismisses the guide without starting an intro.
  assert.equal(rideGuideStage(false, undefined, true), '');
});

test('the Munich message starts on the first flight frame and lasts until landing', () => {
  assert.equal(rideGuideStage(false, 0, true), 'munich');
  assert.equal(rideGuideStage(false, 11999, true), 'munich');
  assert.equal(rideGuideStage(false, undefined, true), '');
});

test('the sim opens at the link, else the last course, else the World Map', () => {
  const own = id => id === 'mine' ? 'saved_mine' : null;
  const all = id => ['mine', 'peniche', 'munich'].includes(id) ? 'saved_' + id : null;
  const map = { map: true };
  const wait = { wait: true };
  // A new player, own tracks or not.
  assert.deepEqual(startPlace({ known: own, loaded: false }), map);
  // The last course wins over the player's own tracks, even while it loads.
  assert.deepEqual(startPlace({ lastId: 'peniche', known: own, loaded: false }), wait);
  assert.deepEqual(startPlace({ lastId: 'peniche', known: all, loaded: true }), { key: 'saved_peniche' });
  assert.deepEqual(startPlace({ lastId: 'mine', known: own, loaded: false }), { key: 'saved_mine' });
  // A link wins over the last course, and a dead link falls back to it.
  assert.deepEqual(startPlace({ linkId: 'munich', lastId: 'mine', known: own, loaded: false }), wait);
  assert.deepEqual(startPlace({ linkId: 'munich', lastId: 'mine', known: all, loaded: true }), { key: 'saved_munich' });
  assert.deepEqual(startPlace({ linkId: 'gone', lastId: 'peniche', known: all, loaded: true }), { key: 'saved_peniche' });
  // A course taken off the board.
  assert.deepEqual(startPlace({ lastId: 'gone', known: all, loaded: true }), map);
});
