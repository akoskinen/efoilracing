import test from 'node:test';
import assert from 'node:assert/strict';
import { globePadMotion, triangleGesture } from './mapPad.js';
import { cameraDistance, farthestZoom, GLOBE_ZOOM_MAX, nearestVisiblePlace, projectLatLng } from './globe.js';

test('a short Triangle press cycles once on release, never on press', () => {
  const step = triangleGesture();
  assert.equal(step(true, true, 0), null);
  assert.equal(step(false, true, 1499), 'cycle');
  assert.equal(step(false, true, 1600), null);
});

test('a 1.5 second hold opens the map once and consumes the release', () => {
  const step = triangleGesture();
  assert.equal(step(true, true, 100), null);
  assert.equal(step(true, true, 1599), null);
  assert.equal(step(true, true, 1600), 'map');
  assert.equal(step(true, true, 2500), null);
  assert.equal(step(false, true, 2600), null);
  assert.equal(step(true, true, 2700), null);
  assert.equal(step(false, true, 4201), 'map'); // released between frames
});

test('disabling input cancels a hold without a stray cycle on reconnect', () => {
  const step = triangleGesture();
  step(true, true, 100);
  assert.equal(step(true, false, 500), null);
  assert.equal(step(true, true, 2500), null);
  assert.equal(step(false, true, 2600), null);
  step(true, true, 3000);
  assert.equal(step(false, false, 3200), null);
});

const h = 700;
const w = 1100;
const view = { lat: 22, lng: 12, zoom: 5 };
test('stick moves the surface in all four directions while keeping altitude', () => {
  for (const [x, y] of [[1, 0],[-1, 0],[0, 1],[0, -1]]) {
    const moved = globePadMotion().step(view, x, y, 0, 0.05, h);
    const p = projectLatLng(view.lat, view.lng, moved, w, h);
    assert.ok(x ? (p.x - w / 2) * x > 0 : (p.y - h / 2) * y > 0);
    assert.ok(Math.abs(cameraDistance(view.zoom, view.lat, h) - cameraDistance(moved.zoom, moved.lat, h)) < 1e-8);
  }
});

test('bumper zoom eases at the center, respects both limits and resets cleanly', () => {
  const motion = globePadMotion();
  const near = motion.step(view, 0, 0, 1, 0.05, h);
  assert.ok(near.zoom > view.zoom);
  assert.equal(near.lat, view.lat);
  assert.equal(near.lng, view.lng);
  const coast = motion.step(near, 0, 0, 0, 0.05, h);
  assert.ok(coast.zoom > near.zoom && coast.zoom - near.zoom < near.zoom - view.zoom);
  motion.reset();
  assert.equal(motion.step(coast, 0, 0, 0, 0.05, h), coast);
  const floor = farthestZoom(view.lat, h);
  assert.equal(motion.step({...view, zoom: floor}, 0, 0, -1, 0.05, h).zoom, floor);
  motion.reset();
  assert.equal(motion.step({...view, zoom: GLOBE_ZOOM_MAX}, 0, 0, 1, 0.05, h).zoom, GLOBE_ZOOM_MAX);
});

test('Cross targets the closest visible course and skips offscreen or hidden points', () => {
  const center = { lat: 0, lng: 0, zoom: 10 };
  const away = { lat: 0, lng: 0.1 };
  const close = { lat: 0.02, lng: 0 };
  const hidden = [{lat: 0, lng: 180}, {lat: 2, lng: 0}];
  assert.equal(nearestVisiblePlace(hidden, center, w, h), null);
  assert.equal(nearestVisiblePlace([...hidden, away, close], center, w, h), close);
  const orbit = { ...center, zoom: farthestZoom(0, h) };
  assert.equal(nearestVisiblePlace([{lat: 0, lng: 80}], orbit, w, h), null);
});
