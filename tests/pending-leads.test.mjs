// The browser's own copy of a lead, kept until the server confirms it: the thank-you page's
// inline script, run as the browser runs it, with its waiting taken over by the test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const KEY = 'cuts_pending_leads';
const page = await readFile(new URL('../thank-you.html', import.meta.url), 'utf8');
const script = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map(([, code]) => code).find((code) => code.includes(KEY));

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

function openThankYou(queued, answers) {
  const kept = new Map([[KEY, JSON.stringify(queued)]]);
  const waits = [];
  const sent = [];
  const window = {
    localStorage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, text) => kept.set(key, text) },
    setTimeout: (run, ms, ...args) => waits.push({ ms, run: () => run(...args) }),
    fetch: async (url, init) => {
      sent.push(JSON.parse(init.body).client_id);
      const status = answers.shift();
      if (!status) throw new TypeError('offline');
      return { ok: status === 200, status };
    },
  };
  vm.runInNewContext(script, window);
  return { sent, waits, queue: () => JSON.parse(kept.get(KEY)), keep: (list) => kept.set(KEY, JSON.stringify(list)) };
}

test('a lead whose first send still runs is asked about again, and leaves the queue once it landed', async () => {
  const visit = openThankYou([{ client_id: 'cid-1' }], [409, 200]);
  await settle();
  assert.deepEqual(visit.queue(), [{ client_id: 'cid-1' }]);
  assert.equal(visit.waits.length, 1);
  assert.equal(visit.waits[0].ms, 30000);
  visit.waits[0].run();
  await settle();
  assert.deepEqual(visit.sent, ['cid-1', 'cid-1']);
  assert.deepEqual(visit.queue(), []);
  assert.equal(visit.waits.length, 1, 'nothing left to ask about');
});

test('an offline visitor is tried three times, and the lead stays for the next visit', async () => {
  const visit = openThankYou([{ client_id: 'cid-1' }], []);
  for (let round = 0; round < 3; round += 1) {
    await settle();
    visit.waits[round]?.run();
  }
  await settle();
  assert.equal(visit.sent.length, 3);
  assert.equal(visit.waits.length, 2);
  assert.deepEqual(visit.queue(), [{ client_id: 'cid-1' }]);
});

test('a lead another tab queued meanwhile is not wiped', async () => {
  const visit = openThankYou([{ client_id: 'cid-1' }], [200]);
  visit.keep([{ client_id: 'cid-1' }, { client_id: 'cid-2' }]);
  await settle();
  assert.deepEqual(visit.queue(), [{ client_id: 'cid-2' }]);
});

test('with nothing waiting nothing is sent', async () => {
  const visit = openThankYou([], []);
  await settle();
  assert.equal(visit.sent.length + visit.waits.length, 0);
});
