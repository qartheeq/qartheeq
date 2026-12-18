import { CheckoutEngine } from '../../src/engine.ts';

const engine = new CheckoutEngine({ databasePath: process.argv[2], busyTimeoutMs: 5000 });
process.send!({ ready: true });
process.once('message', () => {
  if (process.argv[3] === 'hold-after-commit') {
    const result = engine.checkout('abrupt-exit-key', { sku: 'mug', quantity: 1 }, 'timeout-after-commit');
    // Stay alive with the DB open until the test kills this process.
    process.send!(result);
    setInterval(() => {}, 1000);
    return;
  }
  const result = engine.checkout('shared-checkout-key', { sku: 'mug', quantity: 1 }, 'healthy');
  engine.close();
  process.send!(result, undefined, undefined, () => process.disconnect!());
});
