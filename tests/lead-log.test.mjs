// A lead's name and phone are in the CRM. The server's log names a lead by its card or its id.
import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStore, fakeRes } from './fake-store.mjs';

process.env.SUPABASE_URL = 'https://store.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
const { default: leadHandler } = await import('../api/lead.js');
const { default: interviewHandler } = await import('../api/interview-lead.js');

const CARD = 9300000101;
const NAME = 'דנה בדיקה';
const PHONE = '050-000-0001';
const realFetch = globalThis.fetch;
let store;
let logged;

beforeEach(() => {
  store = fakeStore();
  logged = [];
  process.env.CRM_API_TOKEN = 'cuts_crm_test';
  for (const level of ['log', 'error', 'warn']) {
    mock.method(console, level, (...parts) => logged.push(parts.join(' ')));
  }
  globalThis.fetch = async (url, init = {}) => {
    const address = String(url);
    if (address.startsWith('https://store.test/')) return store.answer(address, init);
    if (address.endsWith('/boards/5091244482/items')) {
      return Response.json({ ok: true, item: { id: CARD } }, { status: 201 });
    }
    return Response.json({});
  };
});
afterEach(() => {
  mock.restoreAll();
  globalThis.fetch = realFetch;
  delete process.env.CRM_API_TOKEN;
});

function assertNobodyNamed() {
  const log = logged.join('\n');
  assert.doesNotMatch(log, new RegExp(NAME.split(' ').join('|')));
  assert.equal(log.replace(/\D/g, '').includes('500000001'), false, 'no phone in the log');
  return log;
}

async function sendLead(clientId) {
  const res = fakeRes();
  await leadHandler({
    method: 'POST',
    headers: {},
    body: {
      data: { full_name: NAME, phone_number: PHONE }, site: 'website', client_id: clientId, attribution: {},
    },
  }, res);
  return res.body;
}

test('a new lead is logged by its card', async () => {
  assert.equal((await sendLead('cid-1')).item_id, String(CARD));
  assert.match(assertNobodyNamed(), new RegExp(`created item ${CARD}`));
});

test('the same phone sent again is logged by its own id', async () => {
  await sendLead('cid-1');
  logged.length = 0;
  assert.equal((await sendLead('cid-2')).reason, 'recent-phone');
  assert.match(assertNobodyNamed(), /cid-2/);
});

test('an interview lead sent again is logged by its own id', async () => {
  await sendLead('cid-1');
  logged.length = 0;
  const res = fakeRes();
  await interviewHandler({
    method: 'POST',
    headers: { origin: 'https://cuts-interview.vercel.app' },
    body: { stage: 'lead', full_name: NAME, phone: PHONE, event_id: 'lead.again' },
  }, res);
  assert.equal(res.body.reason, 'recent-phone');
  assert.match(assertNobodyNamed(), /lead\.again/);
});

test('a store that refuses a lead is logged by its code: its words quote the whole row', async () => {
  store.answer = async () => Response.json({
    code: '23514',
    details: `Failing row contains (cid-1, ${NAME}, ${PHONE}, 972500000001).`,
    hint: null,
    message: 'new row for relation "landing_leads" violates check constraint "landing_leads_status"',
  }, { status: 400 });
  assert.equal((await sendLead('cid-1')).item_id, String(CARD), 'the lead still goes on to the CRM');
  assert.match(assertNobodyNamed(), /store refused: 400 23514/);
});

test("a store whose answer is broken, or never came, is logged by the reason's name alone", async () => {
  const { answer } = store;
  const savingMeets = (what) => {
    store.answer = async (address, init = {}) => (init.method === 'POST' ? what() : answer(address, init));
  };
  savingMeets(() => new Response(`[{"full_name":${NAME},"phone":"${PHONE}"}]`, { status: 201 }));
  assert.equal((await sendLead('cid-1')).item_id, String(CARD));
  assert.match(assertNobodyNamed(), /store exception: SyntaxError/);

  savingMeets(() => { throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } }); });
  assert.equal((await sendLead('cid-2')).item_id, String(CARD));
  assert.match(assertNobodyNamed(), /store exception: ECONNREFUSED/);
});
