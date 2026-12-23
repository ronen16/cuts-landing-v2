// The page a lead was sent from is written on its card, beside the network (audit 82).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fakeRes, fakeStore } from './fake-store.mjs';

process.env.SUPABASE_URL = 'https://store.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
const { default: handler } = await import('../api/lead.js');

const PLACE = 'text_mm28pjva';
const realFetch = globalThis.fetch;
let store;
let made;

beforeEach(() => {
  store = fakeStore();
  made = [];
  process.env.CRM_API_TOKEN = 'cuts_crm_test';
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('/rest/v1/landing_leads')) return store.answer(url, init);
    if (String(url).includes('/crm/api/v1/')) {
      made.push(JSON.parse(init.body));
      return Response.json({ ok: true, item: { id: 9300000101 } }, { status: 201 });
    }
    return Response.json({});
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.CRM_API_TOKEN;
});

async function send(body) {
  const res = fakeRes();
  await handler({
    method: 'POST',
    headers: {},
    body: { data: { full_name: 'ישראל ישראלי', phone_number: '050-000-0001' }, client_id: 'cid-1', ...body },
  }, res);
  assert.equal(res.statusCode, 200);
  return { cell: made[0].values[PLACE], row: store.rows.get('cid-1') };
}

test('a lead of the site carries its page to the card', async () => {
  const { cell, row } = await send({
    site: 'website', platform: 'אורגני', page_name: 'השכרת אולפן',
    page_url: 'https://www.cuts.co.il/services/studio-rental',
  });
  assert.equal(cell, 'אורגני · השכרת אולפן');
  // The portal enters a lead that got stuck from this row, in the same words (audit 70).
  assert.equal(row.platform, cell);
});

test('a lead from an ad says the ads page beside the network', async () => {
  const { cell } = await send({
    platform: 'Instagram', page_name: 'דף הנחיתה', attribution: { utm_source: 'ig' },
  });
  assert.equal(cell, 'Instagram · דף הנחיתה');
});

test('with no ad, the source of the ads page already names it', async () => {
  const { cell } = await send({ platform: 'אורגני', page_name: 'דף הנחיתה' });
  assert.equal(cell, 'אורגני');
});

test('a form that does not name its page, or names it with junk, still sends its lead', async () => {
  const { cell } = await send({ site: 'website', platform: 'Google' });
  assert.equal(cell, 'Google');
  store.rows.clear();
  made = [];
  const long = await send({ site: 'website', page_name: `  מאמר\n  ${'א'.repeat(200)}` });
  assert.match(long.cell, /^אורגני · מאמר א+$/);
  assert.equal(long.cell.length, 'אורגני · '.length + 60);
});

test('the ads page names itself and its address', async () => {
  const page = await readFile(new URL('../src/primitives.jsx', import.meta.url), 'utf8');
  assert.match(page, /page_name: +"דף הנחיתה"/);
  assert.match(page, /page_url: +window\.location\.origin \+ window\.location\.pathname/);
});

test("the thank-you page's address carries the lead's id and nothing of who it is", async () => {
  const form = await readFile(new URL('../src/primitives.jsx', import.meta.url), 'utf8');
  const [, query] = form.match(/const goThankYou = \(\) => \{\s*const query = (.*);/);
  assert.equal(query, '"?cid=" + encodeURIComponent(clientId)');
});
