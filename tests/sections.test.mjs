// What a visitor meets, in which order, and that the page's files live together in one scope.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openPage, pageFiles } from './page-scope.mjs';

const read = (name) => readFile(new URL(`../${name}`, import.meta.url), 'utf8');

test('the page loads: no two of its files give one name to two things', async () => {
  assert.ok((await openPage())('typeof BoldVariation === "function" && typeof App === "function"'));
});

test('the build compiles the files the page loads, in the same order', async () => {
  const [, list] = (await read('build.mjs')).match(/const JSX = \[([\s\S]*?)\];/);
  const built = [...list.matchAll(/"([^"]+)"/g)].map(([, name]) => `src/${name}.jsx`);
  assert.deepEqual(built, (await pageFiles()).filter((name) => name.endsWith('.jsx')));
});

test('the first form comes after three recommendations, and the others right after it', async () => {
  const ask = await openPage();
  const opening = ['hero', 'social-proof', 'mini-lead-1', 'social-proof-more'];
  assert.deepEqual([...ask('DEFAULT_SECTIONS.map((one) => one.id)')].slice(0, 4), opening);
  assert.equal(ask('CLIPS_BEFORE_FORM'), 3);
  // An order published before that split names no "social-proof-more".
  for (const name of ['', '-b', '-c', '-d'].map((letter) => `live-overrides${letter}.json`)) {
    const { sectionOrder } = JSON.parse(await read(name));
    const shown = [...ask(`inPublishedOrder(${JSON.stringify(sectionOrder)}).map((one) => one.id)`)];
    assert.deepEqual(shown.slice(0, 4), opening, name);
    assert.deepEqual(shown.filter((id) => id !== 'social-proof-more'), sectionOrder, name);
  }
});

test('a published order that names sections we no longer have still shows ours, once each', async () => {
  const ask = await openPage();
  const all = [...ask('DEFAULT_SECTIONS.map((one) => one.id)')].sort();
  for (const order of [[], null, ['gone'], ['faq', 'faq', 'hero', 'gone'], ['final-cta']]) {
    const shown = [...ask(`inPublishedOrder(${JSON.stringify(order)}).map((one) => one.id)`)];
    assert.deepEqual(shown.sort(), all, JSON.stringify(order));
  }
});

test('a phone number is taken as a phone fills it in by itself', async () => {
  const ask = await openPage();
  for (const [typed, digits] of [
    ['050-000-0001', '0500000001'], ['+972 50-000-0001', '0500000001'],
    ['00972500000001', '0500000001'], ['972 (0)50 0000001', '0500000001'], ['05', '05'], ['', ''],
  ]) assert.equal(ask(`phoneDigits(${JSON.stringify(typed)})`), digits, typed);
});
