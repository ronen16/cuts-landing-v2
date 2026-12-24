import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPortalCreate, createPortalLead, idempotencyKey, localPhone, portalEnabled, portalToken,
} from '../lib/portal-lead.js';

const NOW = { date: '2026-12-02', time: '06:41:09' };
const base = {
  fullName: 'ישראל ישראלי', phoneNorm: '972500000001', platform: 'אורגני', source: 'אתר', now: NOW,
};

test('the portal path turns on only with a token', () => {
  assert.equal(portalEnabled({}), false);
  assert.equal(portalEnabled({ CRM_API_TOKEN: '  ' }), false);
  assert.equal(portalEnabled({ CRM_API_TOKEN: 'cuts_crm_x' }), true);
});

test('the token goes out without the spaces and line ends a paste leaves around it', () => {
  assert.equal(portalToken({ CRM_API_TOKEN: ' cuts_crm_x\n' }), 'cuts_crm_x');
  assert.equal(portalToken({}), '');
});

test('phones go to the API in the local form', () => {
  assert.equal(localPhone('972500000001'), '0500000001');
  assert.equal(localPhone('0500000001'), '0500000001');
});

test('the create holds the landing columns, the source as its label index', () => {
  const body = buildPortalCreate(base);
  assert.deepEqual(body, {
    group_id: 'group_mkyptfa0',
    name: 'ישראל ישראלי',
    values: {
      text_mm28pjva: 'אורגני',
      phone_mkyatssw: '0500000001',
      date_mkya6rts: { date: '2026-12-02', time: '06:41' },
      color_mm28myj7: { index: 9 },
    },
  });
  assert.equal(buildPortalCreate({ ...base, source: 'מטא' }).values.color_mm28myj7.index, 1);
  assert.equal(buildPortalCreate({ ...base, source: 'דף נחיתה' }).values.color_mm28myj7.index, 3);
});

test('ad columns are sent only when the visit carried them', () => {
  const body = buildPortalCreate({ ...base, adName: 'מודעה', adsetName: 'סדרה', campaignName: 'קמפיין' });
  assert.equal(body.values.text_mkyajcp2, 'מודעה');
  assert.equal(body.values.text_mm28cbs2, 'סדרה');
  assert.equal(body.values.text_mm28ekf2, 'קמפיין');
  assert.equal('text_mkyajcp2' in buildPortalCreate(base).values, false);
});

test('the key is the submission id, visible ASCII, at most 100 characters', () => {
  assert.equal(idempotencyKey('abc-123'), 'landing-abc-123');
  assert.equal(idempotencyKey('a bא'), 'landing-a-b-');
  assert.equal(idempotencyKey('x'.repeat(200)).length, 100);
});

function fakeFetch(status, body, headers = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return Response.json(body, { status, headers });
  };
  return { calls, fetchImpl };
}

test('201 is a made lead with its item id, sent with the bearer token and the key', async () => {
  const { calls, fetchImpl } = fakeFetch(201, { ok: true, item: { id: 9300000101 } });
  const made = await createPortalLead({ name: 'x' }, 'cid-1', { token: 'cuts_crm_t', fetchImpl, baseUrl: 'https://p.test/v1' });
  assert.deepEqual(made, { ok: true, pending: false, itemId: 9300000101, replayed: false });
  assert.equal(calls[0].url, 'https://p.test/v1/boards/5091244482/items');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer cuts_crm_t');
  assert.equal(calls[0].init.headers['Idempotency-Key'], 'landing-cid-1');
});

test('202 counts as received, with the id when the API knows it', async () => {
  const { fetchImpl } = fakeFetch(202, { ok: false, error: 'pending', item_id: 9300000102 });
  assert.deepEqual(await createPortalLead({}, 'c', { token: 't', fetchImpl }), { ok: true, pending: true, itemId: 9300000102, replayed: false });
});

test('a lead the portal had already made for this key says so', async () => {
  const { fetchImpl } = fakeFetch(201, { ok: true, item: { id: 7 } }, { 'Idempotent-Replay': 'true' });
  assert.equal((await createPortalLead({}, 'c', { token: 't', fetchImpl })).replayed, true);
});

test('a refusal is a failure with the API error', async () => {
  const { fetchImpl } = fakeFetch(403, { ok: false, error: 'not_allowed' });
  assert.deepEqual(await createPortalLead({}, 'c', { token: 't', fetchImpl }), { ok: false, status: 403, error: 'not_allowed' });
});

test('a body that is not JSON still reports the status', async () => {
  const fetchImpl = async () => new Response('<html>', { status: 503 });
  assert.deepEqual(await createPortalLead({}, 'c', { token: 't', fetchImpl }), { ok: false, status: 503, error: 'http-503' });
});
