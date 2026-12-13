import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/lead.js';

const realFetch = globalThis.fetch;
let calls;

function respond(status, body) {
  return { ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
}

beforeEach(() => {
  calls = [];
  process.env.CRM_API_TOKEN = 'cuts_crm_test';
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.CRM_API_TOKEN;
});

function fakeRes() {
  const res = { statusCode: 0, body: null, headers: {} };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  return res;
}

const lead = {
  method: 'POST',
  headers: {},
  body: {
    data: { full_name: 'ישראל ישראלי', phone_number: '050-000-0001' },
    site: 'website',
    client_id: 'cid-42',
    attribution: {},
  },
};

test('with a token the lead is made through the portal and Make gets its item id', async () => {
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes('/crm/api/v1/')) return respond(201, { ok: true, item: { id: 9300000101 } });
    return respond(200, {});
  };
  const res = fakeRes();
  await handler(lead, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.item_id, '9300000101');
  const portal = calls.find((c) => c.url.includes('/crm/api/v1/boards/5091244482/items'));
  assert.ok(portal, 'portal called');
  assert.equal(portal.init.headers['Idempotency-Key'], 'landing-cid-42');
  assert.equal(JSON.parse(portal.init.body).values.color_mm28myj7.index, 9);
  assert.equal(calls.some((c) => c.url.includes('api.monday.com')), false, 'Monday never called directly');
  const make = calls.find((c) => c.url.includes('hook.eu2.make.com'));
  assert.equal(JSON.parse(make.init.body).item_id, '9300000101');
});

test('a portal refusal answers 502 so the caller keeps the lead and retries', async () => {
  globalThis.fetch = async (url) => {
    calls.push({ url: String(url) });
    if (String(url).includes('/crm/api/v1/')) return respond(503, { ok: false, error: 'paused' });
    return respond(200, {});
  };
  const res = fakeRes();
  await handler(lead, res);
  assert.equal(res.statusCode, 502);
  assert.equal(res.body.error, 'portal-failed');
  assert.equal(calls.some((c) => c.url.includes('hook.eu2.make.com')), false, 'no greeting without a lead');
});

test('without a CRM token the lead is kept and answers 500; Monday is never called', async () => {
  delete process.env.CRM_API_TOKEN;
  process.env.MONDAY_API_TOKEN = 'old-monday-token';
  globalThis.fetch = async (url) => {
    calls.push({ url: String(url) });
    return respond(200, { data: { create_item: { id: '1' } } });
  };
  try {
    const res = fakeRes();
    await handler(lead, res);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.error, 'server-misconfigured');
    assert.equal(calls.some((c) => c.url.includes('api.monday.com')), false, 'Monday never called');
    assert.equal(calls.some((c) => c.url.includes('hook.eu2.make.com')), false, 'no greeting without a lead');
  } finally {
    delete process.env.MONDAY_API_TOKEN;
  }
});
