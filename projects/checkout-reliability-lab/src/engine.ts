import { randomUUID } from 'node:crypto';

export type Scenario = 'healthy' | 'timeout-after-commit' | 'unavailable-before-commit';
export type CheckoutInput = { sku: string; quantity: number };
export type Order = { id: string; sku: string; quantity: number; amountCents: number };
export type Event = { at: string; id: string; key: string; outcome: 'committed' | 'replayed' | 'conflict' | 'timeout' | 'unavailable' };
export type Result = { status: number; body: { order?: Order; error?: string; replayed?: boolean } };
const prices: Readonly<Record<string, number>> = Object.freeze({ mug: 1800, notebook: 1200, backpack: 6900 });
export const catalog = Object.entries(prices).map(([sku, amountCents]) => ({ sku, amountCents }));

export class CheckoutEngine {
  private readonly orders = new Map<string, { input: CheckoutInput; order: Order }>();
  private readonly attempts = new Map<string, { input: CheckoutInput; count: number }>();
  private readonly events: Event[] = [];

  checkout(key: string, input: CheckoutInput, scenario: Scenario): Result {
    if (!/^[a-zA-Z0-9_-]{8,80}$/.test(key)) return { status: 400, body: { error: 'Invalid idempotency key' } };
    if (!input || !Object.hasOwn(prices, input.sku) || !Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > 10) {
      return { status: 400, body: { error: 'Unknown SKU or quantity outside 1–10' } };
    }
    if (!['healthy', 'timeout-after-commit', 'unavailable-before-commit'].includes(scenario)) {
      return { status: 400, body: { error: 'Unknown scenario' } };
    }
    const prior = this.attempts.get(key);
    if (prior && (prior.input.sku !== input.sku || prior.input.quantity !== input.quantity)) {
      this.record(key, 'conflict');
      return { status: 409, body: { error: 'This key belongs to a different checkout' } };
    }
    const existing = this.orders.get(key);
    if (existing) {
      this.record(key, 'replayed');
      return { status: 200, body: { order: existing.order, replayed: true } };
    }
    const count = (prior?.count ?? 0) + 1;
    this.attempts.set(key, { input: { sku: input.sku, quantity: input.quantity }, count });
    if (scenario === 'unavailable-before-commit' && count === 1) {
      this.record(key, 'unavailable');
      return { status: 503, body: { error: 'Temporary upstream failure before commit' } };
    }
    // A synchronous in-memory critical section models an atomic unique-key transaction.
    const order = { id: randomUUID(), sku: input.sku, quantity: input.quantity, amountCents: prices[input.sku] * input.quantity };
    this.orders.set(key, { input: { ...input }, order });
    this.record(key, 'committed');
    if (scenario === 'timeout-after-commit' && count === 1) {
      this.record(key, 'timeout');
      return { status: 504, body: { error: 'Upstream response timed out; outcome initially unknown' } };
    }
    return { status: 201, body: { order, replayed: false } };
  }

  lookup(key: string): Order | null { return this.orders.get(key)?.order ?? null; }
  snapshot() {
    const events = [...this.events].reverse();
    return { orders: this.orders.size, events, replays: events.filter(e => e.outcome === 'replayed').length, failures: events.filter(e => ['timeout', 'unavailable'].includes(e.outcome)).length };
  }
  private record(key: string, outcome: Event['outcome']) {
    this.events.push({ id: randomUUID(), at: new Date().toISOString(), key, outcome });
  }
}
