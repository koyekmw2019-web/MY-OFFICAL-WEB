import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, keys, freeKeys } from '../../../netlify/functions/_shared/listening-access.mjs';

const origin = 'https://listening.example';
const now = 1_800_000_000_000;
function request(body) {
  return new Request(origin, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('status uses only the authenticated session and server entitlement', async () => {
  for (const [name, until, expired, available] of [
    ['paid', now + 20000, false, keys],
    ['expired', now - 1000, true, freeKeys],
    ['free', null, false, freeKeys],
  ]) {
    const handler = createHandler({
      siteId: 'unit', origin, now: () => now,
      authenticate: async () => ({ id: 'member' }),
      getEntitlement: async () => ({ authenticated: true, until, expired }),
    });
    const context = { site: { id: 'unit' } };
    const reply = await handler(request({ action: 'status' }), context);
    assert.equal(reply.status, 200);
    const data = await reply.json();
    assert.equal(data.mode, name);
    assert.deepEqual(data.available, available);
    assert.equal(data.qaFixture, false);
    if (name === 'expired') {
      const denied = await handler(request({ action: 'play', category: 'BUS', video: 10 }), context);
      assert.equal(denied.status, 403);
    }
  }
});

test('only regular production requests are accepted', async () => {
  const handler = createHandler({ siteId: 'unit', origin, authenticate: async () => null });
  for (const body of [{ action: 'audit' }, { action: 'status', scenario: 'paid' }]) {
    const result = await handler(request(body), { site: { id: 'unit' } });
    assert.equal(result.status, 400);
  }
});
