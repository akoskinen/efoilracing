import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nextLine } from './padMenu.js';
import { heldSteps, nextBox } from './padFocus.js';
import { PAD_HINTS, PAD_ICONS, padCss, padLabel } from './padIcons.js';

const run = () => {};

test('the menu goes past what cannot be picked, round the end, and stays when nothing can', () => {
  const lines = [{ head: 'A' }, { label: 'a', run }, { label: 'b', run, off: 'after the lap' }, { label: 'c', page: run }, { text: 'd' }];
  assert.equal(nextLine(lines, -1, 1), 1);
  assert.equal(nextLine(lines, 1, 1), 3);
  assert.equal(nextLine(lines, 3, 1), 1);
  assert.equal(nextLine(lines, 1, -1), 3);
  assert.equal(nextLine([{ text: 'a' }, { text: 'b' }], -1, 1), -1);
});

test('the D-pad goes to the nearest button that way', () => {
  const at = (x, y, w = 60, h = 40) => ({ x, y, w, h });
  // Two rows of a table, each with a small and a large button, under a row of filters.
  const all = [at(0, 0), at(80, 0), at(300, 0), at(200, 100, 40), at(300, 100), at(200, 160, 40), at(300, 160)];
  assert.equal(nextBox(all, all[4], 'down'), 6);
  assert.equal(nextBox(all, all[6], 'left'), 5);
  assert.equal(nextBox(all, all[4], 'up'), 2);
  assert.equal(nextBox(all, all[2], 'left'), 1);
  assert.equal(nextBox(all, all[6], 'right'), -1);
  assert.equal(nextBox(all, all[6], 'down'), -1);
  // Sideways it stays on its line.
  assert.equal(nextBox([at(0, 0), at(100, 60)], at(0, 0), 'right'), -1);
});

test('a held direction waits, then runs on', () => {
  const step = heldSteps(400, 100);
  const down = { down: true };
  assert.equal(step(down, 0), 'down');
  assert.equal(step(down, 300), '');
  assert.equal(step(down, 410), 'down');
  assert.equal(step(down, 450), '');
  assert.equal(step(down, 520), 'down');
  assert.equal(step({ up: true }, 530), 'up');
  assert.equal(step({}, 540), '');
  assert.equal(step(down, 550), 'down');
});

test('every button shown on the page exists, and so does the control it stands by', () => {
  const page = readFileSync(new URL('./index.html', import.meta.url), 'utf8') + readFileSync(new URL('./highscores.js', import.meta.url), 'utf8') +
    readFileSync(new URL('./engine.js', import.meta.url), 'utf8');
  for (const [where, icon] of PAD_HINTS) {
    assert.ok(PAD_ICONS.includes(icon), icon);
    for (const [, name] of where.matchAll(/[#.]([A-Za-z][\w-]*)/g)) {
      if (name === 'pad-at') continue;
      assert.ok(page.includes(name), `${name} is not on the page`);
    }
  }
  // Without a controller nothing of it shows.
  for (const line of padCss().split('\n')) assert.match(line, /^\.padIcon|^body[^ ]*\.pad-connected/);
});

test('a key makes room for the button that does the same, and only for that', () => {
  assert.equal(padLabel('G Next lap', true), 'Next lap');
  assert.equal(padLabel('G Next lap', false), 'G Next lap');
  assert.equal(padLabel('M Music', true), 'M Music');
  assert.equal(padLabel('Hide path', true), 'Hide path');
});
