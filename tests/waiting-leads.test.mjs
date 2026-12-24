// POST /api/waiting-leads: the leads that were stored and never reached the CRM go to the portal in
// one request, and the ones it says are on its board are written down as landed.
import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStore, fakeRes } from './fake-store.mjs';

process.env.SUPABASE_URL = 'https://store.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
const { default: handler, config } = await import('../api/waiting-leads.js');

const MINUTE = 60000;
const DAY = 24 * 60 * MINUTE;
const LOOK_BACK = 30 * DAY;
const CARD = 9300000101;
const NAME = 'דנה בדיקה';
const realFetch = globalThis.fetch;
let store;
let portal;     // how the portal answers the rows it gets
let asked;      // every request the portal got
let heard;      // every word that was logged or answered

const ago = (ms) => new Date(Date.now() - ms).toISOString();
const onBoard = (leads) => Response.json({ ok: true, leads });
const kept = (id) => [store.rows.get(id).monday_item_id, store.rows.get(id).status];

// A lead of the ads page whose second half failed, as api/lead.js keeps it.
const lead = (id, extra = {}) => ({
  client_id: id, full_name: NAME, phone: '050-000-0001', phone_normalized: '972500000001',
  email: null, platform: 'fb · דף הנחיתה', source: 'מטא', ad_name: 'מודעה 3',
  adset_name: 'בעלי עסקים', campaign_name: 'דצמבר', ab_variant: 'c', status: 'portal_failed',
  created_at: ago(6 * MINUTE), attribution: { fbclid: 'click' },
  raw: { site: 'website', page_url: 'https://lp.cuts.co.il/c', data: { full_name: NAME } },
  ...extra,
});

async function knock(method = 'POST') {
  const res = fakeRes();
  await handler({ method, headers: {}, query: {} }, res);
  heard.push(JSON.stringify(res.body));
  return res;
}

beforeEach(() => {
  store = fakeStore();
  asked = [];
  heard = [];
  portal = (rows) => onBoard(Object.fromEntries(rows.map((row, n) => [row.client_id, CARD + n])));
  process.env.CRM_API_TOKEN = 'cuts_crm_test';
  for (const level of ['log', 'error', 'warn']) {
    mock.method(console, level, (...parts) => heard.push(parts.join(' ')));
  }
  globalThis.fetch = async (url, init = {}) => {
    const address = String(url);
    if (address.startsWith('https://store.test/')) return store.answer(address, init);
    asked.push({ address, init });
    return portal(JSON.parse(init.body).rows);
  };
});

afterEach(() => {
  mock.restoreAll();
  globalThis.fetch = realFetch;
  delete process.env.CRM_API_TOKEN;
  // After every case here: neither the log nor the answer says who is waiting.
  assert.doesNotMatch(heard.join('\n'), /דנה|בדיקה|cid-|500000001|93000001/);
});

test('with nobody waiting the portal is not asked', async () => {
  store.put(lead('cid-in', { monday_item_id: '9300000100', status: 'monday_ok' }));
  store.put(lead('cid-twice', { status: 'dup_phone' }));
  store.put(lead('cid-now', { status: 'received', created_at: ago(4 * MINUTE) }));
  store.put(lead('cid-old', { created_at: ago(LOOK_BACK + MINUTE) }));
  const res = await knock();
  assert.deepEqual([res.statusCode, res.body], [200, { ok: true, waiting: 0 }]);
  assert.equal(asked.length, 0);
});

test('the waiting go out in one request, oldest first, and are marked as landed', async () => {
  const [soon, long] = [ago(6 * MINUTE), ago(LOOK_BACK - MINUTE)];
  store.put(lead('cid-ads', { created_at: soon }));
  store.put(lead('cid-interview', {
    platform: 'ig', ab_variant: 'interview', status: 'make_ok', created_at: long,
    attribution: { page: 'https://interview.cuts.co.il/' }, raw: { stage: 'lead' },
  }));
  const res = await knock();

  assert.equal(asked.length, 1);
  const [{ address, init }] = asked;
  assert.equal(address, 'https://portal.cuts.co.il/crm/api/v1/site-leads');
  assert.equal(init.method, 'POST');
  assert.deepEqual(init.headers, {
    'Content-Type': 'application/json', Authorization: 'Bearer cuts_crm_test',
  });
  const same = {
    full_name: NAME, phone_normalized: '972500000001', source: 'מטא', ad_name: 'מודעה 3',
    adset_name: 'בעלי עסקים', campaign_name: 'דצמבר',
  };
  assert.deepEqual(JSON.parse(init.body), { rows: [
    {
      ...same, client_id: 'cid-interview', platform: 'ig', ab_variant: 'interview',
      status: 'make_ok', created_at: long,
      site: null, page_url: null, page: 'https://interview.cuts.co.il/',
    },
    {
      ...same, client_id: 'cid-ads', platform: 'fb · דף הנחיתה', ab_variant: 'c',
      status: 'portal_failed', created_at: soon,
      site: 'website', page_url: 'https://lp.cuts.co.il/c', page: null,
    },
  ] });

  assert.deepEqual([res.statusCode, res.body], [200, { ok: true, waiting: 2, landed: 2 }]);
  assert.deepEqual(kept('cid-interview'), ['9300000101', 'monday_ok']);
  assert.deepEqual(kept('cid-ads'), ['9300000102', 'monday_ok']);
  assert.ok(heard.includes('[waiting-leads] 2 waiting, 2 landed'));
});

test('a lead whose row holds no status is waiting too', async () => {
  store.put(lead('cid-1', { status: null }));
  assert.deepEqual((await knock()).body, { ok: true, waiting: 1, landed: 1 });
});

test('a hundred go at a time, the oldest', async () => {
  for (let n = 0; n <= 100; n += 1) {
    store.put(lead(`cid-${n}`, { created_at: ago(DAY - n * MINUTE) }));
  }
  assert.deepEqual((await knock()).body, { ok: true, waiting: 100, landed: 100 });
  assert.equal(JSON.parse(asked[0].init.body).rows.length, 100);
  assert.deepEqual(kept('cid-100'), [null, 'portal_failed'], 'the newest waits for the next time');
  assert.deepEqual((await knock()).body, { ok: true, waiting: 1, landed: 1 });
});

test('a lead the portal could not enter stays as it was', async () => {
  store.put(lead('cid-1'));
  store.put(lead('cid-2', { status: 'portal_error' }));
  portal = () => onBoard({ 'cid-1': CARD });
  assert.deepEqual((await knock()).body, { ok: true, waiting: 2, landed: 1 });
  assert.deepEqual(kept('cid-1'), ['9300000101', 'monday_ok']);
  assert.deepEqual(kept('cid-2'), [null, 'portal_error']);
  assert.ok(heard.includes('[waiting-leads] 2 waiting, 1 landed'));
});

test('only the number of a card, for a lead that was sent, counts as landed', async () => {
  for (const id of ['cid-1', 'cid-2', 'cid-3']) store.put(lead(id));
  store.put(lead('cid-young', { created_at: ago(MINUTE) }));
  portal = () => onBoard({ 'cid-1': null, 'cid-2': 'pending', 'cid-3': 0, 'cid-young': CARD });
  assert.deepEqual((await knock()).body, { ok: true, waiting: 3, landed: 0 });
  for (const id of store.rows.keys()) assert.deepEqual(kept(id), [null, 'portal_failed']);
});

test('a lead that got its card meanwhile keeps the one it has', async () => {
  store.put(lead('cid-1'));
  portal = () => {
    store.put(lead('cid-1', { monday_item_id: '9300000100', status: 'monday_ok' }));
    return onBoard({ 'cid-1': CARD });
  };
  assert.deepEqual((await knock()).body, { ok: true, waiting: 1, landed: 1 });
  assert.deepEqual(kept('cid-1'), ['9300000100', 'monday_ok']);
});

test('a table that cannot be read is said so, and the portal is not asked', async () => {
  store.put(lead('cid-1'));
  const quoting = { code: '42703', message: `no such column, near (cid-1, ${NAME}, 972500000001)` };
  for (const answer of [
    async () => Response.json({ message: 'down' }, { status: 503 }),
    async () => Response.json(quoting, { status: 400 }),
    async () => new Response(`[{"full_name":${NAME}}]`),
    async () => { throw new DOMException(`took too long: cid-1, ${NAME}`, 'TimeoutError'); },
  ]) {
    store.answer = answer;
    const res = await knock();
    assert.deepEqual([res.statusCode, res.body], [503, { error: 'store-unread' }]);
  }
  assert.equal(asked.length, 0);
});

test('any answer of the portal but a yes, or none at all, leaves the leads waiting', async () => {
  store.put(lead('cid-1'));
  const quoting = { ok: false, error: `cid-1, ${NAME}, 972500000001` };
  for (const answer of [
    () => Response.json(quoting, { status: 403 }),
    () => Response.json(quoting),
    () => Response.json({ ok: true }),
    () => Response.json({ ok: false, leads: { 'cid-1': CARD } }),
    () => Response.json({ ok: true, leads: { 'cid-1': CARD } }, { status: 202 }),
    () => new Response('<html>', { status: 503 }),
    () => new Response(`{"ok":true,"leads":{"cid-1":${NAME}`),
    () => { throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } }); },
    () => { throw new DOMException(`took too long: cid-1, ${NAME}`, 'TimeoutError'); },
  ]) {
    portal = answer;
    const res = await knock();
    assert.deepEqual([res.statusCode, res.body], [502, { error: 'portal-refused' }]);
    assert.deepEqual(kept('cid-1'), [null, 'portal_failed']);
  }
  assert.ok(heard.includes('[waiting-leads] the portal refused: 403'));
  assert.ok(heard.includes('[waiting-leads] the portal did not answer: ECONNREFUSED'));
});

test('without its token the portal is not asked', async () => {
  store.put(lead('cid-1'));
  delete process.env.CRM_API_TOKEN;
  const res = await knock();
  assert.deepEqual([res.statusCode, res.body], [502, { error: 'portal-refused' }]);
  assert.equal(asked.length, 0);
});

test('a landed lead that could not be written down is found again the next time', async () => {
  store.put(lead('cid-1'));
  portal = () => {
    store.down = true;
    return onBoard({ 'cid-1': CARD });
  };
  assert.deepEqual((await knock()).body, { ok: true, waiting: 1, landed: 1 });
  assert.ok(heard.includes('[waiting-leads] 1 waiting, 1 landed, 1 not written down'));
  store.down = false;
  assert.deepEqual(kept('cid-1'), [null, 'portal_failed']);
  portal = () => onBoard({ 'cid-1': CARD });
  await knock();
  assert.deepEqual(kept('cid-1'), ['9300000101', 'monday_ok']);
});

test('anything but POST is refused, and nothing is read', async () => {
  store.put(lead('cid-1'));
  globalThis.fetch = async () => assert.fail('nothing should be asked');
  for (const method of ['GET', 'HEAD', 'OPTIONS', 'PUT', 'PATCH', 'DELETE']) {
    const res = await knock(method);
    assert.deepEqual([res.statusCode, res.body], [405, { error: 'method-not-allowed' }]);
    assert.equal(res.headers.Allow, 'POST');
  }
});

test('every request has a limit, and together they end before the function does', async () => {
  const limits = [];
  mock.method(AbortSignal, 'timeout', (ms) => {
    limits.push(ms);
    return new AbortController().signal;
  });
  store.put(lead('cid-1'));
  await knock();
  assert.equal(limits.length, 3, 'the read, the portal, what landed');
  assert.ok(limits.reduce((sum, ms) => sum + ms) < config.maxDuration * 1000);
});
