// The name in the browser's tab and in a shared link: its parts are split by a bar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);

test('no page has a long dash in its title', async () => {
  const pages = (await readdir(ROOT)).filter((name) => name.endsWith('.html') && name !== 'prerendered-hero.html');
  assert.ok(pages.length > 5);
  for (const name of pages) {
    const [, title] = (await readFile(new URL(name, ROOT), 'utf8')).match(/<title>([^<]+)<\/title>/);
    assert.doesNotMatch(title, /[–—]/, name);
    assert.match(title, /(^Cuts \| | \| Cuts$)/, name);
  }
});
