// The brand on every page a visitor gets: plain grounds, its own colours, Michal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pageFiles } from './page-scope.mjs';

const read = (name) => readFile(new URL(`../${name}`, import.meta.url), 'utf8');

const PAGES = ['404.html', 'thank-you.html', 'terms.html', 'privacy.html', 'accessibility.html', 'index.html'];
const BRAND = ['#FFDE1F', '#272727', '#FFFFFF', '#808080', '#141210', '#1B1B1B', '#E5484D'];
// The accessibility widget's contrast and light modes, which the visitor turns on.
const MODES = [...BRAND, '#FFF', '#000'];
// The editor is a tool of ours and no visitor sees it.
const EDITOR = /\/\* ===== The editor[\s\S]*?(?=\/\* ===== Accessibility widget)/;
const OF_THE_EDITOR = ['src/admin.jsx', 'src/app.jsx', 'src/interactions.js', 'src/heatmap.js'];

async function served() {
  const files = [...PAGES, ...(await pageFiles()).filter((name) => !OF_THE_EDITOR.includes(name))];
  const texts = await Promise.all(files.map(async (name) => [name, await read(name)]));
  return [...texts, ['styles.css', (await read('styles.css')).replace(EDITOR, '')]];
}

test('nothing glows, fades between colours or keeps the old fonts', async () => {
  for (const [name, text] of await served()) {
    assert.doesNotMatch(text, /gradient\(|(?:box|text)-shadow|(?<!\.)blur\(|FbTypograph|Heebo|fonts\.googleapis/, name);
  }
});

test('every colour is one of the brand, and solid', async () => {
  for (const [name, text] of await served()) {
    const allowed = name === 'src/accessibility.jsx' ? MODES : BRAND;
    for (const colour of text.replaceAll('%23', '#').match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi) || []) {
      assert.ok(allowed.includes(colour.toUpperCase()), `${name}: ${colour}`);
    }
    assert.doesNotMatch(text, /\b(?:rgba?|hsla?)\(/, name);
  }
});

test('no arrow and no long dash in what a visitor reads', async () => {
  for (const [name, text] of await served()) {
    const read = text.replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|\/\*[\s\S]*?\*\/|^\s*\/\/.*$|\s\/\/ .*$/gm, '');
    assert.doesNotMatch(read, /[←→↑↓↗↘⬇➜—–]/, name);
  }
});
