// The offers box beside every form (Communications Law, section 30A: an ad in a message needs a
// written yes before it): the visitor's own act, never a condition, and kept with the lead.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { transform } from 'esbuild';
import { fakeRes, fakeStore } from './fake-store.mjs';

process.env.SUPABASE_URL = 'https://store.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
const { default: handler } = await import('../api/lead.js');

const source = (name) => readFile(new URL(`../${name}`, import.meta.url), 'utf8');
const words = (markup) => markup.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

// The studio's site asks in these words (src/data/consent.ts there), so both pages keep one text.
const OFFERS = 'אני רוצה לקבל מ-CUTS עדכונים, הצעות ופרסומות בוואטסאפ, ב-SMS ובמייל. אפשר להפסיק בכל רגע.';
const NOTICE = 'הפרטים נשמרים ב-CUTS כדי לחזור אליכם. אין חובה חוקית למסור אותם, אבל בלעדיהם לא נוכל לחזור. '
  + 'אפשר לבקש לעיין בהם, לתקן או למחוק. בשליחה אתם מסכימים למדיניות הפרטיות, ושם כתוב גם מי מקבל אותם.';

const { code } = await transform(await source('src/primitives.jsx'), { loader: 'jsx' });

// The form's hook as React runs it: every setter is seen by the next render.
function openForm(answer) {
  const cells = [];
  const sent = [];
  const kept = new Map();
  let at = 0;
  const cell = (first) => {
    const own = at;
    at += 1;
    if (!(own in cells)) cells[own] = first;
    return own;
  };
  const React = {
    useState(first) {
      const own = cell(first);
      return [cells[own], (next) => { cells[own] = typeof next === 'function' ? next(cells[own]) : next; }];
    },
    useRef: (first) => cells[cell({ current: first })],
  };
  const page = {
    React, URLSearchParams, setTimeout, console,
    crypto: { randomUUID: () => 'cid-1' },
    location: { pathname: '/', origin: 'https://lp.cuts.co.il', search: '', assign: (to) => sent.push({ to }) },
    localStorage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, text) => kept.set(key, text) },
    document: { referrer: '', dispatchEvent() {} },
    CustomEvent: class {},
    addEventListener() {},
    fetch: async (url, init) => { sent.push(JSON.parse(init.body)); return { ok: answer }; },
  };
  page.window = page;
  vm.runInNewContext(code, page);
  const form = () => { at = 0; return page.useForm(); };
  form().setField('name', 'דנה בדיקה');
  form().setField('phone', '0500000001');
  const submit = async () => {
    form().submit({ preventDefault() {} });
    await new Promise((resolve) => setTimeout(resolve, 5));
  };
  return { form, submit, sent, kept };
}

test('the offers box starts empty and the lead carries it as it was left', async () => {
  for (const offers of [false, true]) {
    const page = openForm(true);
    assert.equal(page.form().offers, false);
    page.form().setConsent(true);
    if (offers) page.form().setOffers(true);
    await page.submit();
    const [lead, next] = page.sent;
    assert.deepEqual({ ...lead.consent, at: null }, { offers, text: OFFERS, at: null });
    assert.ok(Date.now() - Date.parse(lead.consent.at) < 60_000);
    assert.equal(next.to, 'thank-you.html?cid=cid-1');
  }
});

test("ticking it does not stand in for the site's terms, and it is never asked for", async () => {
  const page = openForm(true);
  page.form().setOffers(true);
  await page.submit();
  assert.deepEqual(page.sent, []);
  assert.deepEqual(Object.keys(page.form().errors), ['consent']);
});

test('a lead kept for another try keeps its answer', async () => {
  const page = openForm(false);
  page.form().setConsent(true);
  page.form().setOffers(true);
  await page.submit();
  const [waiting] = JSON.parse(page.kept.get('cuts_pending_leads'));
  assert.deepEqual(waiting.consent, page.sent[0].consent);
});

test('every form of the page has the box and the notice under its button', async () => {
  const [form, ...more] = (await source('src/lead-form.jsx')).match(/<form[\s\S]*?<\/form>/g);
  assert.match(form, /<OffersCheckbox form=\{form\} \/>[\s\S]*type="submit"[\s\S]*<PrivacyNotice \/>/);
  assert.deepEqual([more, (await source('src/sections-bold.jsx')).match(/<form/)], [[], null]);
  const notice = (await source('src/lead-form.jsx')).match(/function PrivacyNotice\(\) \{[\s\S]*?\n\}/)[0];
  const [, policy] = notice.match(/const policy = (<a [\s\S]*?<\/a>);/);
  const [, small] = notice.match(/return \(([\s\S]*?)\);/);
  assert.equal(words(small.replace('{policy}', policy)), NOTICE);
});

test('nobody can edit the words apart from what is stored', async () => {
  const [forms, editor] = [await source('src/lead-form.jsx'), await source('src/admin.jsx')];
  assert.match(forms, /<label className="offers" data-fixed-text>/);
  assert.match(forms, /<small className="privacy-notice" data-fixed-text>/);
  assert.match(editor, /if \(el\.closest\("\[data-fixed-text\]"\)\) return false;/);
});

const realFetch = globalThis.fetch;
let store;
beforeEach(() => {
  store = fakeStore();
  process.env.CRM_API_TOKEN = 'cuts_crm_test';
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('/rest/v1/landing_leads')) return store.answer(url, init);
    if (String(url).includes('/crm/api/v1/')) {
      return Response.json({ ok: true, item: { id: 9300000101 } }, { status: 201 });
    }
    return Response.json({});
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.CRM_API_TOKEN;
});

test("the answer is stored on the lead's row", async () => {
  const consent = { offers: true, text: OFFERS, at: '2026-12-28T15:00:00.000Z' };
  const res = fakeRes();
  await handler({
    method: 'POST',
    headers: {},
    body: { data: { full_name: 'דנה בדיקה', phone_number: '050-000-0001' }, client_id: 'cid-1', consent },
  }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(store.rows.get('cid-1').raw.consent, consent);
});

test('both copies of the privacy page say what the box means, and name no tool that is off', async () => {
  for (const name of ['privacy.html', 'src/legal.jsx']) {
    const page = (await source(name)).replaceAll('\\"', '"');
    assert.ok(page.includes('עודכן לאחרונה: דצמבר 2026'), name);
    assert.ok(page.includes('את ההסכמה נותנים בסימון התיבה שבטופס. התיבה ריקה מראש, ואפשר לשלוח את '
      + 'הטופס גם בלי לסמן אותה. אנו שומרים אם סימנתם, את המשפט שעמד ליד התיבה ואת מועד השליחה.'), name);
    assert.ok(page.includes('אין חובה חוקית למסור לנו את הפרטים האלה. בלעדיהם לא נוכל לחזור אליכם.'), name);
    assert.ok(page.includes('מי מקבל את הפרטים'), name);
    assert.doesNotMatch(page, /ManyChat/i, name);
  }
});
