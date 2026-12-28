import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  createDefaultTrack, draftAside, forgetDraftAside, isSharedCourse, layoutKey, loadDraft, loadUserTrackPresets,
  mergeImportedTrackPresets, parseTrackImport, replaceUserTrackPreset, saveDraft, saveUserTrackPreset,
  serializeTrack, setDraftAside, setGlobalTrackLibrary, trackFaults, trackSubmission, validateTrack
} from './trackSchema.js';

const store = new Map();
let full = false;
globalThis.localStorage = {
  getItem: k => store.get(k) ?? null,
  setItem: (k, v) => { if (full) throw new Error('full'); store.set(k, String(v)); },
  removeItem: k => store.delete(k)
};
beforeEach(() => { store.clear(); full = false; setGlobalTrackLibrary({ kind: 'efoil-track-library', tracks: [] }); });

const course = (o = {}) => ({
  ...createDefaultTrack(), name: 'Bay',
  buoys: [{ x: 0, y: 0 }, { x: 90, y: 0 }, { x: 90, y: 60 }],
  visits: [0, 1, 2].map(buoy => ({ buoy, side: 'right' })),
  gate: { sameStartFinish: true, direction: { x: 1, y: 0 }, start: { x1: 40, y1: -10, x2: 40, y2: 10 }, finish: null },
  ...o
});
const library = tracks => ({ kind: 'efoil-track-library', tracks });

test('every shared track is a valid course with each buoy in use', () => {
  const lib = JSON.parse(fs.readFileSync(new URL('./efoil-tracks-2026.json', import.meta.url), 'utf8'));
  for (const t of lib.tracks) {
    const { errors, warnings } = validateTrack(t.track);
    assert.deepEqual(errors, [], t.name);
    assert.deepEqual(warnings.filter(w => w.includes('course order')), [], t.name);
  }
});

test('data that would break the page is refused, an unfinished course is not', () => {
  assert.deepEqual(trackFaults(course({ gate: null, startPosition: null, visits: [] })), []);
  for (const bad of [
    null, [], { buoys: 'x' }, course({ buoys: [{ x: 1e9, y: 0 }] }), course({ buoys: [null] }), course({ name: {} }),
    course({ visits: 'x' }), course({ racingLines: [{ points: [{ x: 'a', y: 0 }] }] }),
    course({ geo: { origin: { lat: 99, lng: 0 } } }), course({ buoys: Array(301).fill({ x: 0, y: 0 }) })
  ]) assert.ok(trackFaults(bad).length, JSON.stringify(bad)?.slice(0, 80));
});

test('a buoy no turn uses is pointed out, and a gate needs a width', () => {
  assert.match(validateTrack(course({ visits: [{ buoy: 0, side: 'right' }, { buoy: 1, side: 'right' }] })).warnings.join(), /not in the course order/);
  assert.match(validateTrack(course({ gate: { start: { x1: 1, y1: 1, x2: 1, y2: 1 } } })).errors.join(), /no width/);
});

test('a submission carries the track, who sent it and what they said', () => {
  const sent = JSON.parse(JSON.stringify(trackSubmission(course(), { by: ' Kim ', message: 'Try it' })));
  const got = parseTrackImport(sent);
  assert.equal(got.type, 'track');
  assert.equal(got.submission.by, 'Kim');
  assert.equal(got.submission.message, 'Try it');
  assert.equal(layoutKey(got.track), layoutKey(course()));
  assert.deepEqual(validateTrack(got.track).errors, []);
});

test('importing the same file twice adds nothing, a changed track asks first', () => {
  const file = [{ id: 'mine', name: 'Bay', track: serializeTrack(course()) }];
  assert.equal(mergeImportedTrackPresets(file).imported, 1);
  assert.equal(mergeImportedTrackPresets(file).imported, 0);
  const edited = [{ ...file[0], track: serializeTrack(course({ notes: 'new' })) }];
  assert.deepEqual(mergeImportedTrackPresets(edited).changed, ['Bay']);
  assert.notEqual(loadUserTrackPresets()[0].track.notes, 'new');
  assert.equal(mergeImportedTrackPresets(edited, { replace: true }).imported, 1);
  assert.equal(loadUserTrackPresets().length, 1);
  assert.equal(loadUserTrackPresets()[0].track.notes, 'new');
});

test('an imported track never hides a shared one', () => {
  setGlobalTrackLibrary(library([{ id: 'p1', name: 'Shared', track: serializeTrack(course()) }]));
  mergeImportedTrackPresets([{ id: 'p1', name: 'Other', track: serializeTrack(course({ notes: 'x' })) }]);
  assert.equal(loadUserTrackPresets().length, 1);
  assert.notEqual(loadUserTrackPresets()[0].id, 'p1');
});

test('with the storage full nothing claims to be saved', () => {
  const mine = saveUserTrackPreset(course(), 'Bay');
  full = true;
  assert.equal(saveDraft(course()), false);
  assert.equal(saveUserTrackPreset(course(), 'B'), null);
  assert.equal(replaceUserTrackPreset(mine.id, course(), 'C'), null);
  assert.equal(mergeImportedTrackPresets([{ name: 'D', track: serializeTrack(course()) }]).full, true);
  assert.deepEqual(loadUserTrackPresets().map(p => p.name), ['Bay']);
});

test('a draft with unsaved work is put aside when a link is opened over it', () => {
  saveDraft(course({ notes: 'my work' }));
  assert.equal(setDraftAside(course()), true);
  assert.equal(draftAside().notes, 'my work');
  forgetDraftAside();
  assert.equal(draftAside(), null);
  // Saved work needs no putting aside.
  saveUserTrackPreset(course({ notes: 'my work' }), 'Bay');
  saveDraft(course({ notes: 'my work' }));
  assert.equal(setDraftAside(course()), false);
});

test('an unfinished draft survives a reload', () => {
  saveDraft(course({ gate: { sameStartFinish: true, start: null, finish: null } }));
  assert.equal(loadDraft().buoys.length, 3);
});

test('only a catalogue course, as it is there, has a shared leaderboard', () => {
  setGlobalTrackLibrary(library([{ id: 'p1', name: 'Shared', track: serializeTrack(course()) }]));
  assert.equal(isSharedCourse('official', course()), true);
  assert.equal(isSharedCourse('saved_p1', course()), true);
  assert.equal(isSharedCourse('saved_p1', course({ buoys: [{ x: 0, y: 0 }, { x: 70, y: 0 }, { x: 90, y: 60 }] })), false);
  assert.equal(isSharedCourse('saved_own', course()), false);
  assert.equal(isSharedCourse('draft', course()), false);
  assert.equal(isSharedCourse('custom', course()), false);
});

test('a neutral or full-circle turn is another layout than a plain one', () => {
  const keys = ['right', 'left', 'neutral', '360-left', '360-right'].map(side =>
    layoutKey(course({ visits: [{ buoy: 0, side }, { buoy: 1, side: 'right' }, { buoy: 2, side: 'right' }] })));
  assert.equal(new Set(keys).size, 5);
});
