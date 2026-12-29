// The headline and the line under it are written in one file, and a build carries them everywhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { parse } from 'node-html-parser';
import { buildPreheroBlock } from '../tools/inject-hero.mjs';
import { openPage } from './page-scope.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (name) => readFile(new URL(name, ROOT), 'utf8');

test('no other file of the page repeats them', async () => {
  const { title, line } = (await openPage())('window.__cutsHeadline');
  const files = (await readdir(new URL('src/', ROOT))).map((name) => `src/${name}`)
    .filter((name) => name !== 'src/headline.js');
  for (const name of [...files, 'index.html']) {
    const text = await read(name);
    assert.ok(!text.includes(title) && !text.includes(line), name);
  }
});

test('the first screen painted before React carries them', async () => {
  const { title, line } = (await openPage())('window.__cutsHeadline');
  const painted = parse((await buildPreheroBlock()).html);
  assert.equal(painted.querySelector('.hero__title').text, title);
  assert.equal(painted.querySelector('.hero__line').text, line);
  assert.equal(painted.querySelectorAll('[data-edit-id]').length, 0);
});
