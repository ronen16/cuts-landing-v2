import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeRes, fakeStore } from './fake-store.mjs';

process.env.SUPABASE_URL = 'https://store.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
const { default: landing } = await import('../api/lead.js');
const { default: interview, INTERVIEW_MAKE_HOOK } = await import('../api/interview-lead.js');

const GREETING_HOOK = 'https://hook.eu2.make.com/nljeo1gq5n7hk8q9vkgqamjjt12urc21';
const realFetch = globalThis.fetch;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const minutesAgo = (n) => new Date(Date.now() - n * 60000).toISOString();

const LEAD = {
  data: { full_name: 'דנה בדיקה', phone_number: '050-000-0001' },
  client_id: 'cid-1',
  attribution: {},
};
const FORM = { stage: 'lead', full_name: 'דנה בדיקה', phone: '050-000-0001', event_id: 'lead.1' };

let store;
let portal;
let greetings;
let interviewSends;
let metaEvents;

// The portal's create as the landing meets it: the first request with a key makes the lead, and
// every later one gets that lead back with Idempotent-Replay. `answers` queues refusals.
function fakePortal() {
  const made = new Map();
  const fake = { requests: [], answers: [], slowMs: 0 };
  fake.create = async (init) => {
    const key = init.headers['Idempotency-Key'];
    fake.requests.push({ key, body: JSON.parse(init.body) });
    const refusal = fake.answers.shift();
    if (refusal) return Response.json({ ok: false, error: 'unavailable' }, { status: refusal });
    const replayed = made.has(key);
    if (!replayed) made.set(key, 9300000101 + made.size);
    await wait(fake.slowMs);
    return Response.json({ ok: true, item: { id: made.get(key) } }, {
      status: 201,
      headers: replayed ? { 'Idempotent-Replay': 'true' } : {},
    });
  };
  fake.made = made;
  return fake;
}

beforeEach(() => {
  store = fakeStore();
  portal = fakePortal();
  greetings = [];
  interviewSends = [];
  metaEvents = [];
  Object.assign(process.env, {
    CRM_API_TOKEN: 'cuts_crm_test', META_CAPI_ENABLED: '1', META_CAPI_TOKEN: 't', META_PIXEL_ID: '1',
  });
  globalThis.fetch = async (url, init = {}) => {
    const address = String(url);
    if (address.startsWith('https://store.test/')) return store.answer(address, init);
    if (address.includes('/crm/api/v1/')) return portal.create(init);
    if (address === GREETING_HOOK) {
      greetings.push(JSON.parse(init.body));
      return Response.json({});
    }
    if (address === INTERVIEW_MAKE_HOOK) {
      await wait(portal.slowMs);
      interviewSends.push(init.body.get('event_id'));
      return Response.json({});
    }
    if (address.startsWith('https://graph.facebook.com/')) {
      metaEvents.push(JSON.parse(init.body.get('data'))[0].event_id);
      return Response.json({ events_received: 1 });
    }
    throw new Error(`unexpected request: ${address}`);
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const name of ['CRM_API_TOKEN', 'META_CAPI_ENABLED', 'META_CAPI_TOKEN', 'META_PIXEL_ID']) {
    delete process.env[name];
  }
});

async function send(body = LEAD, handler = landing) {
  const res = fakeRes();
  await handler({ method: 'POST', headers: {}, body: structuredClone(body) }, res);
  return res;
}

test('one lead sent twice at the same moment is made and greeted once', async () => {
  portal.slowMs = 20;
  const [first, second] = await Promise.all([send(), send()]);
  const codes = [first.statusCode, second.statusCode].sort();
  assert.deepEqual(codes, [200, 409], 'the second send keeps its copy until the first one ends');
  assert.equal(portal.made.size, 1);
  assert.equal(greetings.length, 1);
  assert.equal(metaEvents.length, 1);
});

test('the thank-you page sending while the first send still runs changes nothing', async () => {
  portal.slowMs = 40;
  const first = send();
  await wait(15);
  const second = await send();
  assert.equal(second.statusCode, 409);
  assert.deepEqual(second.body, { error: 'in-progress', saved: true });
  assert.equal(second.headers['Retry-After'], '30');
  assert.equal((await first).statusCode, 200);
  assert.equal(greetings.length, 1);
  assert.equal(store.rows.get('cid-1').status, 'monday_ok');
});

test('a lead that already landed answers ok, and its row is left as it is', async () => {
  await send();
  const again = await send();
  assert.equal(again.statusCode, 200);
  assert.deepEqual(again.body, { ok: true, item_id: '9300000101', deduped: true });
  assert.equal(portal.requests.length, 1);
  assert.equal(greetings.length, 1);
  assert.equal(store.rows.get('cid-1').status, 'monday_ok');
});

test('a lead stopped as a second lead of the same phone stays stopped when it is sent again', async () => {
  store.put({ client_id: 'cid-1', status: 'dup_phone', created_at: minutesAgo(10) });
  const res = await send();
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.deduped, true);
  assert.equal(portal.requests.length, 0);
});

test('a lead the portal refused is made by the next send, at once', async () => {
  portal.answers = [503];
  const refused = await send();
  assert.equal(refused.statusCode, 502);
  assert.equal(refused.body.saved, true);
  assert.equal(store.rows.get('cid-1').status, 'portal_failed');
  const again = await send();
  assert.equal(again.statusCode, 200);
  assert.equal(greetings.length, 1);
  assert.equal(store.rows.get('cid-1').status, 'monday_ok');
});

test('two sends of a lead that failed before make it once', async () => {
  store.put({ client_id: 'cid-1', status: 'portal_failed', created_at: minutesAgo(10), raw: LEAD });
  portal.slowMs = 20;
  const codes = (await Promise.all([send(), send()])).map((res) => res.statusCode).sort();
  assert.deepEqual(codes, [200, 409]);
  assert.equal(portal.requests.length, 1);
  assert.equal(greetings.length, 1);
});

test('a send whose server died without a word is taken over by one later send', async () => {
  store.put({
    client_id: 'cid-1', status: 'received', created_at: minutesAgo(10),
    raw: { ...LEAD, claimed_at: minutesAgo(2) },
  });
  const codes = (await Promise.all([send(), send()])).map((res) => res.statusCode).sort();
  assert.deepEqual(codes, [200, 409]);
  assert.equal(greetings.length, 1);
});

test('a lead made just before its server stopped still gets its greeting', async () => {
  portal.made.set('landing-cid-1', 9300000777);
  store.put({ client_id: 'cid-1', status: 'portal_error', created_at: minutesAgo(5), raw: LEAD });
  const res = await send();
  assert.equal(res.statusCode, 200);
  assert.deepEqual(greetings.map((sent) => sent.item_id), ['9300000777']);
});

test('with the store down a lead still lands, and a repeat of it is not greeted again', async () => {
  store.down = true;
  const first = await send();
  const second = await send();
  assert.equal(first.statusCode, 200);
  assert.equal(second.statusCode, 200);
  assert.equal(portal.made.size, 1);
  assert.equal(greetings.length, 1);
  assert.equal(metaEvents.length, 1);
});

test('a retry asks the portal for the same lead word for word, so its key still fits', async () => {
  store.put({
    client_id: 'cid-1', status: 'portal_failed', created_at: '2026-12-12T21:35:51.000Z', raw: LEAD,
  });
  await send();
  assert.deepEqual(portal.requests[0].body.values.date_mkya6rts, { date: '2026-12-12', time: '23:35' });
});

test('the interview form sent twice at the same moment reaches Make once', async () => {
  portal.slowMs = 20;
  const answers = await Promise.all([send(FORM, interview), send(FORM, interview)]);
  // The page posts to Make by itself on any refusal, so the repeat is answered ok.
  assert.deepEqual(answers.map((res) => res.statusCode), [200, 200]);
  assert.deepEqual(interviewSends, ['lead.1']);
  assert.equal(store.rows.get('lead.1').status, 'make_ok');
});
