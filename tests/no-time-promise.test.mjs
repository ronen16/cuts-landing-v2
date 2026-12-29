// Two thirds of the leads are not called within a day, so no page promises when (audit 74).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { textHash } from '../tools/edits.mjs';

const ROOT = new URL('../', import.meta.url);
const PROMISE = /תוך 24|מענה תוך|\b24h\b|נחזור אליכם היום/;
const ABOUT_THE_WORK = 'שינויים מקבלים תוך 24 שעות'; // edits to an episode, not an answer to a lead

const read = (name) => readFile(new URL(name, ROOT), 'utf8');
const names = async (folder, rule) => (await readdir(new URL(folder, ROOT)))
  .filter((name) => rule.test(name)).map((name) => `${folder}${name}`);

test('no page and no published text says how soon we answer', async () => {
  const files = [
    ...await names('src/', /\.jsx$/), ...await names('./', /\.html$/),
    ...await names('./', /^live-overrides.*\.json$/),
  ];
  assert.ok(files.length > 15, 'the pages, their sections and the four published files');
  for (const file of files) {
    const text = (await read(file)).replaceAll(ABOUT_THE_WORK, '');
    assert.equal(text.match(PROMISE)?.[0], undefined, file);
  }
});

test('the hero painted before React says what the page then says', async () => {
  const line = 'נחזור אליכם בהקדם';
  assert.ok((await read('src/sections-bold.jsx')).includes(`<span>${line}</span>`));
  assert.ok((await read('prerendered-hero.html')).includes(`p[1]&gt;span[2]#h:${textHash(line)}">${line}</span>`));
});
