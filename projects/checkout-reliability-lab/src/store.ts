import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { CheckoutInput, Event, Order } from './engine.ts';

type CheckoutRow = {
  sku: string;
  quantity: number;
  attempts: number;
  order_id: string | null;
  amount_cents: number | null;
};
type Counts = { orders: number; replays: number; failures: number };

export class CheckoutStore {
  private readonly db: DatabaseSync;

  constructor(path = ':memory:', busyTimeoutMs = 2000) {
    // A bounded wait for a concurrent writer; a busy database is retryable.
    this.db = new DatabaseSync(path, { timeout: busyTimeoutMs });
    try {
      this.db.exec(`
        PRAGMA foreign_keys = ON;
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = FULL;
        CREATE TABLE IF NOT EXISTS checkouts (
          key TEXT PRIMARY KEY,
          sku TEXT NOT NULL,
          quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 10),
          attempts INTEGER NOT NULL CHECK(attempts > 0),
          order_id TEXT UNIQUE,
          amount_cents INTEGER,
          CHECK ((order_id IS NULL AND amount_cents IS NULL)
            OR (order_id IS NOT NULL AND amount_cents IS NOT NULL AND amount_cents > 0))
        ) STRICT;
        CREATE TABLE IF NOT EXISTS events (
          seq INTEGER PRIMARY KEY,
          id TEXT NOT NULL UNIQUE,
          at TEXT NOT NULL,
          key TEXT NOT NULL REFERENCES checkouts(key),
          outcome TEXT NOT NULL CHECK(outcome IN ('committed','replayed','conflict','timeout','unavailable'))
        ) STRICT;
      `);
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  // Reserve the SQLite writer before reading a key. The transaction includes
  // the attempt, order and events; the response is returned only after COMMIT.
  transaction<T>(write: boolean, operation: () => T): T {
    this.db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN');
    try {
      const result = operation();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      try { this.db.exec('ROLLBACK'); } catch { /* preserve the original failure */ }
      throw error;
    }
  }

  get(key: string): CheckoutRow | undefined {
    return this.db.prepare('SELECT sku, quantity, attempts, order_id, amount_cents FROM checkouts WHERE key = ?')
      .get(key) as CheckoutRow | undefined;
  }
  createAttempt(key: string, input: CheckoutInput): void {
    this.db.prepare('INSERT INTO checkouts (key, sku, quantity, attempts) VALUES (?, ?, ?, 1)')
      .run(key, input.sku, input.quantity);
  }
  incrementAttempt(key: string): void {
    this.db.prepare('UPDATE checkouts SET attempts = attempts + 1 WHERE key = ?').run(key);
  }
  commitOrder(key: string, order: Order): void {
    const result = this.db.prepare('UPDATE checkouts SET order_id = ?, amount_cents = ? WHERE key = ? AND order_id IS NULL')
      .run(order.id, order.amountCents, key);
    if (result.changes !== 1) throw new Error('Order was not committed');
  }

  lookup(key: string): Order | null {
    const row = this.get(key);
    if (!row || row.order_id === null || row.amount_cents === null) return null;
    return { id: row.order_id, sku: row.sku, quantity: row.quantity, amountCents: row.amount_cents };
  }

  record(key: string, outcome: Event['outcome']): void {
    this.db.prepare('INSERT INTO events (id, at, key, outcome) VALUES (?, ?, ?, ?)')
      .run(randomUUID(), new Date().toISOString(), key, outcome);
  }

  snapshot() {
    // Totals and latest 100 events share one consistent read snapshot.
    return this.transaction(false, () => {
      const counts = this.db.prepare(`
        SELECT
          (SELECT COUNT(*) FROM checkouts WHERE order_id IS NOT NULL) AS orders,
          (SELECT COUNT(*) FROM events WHERE outcome = 'replayed') AS replays,
          (SELECT COUNT(*) FROM events WHERE outcome IN ('timeout', 'unavailable')) AS failures
      `).get() as unknown as Counts;
      const events = this.db.prepare('SELECT id, at, key, outcome FROM events ORDER BY seq DESC LIMIT 100')
        .all() as unknown as Event[];
      return { orders: counts.orders, replays: counts.replays, failures: counts.failures, events };
    });
  }

  close() { this.db.close(); }
}

export function isStorageBusy(error: unknown): boolean {
  // SQLite primary result codes: BUSY=5, LOCKED=6. Extended codes
  // have their primary value in the low byte.
  if (!error || typeof error !== 'object' || !('errcode' in error) || typeof error.errcode !== 'number') return false;
  return (error.errcode & 0xff) === 5 || (error.errcode & 0xff) === 6;
}
