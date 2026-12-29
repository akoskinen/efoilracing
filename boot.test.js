// Every local module the pages load must be in boot.js MODULES, or a browser
// could run a cached old copy of it next to newer files after a push.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function modulesOf(entries) {
  const seen = new Set();
  const walk = (f) => {
    if (seen.has(f)) return;
    seen.add(f);
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/(?:from\s*|import\s*\(\s*)["'](\.\/[^"']+)["']/g)) {
      const p = path.normalize(path.join(path.dirname(f), m[1]));
      if (!p.startsWith('lib/')) walk(p);
    }
  };
  entries.forEach(walk);
  return seen;
}

test('boot.js lists every module the pages import', () => {
  const boot = fs.readFileSync('boot.js', 'utf8');
  const listed = new Set([...boot.match(/var MODULES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]));
  for (const f of modulesOf(['engine.js', 'designer.js'])) {
    assert.ok(listed.has(f), `${f} is imported but missing from MODULES in boot.js`);
  }
});

test('the pages start through boot.js', () => {
  for (const [page, entry] of [['index.html', 'engine.js'], ['designer.html', 'designer.js']]) {
    const html = fs.readFileSync(page, 'utf8');
    assert.ok(html.includes('src="boot.js"'), `${page} loads boot.js`);
    assert.ok(html.includes(`bootModules('${entry}')`), `${page} starts ${entry}`);
    assert.ok(!html.includes(`type="module" src="${entry}"`), `${page} no longer loads ${entry} directly`);
  }
});

test('the game code is asked for at once, and before the sounds', () => {
  const boot = fs.readFileSync('boot.js', 'utf8');
  const list = name => [...boot.match(new RegExp(`var ${name} = \\[([\\s\\S]*?)\\];`))[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  const game = modulesOf(['engine.js']);
  const skipped = list('DESIGNER_ONLY');
  assert.deepEqual(list('MODULES').filter(f => !game.has(f)).sort(), [...skipped].sort());
  // lib/ files, and what those import in turn.
  const libs = new Set();
  const walk = f => {
    if (libs.has(f)) return;
    libs.add(f);
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/from\s*["'](\.[^"']+)["']/g)) walk(path.normalize(path.join(path.dirname(f), m[1])));
  };
  for (const f of game) for (const m of fs.readFileSync(f, 'utf8').matchAll(/from\s*["']\.\/(lib\/[^"']+)["']/g)) walk(m[1]);
  assert.deepEqual(list('GAME_LIBS').sort(), [...libs].sort());
  const html = fs.readFileSync('index.html', 'utf8');
  for (const m of html.matchAll(/<audio [^>]*>/g)) assert.match(m[0], /preload="none"/);
});
