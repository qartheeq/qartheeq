import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRouter } from '../src/routes.ts';

test('HTTP route recovers timeout and concurrent replay requests', async () => {
  const route = createRouter();
  const base = 'http://localhost';
  const key = 'checkout-http-test';
  const send = () => route(new Request(base + '/api/checkout', {method:'POST', headers:{'content-type':'application/json','idempotency-key':key},body:JSON.stringify({input:{sku:'mug',quantity:1},scenario:'timeout-after-commit'})}));
  assert.equal((await send()).status, 504);
  const lookup = await route(new Request(base + '/api/checkout/' + key));
  assert.equal(lookup.status, 200);
  const order = (await lookup.json()).order;
  const replies = await Promise.all([send(), send(), send()]);
  for (const res of replies) {
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).order, order);
  }
  const snapshot = await (await route(new Request(base + '/api/telemetry'))).json();
  assert.equal(snapshot.orders, 1);
  assert.equal(snapshot.replays, 3);
});
test('rejects missing idempotency key and malformed JSON', async () => {
  const route = createRouter();
  const url = 'http://localhost/api/checkout';
  assert.equal((await route(new Request(url, {method:'POST', body:'{}'}))).status, 400);
  assert.equal((await route(new Request(url, {method:'POST', headers:{'idempotency-key':'valid-key'}, body:'invalid'}))).status, 400);
});
