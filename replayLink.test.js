import test from 'node:test';
import assert from 'node:assert/strict';
import { packLap, readReplayLink, replayLink, SIM_ADDRESS, unpackLap, withoutReplay } from './replayLink.js';

const A = '6434d589-6f33-478c-85f5-d7d99329a03c';
const B = 'app:bc789609b40169599b99e7d6';
const C = 'local-1766900000000';

test('a lap id survives the trip, and a lap that is only here has none', () => {
  for (const id of [A, B, C, 'app:odd_ref-1', 'app:abc']) assert.equal(unpackLap(packLap(id)), id);
  assert.ok(packLap(A).length < A.length);
  assert.equal(packLap('local:2026-12-01T10:00:00Z:63.4:ANTTI'), null);
  assert.equal(packLap(null), null);
});

test('nonsense in a link is no lap', () => {
  for (const s of ['', 'u', 'uabc', 'xAAAA', 'u<script>', 'a%%%', null]) assert.equal(unpackLap(s), null);
});

test('the link carries the course, the laps, the rider in focus and the camera', () => {
  const link = replayLink({ track: 'pmssg1m0q7ti4', laps: [A, B, C], on: B, view: 'padlock' });
  assert.ok(link.startsWith(SIM_ADDRESS + '?track=pmssg1m0q7ti4&replay='));
  assert.deepEqual(readReplayLink(new URL(link).search), { track: 'pmssg1m0q7ti4', laps: [A, B, C], on: B, view: 'padlock', eye: null, path: false });
});

test('the racing line shows only when it did for whoever shared the replay', () => {
  const link = path => replayLink({ track: 't', laps: [A], on: A, path });
  assert.equal(readReplayLink(new URL(link(true)).search).path, true);
  assert.equal(readReplayLink(new URL(link(false)).search).path, false);
  assert.ok(!link(false).includes('path'));
  assert.equal(withoutReplay(link(true)).search, '?track=t');
});

test('a chase camera moved by hand goes along, under water too', () => {
  const eye = { behindM: 9.04, heightM: -1.5, orbit: Math.PI / 2 };
  const got = readReplayLink(new URL(replayLink({ track: 't', laps: [A], on: A, eye })).search);
  assert.equal(got.view, 'chase');
  assert.deepEqual([got.eye.behindM, got.eye.heightM], [9, -1.5]);
  assert.ok(Math.abs(got.eye.orbit - eye.orbit) < 0.01);
  assert.equal(readReplayLink('?track=t&replay=' + packLap(A) + '&eye=1,,2').eye, null);
});

test('laps nobody else can open are left out, and with none left there is no link', () => {
  const got = readReplayLink(new URL(replayLink({ track: 't', laps: [null, A], on: null })).search);
  assert.deepEqual(got.laps, [A]);
  assert.equal(replayLink({ track: 't', laps: [null], on: null }), null);
});

test('an ordinary course link is no replay, and leaving one keeps the course', () => {
  assert.equal(readReplayLink('?track=saved_x'), null);
  assert.equal(readReplayLink('?replay=' + packLap(A)), null);
  const url = withoutReplay(replayLink({ base: 'http://127.0.0.1:8081/', track: 'x', laps: [A, B], on: B, view: 'buoy' }));
  assert.equal(url.href, 'http://127.0.0.1:8081/?track=x');
});
