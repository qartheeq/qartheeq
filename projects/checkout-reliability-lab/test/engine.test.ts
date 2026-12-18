import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CheckoutEngine } from '../src/engine.ts';
const input = { sku: 'mug', quantity: 2 };
const key = 'checkout-123';
test('a healthy order calculates server-side prices', () => {
  const e = new CheckoutEngine();
  const result = e.checkout(key, input, 'healthy');
  assert.equal(result.status, 201);
  assert.equal(result.body.order?.amountCents, 3600);
});
test('post-commit timeout can be recovered through status or retry without duplication', () => {
  const e = new CheckoutEngine();
  assert.equal(e.checkout(key, input, 'timeout-after-commit').status, 504);
  const committed = e.lookup(key);
  assert.ok(committed);
  const replay = e.checkout(key, input, 'timeout-after-commit');
  assert.equal(replay.status, 200);
  assert.deepEqual(replay.body.order, committed);
  assert.equal(e.snapshot().orders, 1);
  assert.equal(e.snapshot().replays, 1);
});
test('pre-commit failure is retryable with the same key', () => {
  const e = new CheckoutEngine();
  assert.equal(e.checkout(key, input, 'unavailable-before-commit').status, 503);
  assert.equal(e.lookup(key), null);
  assert.equal(e.checkout(key, input, 'unavailable-before-commit').status, 201);
});
test('same key cannot be reused with a different payload', () => {
  const e = new CheckoutEngine();
  e.checkout(key, input, 'healthy');
  assert.equal(e.checkout(key, { ...input, quantity: 3 }, 'healthy').status, 409);
  assert.equal(e.snapshot().orders, 1);
});
test('rejects invalid SKU, quantity, and key', () => {
  const e = new CheckoutEngine();
  assert.equal(e.checkout(key, { sku: 'constructor', quantity: 1 }, 'healthy').status, 400);
  assert.equal(e.checkout(key, { ...input, quantity: 0 }, 'healthy').status, 400);
  assert.equal(e.checkout('short', input, 'healthy').status, 400);
  assert.equal(e.snapshot().orders, 0);
});
test('binds key even when first attempt fails before commit', () => {
  const e = new CheckoutEngine();
  assert.equal(e.checkout(key, input, 'unavailable-before-commit').status, 503);
  assert.equal(e.checkout(key, { ...input, quantity: 1 }, 'healthy').status, 409);
  assert.equal(e.lookup(key), null);
});
