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
