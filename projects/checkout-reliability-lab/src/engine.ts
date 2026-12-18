import { randomUUID } from 'node:crypto';
import { CheckoutStore, isStorageBusy } from './store.ts';

export type Scenario = 'healthy' | 'timeout-after-commit' | 'unavailable-before-commit';
export type CheckoutInput = { sku: string; quantity: number };
export type Order = { id: string; sku: string; quantity: number; amountCents: number };
export type Event = { at: string; id: string; key: string; outcome: 'committed' | 'replayed' | 'conflict' | 'timeout' | 'unavailable' };
export type Result = { status: number; body: { order?: Order; error?: string; replayed?: boolean } };
const prices: Readonly<Record<string, number>> = Object.freeze({ mug: 1800, notebook: 1200, backpack: 6900 });
export const catalog = Object.entries(prices).map(([sku, amountCents]) => ({ sku, amountCents }));

export class CheckoutEngine {
  private readonly store: CheckoutStore;
  constructor(options: { databasePath?: string; busyTimeoutMs?: number } = {}) {
    this.store = new CheckoutStore(options.databasePath, options.busyTimeoutMs);
  }

  checkout(key: string, input: CheckoutInput, scenario: Scenario): Result {
    if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{8,80}$/.test(key)) return { status: 400, body: { error: 'Invalid idempotency key' } };
    if (!input || typeof input.sku !== 'string' || !Object.hasOwn(prices, input.sku) || !Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > 10) {
      return { status: 400, body: { error: 'Unknown SKU or quantity outside 1–10' } };
    }
    if (!['healthy', 'timeout-after-commit', 'unavailable-before-commit'].includes(scenario)) {
      return { status: 400, body: { error: 'Unknown scenario' } };
    }

    try {
      return this.store.transaction(true, () => {
        const prior = this.store.get(key);
        if (prior && (prior.sku !== input.sku || prior.quantity !== input.quantity)) {
          this.store.record(key, 'conflict');
          return { status: 409, body: { error: 'This key belongs to a different checkout' } };
        }
        const existing = this.store.lookup(key);
        if (existing) {
          this.store.record(key, 'replayed');
          return { status: 200, body: { order: existing, replayed: true } };
        }
        const count = (prior?.attempts ?? 0) + 1;
        if (prior) this.store.incrementAttempt(key);
        else this.store.createAttempt(key, input);

        if (scenario === 'unavailable-before-commit' && count === 1) {
          this.store.record(key, 'unavailable');
          return { status: 503, body: { error: 'Temporary upstream failure before commit' } };
        }
        const order = { id: randomUUID(), sku: input.sku, quantity: input.quantity, amountCents: prices[input.sku] * input.quantity };
        this.store.commitOrder(key, order);
        this.store.record(key, 'committed');
        if (scenario === 'timeout-after-commit' && count === 1) {
          this.store.record(key, 'timeout');
          return { status: 504, body: { error: 'Upstream response timed out; outcome initially unknown' } };
        }
        return { status: 201, body: { order, replayed: false } };
      });
    } catch (error) {
      if (isStorageBusy(error)) return { status: 503, body: { error: 'Storage busy; retry with the same key' } };
      throw error;
    }
  }

  lookup(key: string): Order | null { return this.store.lookup(key); }
  snapshot() { return this.store.snapshot(); }
  close() { this.store.close(); }
}
