// A site with no store configured cannot know who waits, and says that rather than "nobody". Apart
// from waiting-leads.test.mjs: the store's address is read once, when the endpoint loads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeRes } from './fake-store.mjs';

delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
const { default: handler } = await import('../api/waiting-leads.js');

test('with no store configured nothing is asked, and the answer and the log say so', async (t) => {
  const { mock: logged } = t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async () => assert.fail('nothing should be asked'));
  const res = fakeRes();
  await handler({ method: 'POST', headers: {} }, res);
  assert.deepEqual([res.statusCode, res.body], [503, { error: 'store-unread' }]);
  assert.equal(globalThis.fetch.mock.callCount(), 0);
  assert.deepEqual(logged.calls.map(({ arguments: [line] }) => line), [
    '[lead] store is not configured',
  ]);
});
