// The headline follows the ad's utm_content, and only for a profession we wrote.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

globalThis.window = { location: { search: '' } };
new Function(await fs.readFile(new URL('../src/audience.js', import.meta.url), 'utf8'))();
const greeting = (content) => window.__cutsHeadlineOf(`?utm_source=fb&utm_content=${content}`)?.greeting;

test('a profession named in utm_content gets its own greeting', () => {
  assert.equal(greeting('finance'), 'היי אנשי פיננסים,');
  assert.equal(greeting('lawyers'), 'היי עורכי דין,');
  assert.equal(greeting('realestate'), 'היי נדל״ניסטים,');
});

test('an ad name that holds the word works too', () => {
  assert.equal(greeting('26-Finance-price'), 'היי אנשי פיננסים,');
  assert.equal(greeting('24_lawyers_no-price'), 'היי עורכי דין,');
});

test('anything else keeps the usual headline', () => {
  for (const other of ['', 'studio-episode', '120211234567890', 'refinanced', 'constructor', '__proto__']) {
    assert.equal(greeting(other), undefined, other);
  }
  assert.equal(window.__cutsHeadlineOf(''), null);
});
