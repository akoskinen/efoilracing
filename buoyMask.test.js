import test from 'node:test';
import assert from 'node:assert/strict';
import { outline } from './chaseBuoys3d.js';
import { buoysBefore, shareLayers } from './chaseBoard3d.js';
import { makeCamera, projectHeight, depthAt } from './chaseCam.js';

test('the outline goes round the outermost points', () => {
  const o = outline([[0, 0], [4, 0], [4, 4], [0, 4], [2, 2], [1, 3], [2, 0]].map(([x, y]) => ({ x, y })));
  assert.deepEqual(o.map(p => `${p.x},${p.y}`).sort(), ['0,0', '0,4', '4,0', '4,4']);
  assert.deepEqual(outline([{ x: 1, y: 1 }]), []);
});

test('only a buoy before the board, and over it on the screen, can hide it', () => {
  // Looking along +x from behind, 4 px to the metre.
  const cam = makeCamera({ lx: 0, ly: 0, scale: 1, pitch: 1.35, bearing: 0, viewW: 1000, viewH: 700, distance: 60 });
  const pose = { x: 20, y: 0 };
  const p = projectHeight(cam, pose.x, pose.y, 0);
  const d = depthAt(cam, pose.x, pose.y, 0);
  const box = { x0: p.x - 40, y0: p.y - 40, bw: 80, bh: 60, minD: d - 4, maxD: d + 4 };
  const at = (x, y) => buoysBefore(cam, box, pose, [{ x, y, facing: 0 }], 6).length;
  assert.equal(at(0, 0), 1, 'between');
  assert.equal(at(60, 0), 0, 'behind it');
  assert.equal(at(0, 60), 0, 'off to the side');
  assert.equal(at(-400, 0), 0, 'behind the eye');
});

const job = (name, under, alpha = 1) => ({ name, pose: { under, alpha } });
const layers = jobs => shareLayers(jobs).map(j => [j.name, ...(j.over || []).map(o => o.name)].join('+'));

test('under water all boards share one picture, in the order they are painted', () => {
  assert.deepEqual(layers([job('far', {}), job('mid', {}), job('near', {})]), ['far+mid+near']);
});

test('a fading board keeps its own picture, and so does every board above water', () => {
  assert.deepEqual(layers([job('a', {}), job('fading', {}, 0.5), job('b', {}), job('c', {})]), ['a', 'fading', 'b+c']);
  assert.deepEqual(layers([job('a', null), job('b', null)]), ['a', 'b']);
});
