import test from 'node:test';
import assert from 'node:assert/strict';
import { keyIsForField } from './keyFocus.js';
import { buzz } from './haptics.js';

const input = type => ({ tagName: 'INPUT', type });

test('text fields keep their keys', () => {
  for (const el of [input('text'), input('search'), { tagName: 'TEXTAREA' }, { tagName: 'SELECT' }, { tagName: 'DIV', isContentEditable: true }]) {
    for (const key of ['c', 'b', ' ', 'ArrowLeft']) assert.equal(keyIsForField(el, key), true, el.tagName);
  }
});

test('nothing else takes the keys from the game', () => {
  for (const el of [null, { tagName: 'BODY' }, { tagName: 'BUTTON' }, input('checkbox'), input('file')]) {
    for (const key of ['c', 'm', 'Escape', 'ArrowUp']) assert.equal(keyIsForField(el, key), false);
  }
});

test('a slider moves with the arrows and leaves the letters to the game', () => {
  assert.equal(keyIsForField(input('range'), 'ArrowLeft'), true);
  assert.equal(keyIsForField(input('range'), 'Home'), true);
  assert.equal(keyIsForField(input('range'), 'c'), false);
  assert.equal(keyIsForField(input('range'), 's'), false);
});

test('a buzz gives the focus back', t => {
  // As in Safari, where a label's click puts the focus on its switch.
  const doc = { activeElement: 'body', body: { append() {} } };
  doc.createElement = () => {
    const el = { style: {}, setAttribute() {}, addEventListener() {}, append(c) { this.firstChild = c; } };
    el.click = () => { doc.activeElement = el.firstChild; };
    el.blur = () => { if (doc.activeElement === el) doc.activeElement = 'body'; };
    return el;
  };
  const had = ['document', 'navigator'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => { for (const [k, d] of had) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k]; });
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
  buzz();
  assert.equal(doc.activeElement, 'body');
});
