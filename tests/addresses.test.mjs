// The addresses of the page's neighbours, and what the move to lp.cuts.co.il asks of them (audit 26).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { ADDRESSES, INTERVIEW_ORIGINS } from '../lib/addresses.js';
import { fakeRes } from './fake-store.mjs';

const ROOT = new URL('../', import.meta.url);
const OURS = /https:\/\/((?:[\w-]+\.)*cuts\.co\.il|cuts-[\w-]+\.vercel\.app)/g;
const read = (name) => readFile(new URL(name, ROOT), 'utf8');
const names = async (folder, rule) => (await readdir(new URL(folder, ROOT)))
  .filter((name) => rule.test(name)).map((name) => `${folder}${name}`);

const known = new Set([...Object.values(ADDRESSES), ...INTERVIEW_ORIGINS]);
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test('the server takes every address of ours from the one list', async () => {
  for (const file of [...await names('api/', /\.js$/), 'lib/portal-lead.js']) {
    assert.deepEqual((await read(file)).match(OURS), null, file);
  }
});

test('an address written in the page itself is on the list', async () => {
  for (const file of [...await names('src/', /\.(jsx|js)$/), ...await names('./', /\.html$/)]) {
    for (const [address] of (await read(file)).matchAll(OURS)) assert.ok(known.has(address), `${file}: ${address}`);
  }
});

test('the interview page may send leads from its new address and from the old ones', async () => {
  const { default: handler } = await import('../api/interview-lead.js');
  const allowed = async (origin) => {
    const res = fakeRes();
    await handler({ method: 'OPTIONS', headers: { origin } }, res);
    return res.headers['Access-Control-Allow-Origin'];
  };
  for (const origin of [
    'https://interview.cuts.co.il', 'https://cuts-interview.vercel.app',
    'https://cuts-interview-cuts-projects1.vercel.app',
  ]) assert.equal(await allowed(origin), origin);
  assert.equal(await allowed('https://example.com'), undefined);
});

test('only the main address is open to Google', async () => {
  const { headers } = JSON.parse(await read('vercel.json'));
  const rule = headers.find((one) => one.headers.some((h) => h.key === 'X-Robots-Tag'));
  assert.deepEqual(rule.headers, [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }]);
  assert.equal(rule.source, '/(.*)');
  const [{ type, value }, ...more] = rule.missing;
  assert.deepEqual([type, more], ['host', []]);
  const open = (host) => new RegExp(`^${value}$`).test(host);
  assert.deepEqual(['www.cuts.co.il', 'lp.cuts.co.il', 'cuts-landing-v2.vercel.app'].map(open), [true, false, false]);
});

test('Meta hears which page sent the lead', async () => {
  const { default: handler } = await import('../api/lead.js');
  Object.assign(process.env, {
    META_CAPI_ENABLED: '1', META_CAPI_TOKEN: 't', META_PIXEL_ID: '1', CRM_API_TOKEN: 'c',
  });
  let sent;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('graph.facebook.com')) [sent] = JSON.parse(init.body.get('data'));
    return Response.json({ ok: true, item: { id: 1 }, events_received: 1 }, { status: 201 });
  };
  const from = async (headers, extra = {}) => {
    const data = { full_name: 'ישראל ישראלי', phone_number: '050-000-0001' };
    await handler({ method: 'POST', headers, body: { data, client_id: 'c-1', ...extra } }, fakeRes());
    return sent.event_source_url;
  };
  try {
    assert.equal(await from({ origin: 'https://lp.cuts.co.il' }), 'https://lp.cuts.co.il/');
    assert.equal(await from({ origin: 'https://www.cuts.co.il' }), 'https://www.cuts.co.il/');
    assert.equal(await from({}, { page_url: 'https://www.cuts.co.il/contact' }), 'https://www.cuts.co.il/contact');
    assert.equal(await from({ origin: 'https://example.com' }), 'https://www.cuts.co.il/');
  } finally {
    for (const key of ['META_CAPI_ENABLED', 'META_CAPI_TOKEN', 'META_PIXEL_ID', 'CRM_API_TOKEN']) {
      delete process.env[key];
    }
  }
});

test('the owner is not named on a page: the business is', async () => {
  const pages = [...await names('./', /\.html$/), ...await names('src/', /\.(jsx|js)$/)];
  for (const page of pages) assert.doesNotMatch(await read(page), /סטוליאר|רונן|Stolyar|Ronen/, page);
  for (const page of ['terms.html', 'privacy.html', 'src/legal.jsx']) {
    assert.match(await read(page), /העסק CUTS, עוסק מורשה \d{9}, שחם 8, פתח תקווה/, page);
  }
});
