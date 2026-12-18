# Checkout reliability lab

An interactive React + TypeScript/Node.js prototype for a subtle distributed-systems problem: **what happens when a checkout request times out after the order has already been committed?**

Unlike a standard shopping-cart demo, this project lets you inject an upstream failure and observe the outcome of retrying with the same idempotency key. All products, prices and orders are synthetic; there is no payment integration.

## Run locally

Prerequisites: Node.js 24+ and npm.

```bash
npm install
npm run api          # terminal 1: API on 127.0.0.1:4301
npm run dev          # terminal 2: open the Vite URL
```

The API creates a local SQLite database at `.data/checkout.sqlite` by default. Set `CHECKOUT_DB=/path/to/checkout.sqlite` for a different local database, or `CHECKOUT_DB=:memory:` for an intentionally ephemeral exercise. The default path and SQLite sidecar files are ignored by Git.

### Three reproducible experiments

| Scenario | First response | Retry with the same key | Committed orders |
|---|---:|---:|---:|
| Healthy | 201 Created | 200 Replay | 1 |
| Timeout after commit | 504 Gateway Timeout | 200 Replay | 1 |
| Failure before commit | 503 Unavailable | 201 Created | 1 |

1. Select **Ambiguous timeout**, then submit an order. The API simulates a 504 after committing.
2. Stop the API with Ctrl+C, start it again, and leave the browser tab open so the key is unchanged.
3. Select **Check status** to reconcile the unknown outcome, or **Retry same request**.
4. Watch the event trace and committed-order count. The order ID remains the same even after an API restart.
5. Select **New attempt** to generate a new key.

## Design

```mermaid
flowchart LR
  UI[React experiment console] -->|POST + idempotency key| API[Node HTTP API]
  UI -->|GET status| API
  API --> Engine[Checkout engine]
  Engine -->|BEGIN IMMEDIATE| DB[(SQLite: unique key, order and events)]
  DB -->|COMMIT before response| Engine
  DB -->|Bounded trace and aggregate counts| API
```

- The browser keeps the key stable after submitting and disables cart edits for that attempt.
- The API derives prices from its own catalog, validates inputs, and returns 409 for inconsistent reuse of a key, even when the first attempt failed.
- SQLite's unique key and transactional write lock serialize checkout attempts across connections sharing one local database. The attempt, order record and audit events commit together or roll back together.
- A simulated 504 is returned only **after** the transaction commits. Resubmitting the original key recovers the stored order.
- A bounded database busy timeout yields a retryable 503; unexpected storage failures yield 500, not a misleading client validation error.
- Telemetry displays the latest 100 events, while aggregate counts reflect the full history.

### Persistence trade-offs

This lab chooses Node's built-in synchronous SQLite API instead of adding a database service or native npm dependency. It uses WAL mode and full synchronization for local-file persistence, and a short write transaction with no remote calls. Keeping the reservation, simulated order and event log in the same transaction avoids diverging state.

**This is not a distributed payment transaction.** Multiple writers are serialized only when they share the same compatible local database file. Synchronous calls can block the Node event loop, so a production service would need an appropriate database connection pool, non-blocking execution, and durable reconciliation with an actual payment provider. Separate SQLite files on independently scaled instances would not provide global idempotency. Local storage and events still need retention and backups.

Design references: [Node.js 24 SQLite API](https://nodejs.org/download/release/latest-v24.x/docs/api/sqlite.html), [SQLite transactions](https://www.sqlite.org/lang_transaction.html), [SQLite WAL](https://www.sqlite.org/wal.html).

## Verification

```bash
npm test
npm run check
npm run build
```

Tests cover server-calculated prices, malformed input, payload conflicts, ambiguous timeouts and pre-commit failures. Additional persistence tests cover:

- Recovery after closing/reopening the database and after abrupt worker termination.
- Six independent processes racing on one key in a shared database: one creation and five replays.
- Binding the key to its original payload after a pre-commit failure.
- Atomic rollback when an event insert fails, and retryable writer contention.
- Bounded event history with complete aggregate counts.

## Production trade-offs

This is a local educational prototype, not a production payment service. A real deployment requires authenticated and tenant-scoped keys, retention, rate limits, transaction/outbox semantics for external payment work, structured tracing, payment-provider reconciliation and retry/backoff policies. This lab intentionally has no credentials, customer data or third-party integrations.

## Development

Initial prototype and persistence enhancement developed with AI assistance as a portfolio project; review, iterate and extend the implementation before representing it as production experience.
