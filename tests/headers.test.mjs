// The protection headers every answer carries, and what they must leave alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const read = (name) => readFile(new URL(name, ROOT), 'utf8');

async function everyAnswer() {
  const { headers } = JSON.parse(await read('vercel.json'));
  const always = headers.filter((rule) => rule.source === '/(.*)' && !rule.has && !rule.missing);
  return new Map(always.flatMap((rule) => rule.headers).map(({ key, value }) => [key, value]));
}

test('every address answers with the protection headers', async () => {
  assert.deepEqual(Object.fromEntries(await everyAnswer()), {
    'Strict-Transport-Security': 'max-age=63072000',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy': "frame-ancestors 'self'",
  });
});

test('nothing a page asks for is turned off', async () => {
  const off = (await everyAnswer()).get('Permissions-Policy').split(', ').map((one) => one.replace('=()', ''));
  const sources = (await readdir(new URL('src/', ROOT))).map((name) => `src/${name}`);
  for (const name of [...sources, 'heatmap-viewer.html']) {
    for (const [, asked] of (await read(name)).matchAll(/\b(?:allow=|_ALLOW =\s*)"([^"]+)"/g)) {
      for (const feature of asked.split(/;\s*/)) assert.ok(!off.includes(feature), `${name}: ${feature}`);
    }
  }
});

// The heatmap lays its map over the page itself, in a frame of the same address.
test('the heatmap viewer frames an address of its own', async () => {
  const viewer = await read('heatmap-viewer.html');
  const framed = [...viewer.matchAll(/\.src = ([^;]+);/g)].map(([, address]) => address);
  assert.ok(framed.length > 0);
  for (const address of framed) assert.doesNotMatch(address, /https?:/);
});
