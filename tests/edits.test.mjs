// The editor names a changed element, and the build tools read those names without a browser. The
// two have to name it the same way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { textHash, withoutOldEdits } from '../tools/edits.mjs';
import { openPage } from './page-scope.mjs';

test('the tools hash words exactly as the editor does', async () => {
  const ask = await openPage();
  for (const words of ['', 'בואו נדבר', '  רווחים בקצוות  ', 'א'.repeat(90), 'חיוך 🙂 ועוד']) {
    assert.equal(textHash(words), ask(`textHash(${JSON.stringify(words)})`), words);
  }
});

test('a change made in the editor today is served, and one from the old page is not', async () => {
  const ask = await openPage();
  const now = {
    [`${ask('SECTION_ANCHOR')}hero>section[0]>div[0]>h1[0]#h:00000001`]: 'כותרת',
    [`${ask('PAGE_ANCHOR')}>div[0]>nav[0]>button[0]#h:00000002`]: 'כפתור',
  };
  const old = { 'sec:hero>section[0]>h1[0]#h:00000001': 'ישן', 'root>div[0]>nav[0]#h:00000002': 'ישן' };
  const published = { overrides: { ...old, ...now }, elementOffsetsMobile: old, hiddenSections: ['faq'] };
  assert.deepEqual(withoutOldEdits(published), {
    overrides: now, overridesDesktop: {}, overridesMobile: {},
    elementOffsets: {}, elementOffsetsDesktop: {}, elementOffsetsMobile: {}, hiddenSections: ['faq'],
  });
});

test('everything else that was published goes on as it was', async () => {
  const published = JSON.parse(await readFile(new URL('../live-overrides-c.json', import.meta.url), 'utf8'));
  const served = withoutOldEdits(published);
  for (const [name, value] of Object.entries(published)) {
    if (!/^(overrides|elementOffsets)/.test(name)) assert.deepEqual(served[name], value, name);
  }
});
