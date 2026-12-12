import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cameraDistance, clusterPlaces, coastView, dragView, fitClusterZoom, placeSpanM,
  clampViewZoom, farthestZoom, placeAt, projectLatLng, throwVelocity, tilesForView, unprojectLatLng, zoomAbout, zoomAtLat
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

test('the earth follows the pointer, and a rightward drag looks west', () => {
  const view = { lat: 40, lng: 15, zoom: 5 };
  const hit = { lat: 42, lng: 18 };
  const before = projectLatLng(hit.lat, hit.lng, view, 1280, 800);
  const down = dragView(view, 0, 30, 800);
  const afterDown = projectLatLng(hit.lat, hit.lng, down, 1280, 800);
  assert.ok(afterDown.y > before.y, afterDown.y - before.y);
  const right = dragView(view, 30, 0, 800);
  const afterRight = projectLatLng(hit.lat, hit.lng, right, 1280, 800);
  assert.ok(afterRight.x > before.x, afterRight.x - before.x);
  assert.ok(right.lng < view.lng);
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
  const detail = tiles.filter(t => t.z >= 5);
  assert.equal(shell.length, 16);
  assert.ok(detail.length > 0, detail.length);
});

test('zooming in steps the imagery up, including from a wide view', () => {
  const wide = tilesForView({ lat: 55, lng: 12, zoom: 3.2 }, 1280, 800);
  assert.ok(wide.some(t => t.z >= 3));
  const close = tilesForView({ lat: 60, lng: 25, zoom: 10 }, 1280, 800);
  assert.ok(close.some(t => t.z >= 9));
});

test('the middle of the screen is the point you are looking at', () => {
  const view = { lat: 48, lng: 10, zoom: 4 };
  const hit = unprojectLatLng(640, 400, view, 1280, 800);
  nearly(hit.lat, 48, 0);
  nearly(hit.lng, 10, 0);
});

test('zooming keeps the earth point under the cursor', () => {
  const view = { lat: 40, lng: 15, zoom: 4 };
  const sx = 800;
  const sy = 300;
  const before = unprojectLatLng(sx, sy, view, 1280, 800);
  const next = zoomAbout(view, sx, sy, 6, 1280, 800);
  const after = projectLatLng(before.lat, before.lng, next, 1280, 800);
  assert.ok(Math.hypot(after.x - sx, after.y - sy) < 4, Math.hypot(after.x - sx, after.y - sy));
});

test('a flick keeps the earth turning, then eases off', () => {
  const flung = throwVelocity([
    { t: 0, x: 0, y: 0 },
    { t: 80, x: 120, y: -40 }
  ]);
  assert.ok(flung.vx > 0 && flung.vy < 0);
  let view = { lat: 20, lng: 10, zoom: 4 };
  let vel = flung;
  const startLng = view.lng;
  for (let i = 0; i < 20; i++) {
    const step = coastView(view, vel, 1 / 60, 800);
    view = step.view;
    vel = step.vel;
  }
  assert.ok(view.lng < startLng);
  const mid = Math.hypot(vel.vx, vel.vy);
  for (let i = 0; i < 80; i++) {
    const step = coastView(view, vel, 1 / 60, 800);
    view = step.view;
    vel = step.vel;
  }
  assert.ok(Math.hypot(vel.vx, vel.vy) < mid * 0.5);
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

test('turning the earth toward a pole keeps the camera at the same height', () => {
  const H = 900;
  for (const zoom of [3.2, 5, 9]) {
    let view = { lat: 10, lng: 20, zoom };
    const start = cameraDistance(view.zoom, view.lat, H);
    for (let i = 0; i < 20000 && view.lat < 70; i++) view = dragView(view, 0, 60, H);
    assert.ok(view.lat >= 70, `reached ${view.lat}`);
    const end = cameraDistance(view.zoom, view.lat, H);
    assert.ok(Math.abs(end - start) / (start - 1) < 1e-6, `height ${start} -> ${end} at zoom ${zoom}`);
  }
});

test('the farthest view is as far out over a pole as over the equator', () => {
  const H = 900;
  const eq = cameraDistance(clampViewZoom(0, 0, H), 0, H);
  const north = cameraDistance(clampViewZoom(0, 80, H), 80, H);
  assert.ok(Math.abs(eq - north) < 1e-6, `${eq} vs ${north}`);
  assert.ok(Math.abs(zoomAtLat(5, 0, 60) - (5 - 1)) < 1e-9);
});

test('a finger keeps the ground it went down on under it, far out and close in', () => {
  const W = 1180, H = 820;
  for (const zoom of [farthestZoom(30, H) + 0.2, 6, 14]) {
    const view = { lat: 30, lng: 10, zoom };
    const anchor = unprojectLatLng(560, 380, view, W, H);
    assert.ok(anchor);
    const r = placeAt(view, anchor, 640, 300, view.zoom, W, H);
    assert.ok(r.err < 1, `misses by ${r.err} at zoom ${zoom}`);
    const p = projectLatLng(anchor.lat, anchor.lng, r.view, W, H);
    assert.ok(Math.hypot(p.x - 640, p.y - 300) < 1);
    const before = cameraDistance(view.zoom, view.lat, H);
    const after = cameraDistance(r.view.zoom, r.view.lat, H);
    assert.ok(Math.abs(after - before) / (before - 1) < 1e-6, 'same height');
  }
});

test('two fingers zoom and pan about the point between them', () => {
  const W = 1180, H = 820;
  const view = { lat: 61, lng: 24, zoom: 7 };
  const anchor = unprojectLatLng(500, 420, view, W, H);
  const r = placeAt(view, anchor, 620, 360, 8.5, W, H);
  assert.ok(r.err < 1, `misses by ${r.err}`);
  assert.ok(Math.abs(r.view.zoom - zoomAtLat(8.5, view.lat, r.view.lat)) < 1e-9);
});
