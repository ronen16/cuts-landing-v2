import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'https://store.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
const { default: handler, interviewRow, INTERVIEW_MAKE_HOOK } = await import('../api/interview-lead.js');

const ORIGIN = 'https://cuts-interview.vercel.app';
const LEAD = {
  stage: 'lead', full_name: 'דורון בדיקה', phone: '054-902-0418', email: '',
  package: 'ריאיון: שעה, 12 סרטונים', source: 'cuts-interview-landing', source_section: 'hero',
  page: 'https://cuts-interview.vercel.app/?utm_source=fb', ts: '2026-11-22T10:47:15Z',
  event_id: 'lead.abc', utm_source: 'fb', utm_medium: 'paid', utm_campaign: '111', utm_content: '333',
  utm_term: '222', utm_id: '111', fbclid: '',
};

let calls;
let answers;

function respond({ status = 200, body = null } = {}) {
  return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
}

beforeEach(() => {
  calls = [];
  answers = {
    upsert: respond({ status: 201, body: [{ client_id: 'lead.abc', status: 'received' }] }),
    dedup: respond({ body: [] }),
    patch: respond({ status: 204 }),
    make: respond({ body: 'Accepted' }),
  };
  globalThis.fetch = async (url, init = {}) => {
    const method = init.method || 'GET';
    calls.push({ url: String(url), method, body: init.body });
    if (String(url) === INTERVIEW_MAKE_HOOK) return answers.make;
    if (method === 'POST') return answers.upsert;
    if (method === 'PATCH') return answers.patch;
    return answers.dedup;
  };
});

function makeRes() {
  return {
    statusCode: 200, headers: {}, body: undefined, ended: false,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    end() { this.ended = true; return this; },
  };
}

async function post(body, origin = ORIGIN) {
  const res = makeRes();
  await handler({ method: 'POST', headers: { origin }, body }, res);
  return res;
}

const toMake = () => calls.filter((c) => c.url === INTERVIEW_MAKE_HOOK);
const patches = () => calls.filter((c) => c.method === 'PATCH').map((c) => JSON.parse(c.body));

test('a lead is stored before Make hears of it, then forwarded with the same fields', async () => {
  const res = await post(LEAD);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { ok: true });
  assert.equal(calls[0].method, 'POST');
  assert.ok(calls[0].url.startsWith('https://store.test/rest/v1/landing_leads'));
  const sent = toMake();
  assert.equal(sent.length, 1);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(sent[0].body)), LEAD);
  assert.deepEqual(patches(), [{ status: 'make_ok' }]);
});

test('the stored row says where the lead came from', () => {
  const row = interviewRow(LEAD, 'lead.abc');
  assert.equal(row.client_id, 'lead.abc');
  assert.equal(row.phone_normalized, '972549020418');
  assert.equal(row.source, 'מטא');
  assert.equal(row.platform, 'fb');
  assert.equal(row.campaign_name, '111');
  assert.equal(row.adset_name, '222');
  assert.equal(row.ad_name, '333');
  assert.equal(row.ab_variant, 'interview');
  assert.equal(row.email, null);
  assert.equal(row.status, 'received');
  assert.equal(row.attribution.utm_source, 'fb');
});

test('an organic visit is דף נחיתה', () => {
  const row = interviewRow({ ...LEAD, utm_source: '', utm_campaign: '', utm_content: '', utm_term: '' }, 'x');
  assert.equal(row.source, 'דף נחיתה');
  assert.equal(row.platform, 'אורגני');
  assert.equal(row.ad_name, null);
});

// The same key and shape as a lead of the site and of the ads page, so one search finds them all.
test('what the offers box said is stored as on the other pages', () => {
  const said = { consent_text: 'אני רוצה לקבל', consent_at: '2026-12-28T15:00:00.000Z' };
  for (const [ticked, offers] of [['true', true], ['false', false]]) {
    const { raw } = interviewRow({ ...LEAD, ...said, consent_offers: ticked }, 'lead.abc');
    assert.deepEqual(raw, {
      ...LEAD, consent: { offers, text: said.consent_text, at: said.consent_at },
    });
  }
});

test('a lead that says nothing whole of the box is stored as sent, with no answer made up', () => {
  assert.deepEqual(interviewRow(LEAD, 'lead.abc').raw, LEAD);
  const half = { ...LEAD, consent_offers: 'true' };
  assert.deepEqual(interviewRow(half, 'lead.abc').raw, half);
  const odd = { ...LEAD, consent_offers: 'on', consent_text: 'א', consent_at: 'ב' };
  assert.deepEqual(interviewRow(odd, 'lead.abc').raw, odd);
});

test('the same phone again within the window is not sent to Make twice', async () => {
  answers.dedup = respond({ body: [{ client_id: 'lead.older' }] });
  const res = await post({ ...LEAD, event_id: 'lead.newer' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { ok: true, deduped: true, reason: 'recent-phone' });
  assert.equal(toMake().length, 0);
  assert.deepEqual(patches(), [{ status: 'dup_phone' }]);
});

test('an interview row that reached Make counts as landed, for both pages', async () => {
  const { phoneRecentlyLanded } = await import('../api/lead.js');
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    return respond({ body: String(url).includes('status=eq.make_ok') ? [{ client_id: 'lead.older' }] : [] });
  };
  assert.equal(await phoneRecentlyLanded('972549020418', 'lead.newer'), true);
  assert.ok(asked[0].includes('monday_item_id=not.is.null'));
  assert.ok(asked.every((url) => url.includes('phone_normalized=eq.972549020418') && url.includes('client_id=neq.lead.newer')));
});

test('a lead still reaches Make when the store is down', async () => {
  answers.upsert = respond({ status: 503, body: {} });
  answers.dedup = respond({ status: 503, body: {} });
  const res = await post(LEAD);
  assert.equal(res.statusCode, 200);
  assert.equal(toMake().length, 1);
});

test('a refused forward answers 502 so the page posts to Make itself', async () => {
  answers.make = respond({ status: 500, body: 'error' });
  const res = await post(LEAD);
  assert.equal(res.statusCode, 502);
  assert.deepEqual(patches(), [{ status: 'make_failed' }]);
});

test('questionnaire answers go straight to Make, without a new lead row', async () => {
  const answersStage = { stage: 'questionnaire', full_name: 'דורון', phone: '0549020418', client_id: 'lead.abc', notes: 'x' };
  const res = await post(answersStage);
  assert.equal(res.statusCode, 200);
  assert.equal(calls.length, 1);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(toMake()[0].body)), answersStage);
});

test('a lead without a name or phone is refused and nothing is sent', async () => {
  const res = await post({ ...LEAD, phone: '' });
  assert.equal(res.statusCode, 400);
  assert.equal(calls.length, 0);
});

test('only the interview page may read the answer', async () => {
  assert.equal((await post(LEAD)).headers['access-control-allow-origin'], ORIGIN);
  assert.equal((await post(LEAD, 'https://evil.example')).headers['access-control-allow-origin'], undefined);
});

test('a preflight is answered and other methods are refused', async () => {
  const pre = makeRes();
  await handler({ method: 'OPTIONS', headers: { origin: ORIGIN }, body: {} }, pre);
  assert.equal(pre.statusCode, 204);
  assert.ok(pre.ended);
  const get = makeRes();
  await handler({ method: 'GET', headers: {}, body: {} }, get);
  assert.equal(get.statusCode, 405);
});
