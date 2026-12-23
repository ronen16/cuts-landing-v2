// How many visitors every page had and where they came from, the ads page's and the site's (audit 82).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeRes } from './fake-store.mjs';

process.env.SUPABASE_URL = 'https://store.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
process.env.HEATMAP_VIEW_KEY = 'view-key';
const { default: handler } = await import('../api/heatmap.js');

const realFetch = globalThis.fetch;
let rows;
let refuse;
let refuseOnce;

beforeEach(() => {
  rows = [];
  refuse = false;
  refuseOnce = false;
  const refused = new Set();
  globalThis.fetch = async (url, init = {}) => {
    const { searchParams } = new URL(url);
    if (init.method === 'POST') {
      rows.push(...JSON.parse(init.body));
      return new Response(null, { status: 201 });
    }
    if (refuse) return Response.json({ message: 'down' }, { status: 503 });
    if (refuseOnce && !refused.has(url)) {
      refused.add(url);
      return Response.json({ message: 'no' }, { status: 401 });
    }
    // The store answers at most 1,000 rows, whatever the limit asked for.
    const from = Number(searchParams.get('offset') || 0);
    const size = Math.min(Number(searchParams.get('limit')), 1000);
    const kind = searchParams.get('kind');
    const wanted = rows.filter((row) => !kind || kind === `eq.${row.kind}`);
    const page = wanted.slice(from, from + size);
    const counted = (init.headers.Prefer || '').includes('count=exact') ? wanted.length : '*';
    return Response.json(page, {
      headers: { 'content-range': `${from}-${from + page.length - 1}/${counted}` },
    });
  };
});
afterEach(() => { globalThis.fetch = realFetch; });

const TODAY = new Date().toISOString();
const visit = (session_id, page, source = 'direct') => ({
  session_id, page, source, kind: 'scroll', scroll_pct: 0,
});

async function read(mode, query = {}) {
  const res = fakeRes();
  await handler({ method: 'GET', query: { mode, key: 'view-key', ...query } }, res);
  return res;
}

const visits = (query) => read('visits', query);

test('each page has its visitors and where they came from, the busiest page first', async () => {
  rows = [
    visit('s1', '/www/', 'r:google.com'),
    visit('s1', '/www/services/studio-rental', 'r:google.com'),
    visit('s2', '/www/services/studio-rental', 'c:ig'),
    visit('s3', '/www/services/studio-rental', 'r:l.instagram.com'),
    visit('s4', '/', 'c:fb'),
  ];
  const { statusCode, body } = await visits();
  assert.equal(statusCode, 200);
  assert.deepEqual(body, {
    days: 30,
    pages: [
      {
        address: 'www.cuts.co.il/services/studio-rental',
        visits: 3,
        sources: [{ name: 'אינסטגרם', visits: 2 }, { name: 'גוגל', visits: 1 }],
      },
      { address: 'lp.cuts.co.il', visits: 1, sources: [{ name: 'פייסבוק', visits: 1 }] },
      { address: 'www.cuts.co.il', visits: 1, sources: [{ name: 'גוגל', visits: 1 }] },
    ],
  });
});

test('a visitor counts once on a page, under the source they first came from', async () => {
  rows = [visit('s1', '/', 'c:fb'), visit('s1', '/', 'direct'), visit('s1', '/', 'direct')];
  const { body } = await visits();
  assert.deepEqual(body.pages, [
    { address: 'lp.cuts.co.il', visits: 1, sources: [{ name: 'פייסבוק', visits: 1 }] },
  ]);
});

test('a source with no name of its own is shown as it is', async () => {
  rows = [visit('s1', '/', 'r:portal.cuts.co.il'), visit('s2', '/', 'direct')];
  const { body } = await visits();
  assert.deepEqual(body.pages[0].sources.map((s) => s.name), ['portal.cuts.co.il', 'ישיר']);
});

test('more rows than the store gives at once are all counted', async () => {
  rows = Array.from({ length: 2300 }, (_, i) => visit(`s${i}`, '/www/'));
  const { body } = await visits();
  assert.equal(body.pages[0].visits, 2300);
});

test('the ads page counts every visit too, past what the store gives at once', async () => {
  rows = Array.from({ length: 2300 }, (_, i) => ({
    ...visit(`s${i}`, '/', 'c:fb'), campaign: 'autumn|ad one', device: 'mobile', ts: TODAY,
  }));
  const map = (await read('agg')).body;
  assert.equal(map.total_scroll_sessions, 2300);
  assert.deepEqual(map.campaigns, { 'autumn|ad one': 2300 });
  const { series } = (await read('trends')).body;
  assert.equal(series.at(-1).sessions, 2300);
});

test('a read the store refuses once is asked again, never shown as a zero', async () => {
  rows = [{ ...visit('s1', '/', 'c:fb'), campaign: 'autumn|ad one', device: 'mobile', ts: TODAY }];
  refuseOnce = true;
  const map = (await read('agg')).body;
  assert.equal(map.total_scroll_sessions, 1);
  assert.deepEqual(map.campaigns, { 'autumn|ad one': 1 });
  assert.equal((await read('trends')).body.series.at(-1).sessions, 1);
  assert.equal((await visits()).body.pages[0].visits, 1);
});

test('only for the holder of the key, and a store that does not answer is not a zero', async () => {
  assert.equal((await visits({ key: 'wrong' })).statusCode, 403);
  refuse = true;
  assert.equal((await visits()).statusCode, 502);
});

test("the site's visit is stored as the collector's own, and its pages stay out of the map", async () => {
  const res = fakeRes();
  await handler({
    method: 'POST',
    body: JSON.stringify({
      session_id: 'site-1',
      events: [{
        kind: 'scroll', scroll_pct: 0, page: '/www/blog', variant: '-', device: 'mobile',
        source: 'r:google.com', campaign: '',
      }],
    }),
  }, res);
  assert.equal(res.statusCode, 204);
  assert.equal(rows[0].page, '/www/blog');
  const map = fakeRes();
  await handler({ method: 'GET', query: { mode: 'agg', key: 'view-key' } }, map);
  assert.deepEqual(map.body.pages, ['/']);
});
