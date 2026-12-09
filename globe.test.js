import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cameraDistance, clusterPlaces, dragView, fitClusterZoom, placeSpanM, projectLatLng, tilesForView
} from './globe.js';

function nearly(actual, expected, digits = 2) {
  assert.ok(Math.abs(actual - expected) < 10 ** -digits, `${actual} !~ ${expected}`);
}

test('a closer zoom brings the camera toward the earth', () => {
  const far = cameraDistance(2.35, 0, 800);
  const mid = cameraDistance(8, 40, 800);
  const near = cameraDistance(16, 40, 800);
  assert.ok(far > mid && mid > near, [far, mid, near]);
  assert.ok(near > 1 && near < 1.2, near);
  assert.ok(far > 2, far);
});

test('the look-at point lands in the middle of the screen, and the far side does not', () => {
  const view = { lat: 60.17, lng: 24.94, zoom: 6 };
  const here = projectLatLng(60.17, 24.94, view, 1000, 800);
  nearly(here.x, 500, 0);
  nearly(here.y, 400, 0);
  assert.equal(here.front, true);
  const far = projectLatLng(-60.17, 24.94 + 180, view, 1000, 800);
  assert.equal(far.front, false);
});

test('dragging up moves the view north, dragging right moves it west', () => {
  const view = { lat: 20, lng: 10, zoom: 4 };
  const north = dragView(view, 0, -40, 800);
  assert.ok(north.lat > view.lat, north.lat);
  const west = dragView(view, 40, 0, 800);
  assert.ok(west.lng < view.lng, west.lng);
});

test('markers that overlap on screen become one, and a shared spot stays one', () => {
  const places = [
    { lat: 60, lng: 25, id: 'a' },
    { lat: 60.2, lng: 25.2, id: 'b' },
    { lat: 43.7, lng: 7.3, id: 'c' },
    { lat: 43.7004, lng: 7.3004, id: 'd' }
  ];
  const project = (lat, lng) => ({ x: lng * 100, y: -lat * 100, front: true });
  const wide = clusterPlaces(places, project, 10, 150);
  assert.equal(wide.length, 3);
  const tight = clusterPlaces(places, project, 400, 150);
  assert.equal(tight.length, 2);
  const same = tight.find(c => c.places.some(p => p.id === 'c'));
  assert.equal(same.places.length, 2);
  assert.ok(placeSpanM(same.places) < 150);
});

test('a continent view asks for sharper tiles than the world shell', () => {
  const tiles = tilesForView({ lat: 60, lng: 25, zoom: 6 }, 1280, 720);
  const shell = tiles.filter(t => t.z === 2);
  const detail = tiles.filter(t => t.z > 2);
  assert.equal(shell.length, 16);
  assert.ok(detail.length > 0 && detail.length <= 96, detail.length);
});

test('fitting a spread-out group zooms in until they sit inside the view', () => {
  const places = [
    { lat: 60.1, lng: 24.8 },
    { lat: 60.4, lng: 25.3 }
  ];
  const zoom = fitClusterZoom(places, 1000, 800);
  assert.ok(zoom > 4, zoom);
  const c = { lat: 60.25, lng: 25.05, zoom };
  for (const p of places) {
    const s = projectLatLng(p.lat, p.lng, c, 1000, 800);
    assert.equal(s.front, true);
    assert.ok(Math.hypot(s.x - 500, s.y - 400) < 360, Math.hypot(s.x - 500, s.y - 400));
  }
});
