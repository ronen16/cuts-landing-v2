// A wrong address answers with a page of ours in Hebrew, at any depth of address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const read = (name) => readFile(new URL(name, ROOT), 'utf8');

test('the not-found page is in Hebrew, out of search, and has a way back', async () => {
  const page = await read('404.html');
  assert.match(page, /<html lang="he" dir="rtl">/);
  assert.match(page, /<meta name="robots" content="noindex" \/>/);
  assert.match(page, /<a class="back" href="\/">חזרה לדף הראשי<\/a>/);
});

test('every file it asks for is ours and named from the root', async () => {
  const page = await read('404.html');
  const links = [...page.matchAll(/(?:\s(?:href|src)="|url\(')([^"']+)/g)].map(([, link]) => link);
  assert.ok(links.length > 5);
  for (const link of links.filter((one) => one !== '/')) {
    assert.ok(link.startsWith('/'), link);
    await access(new URL(link.slice(1), ROOT));
  }
});

test('the build ships it, with the font it is written in', async () => {
  const build = await read('build.mjs');
  assert.match(build, /"404\.html"/);
  assert.match(build, /Reisinger-Michal-/);
});
