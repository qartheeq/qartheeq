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

### Three reproducible experiments

| Scenario | First response | Retry with the same key | Committed orders |
|---|---:|---:|---:|
| Healthy | 201 Created | 200 Replay | 1 |
| Timeout after commit | 504 Gateway Timeout | 200 Replay | 1 |
| Failure before commit | 503 Unavailable | 201 Created | 1 |

1. Select **Ambiguous timeout**, then submit an order. The API simulates a 504 after committing.
2. Select **Check status** to reconcile the unknown outcome, or **Retry same request**.
3. Watch the event trace and committed-order count: the same key returns the same order, not a second purchase.
4. Select **New attempt** to generate a new key.

## Design

```mermaid
flowchart LR
  UI[React experiment console] -->|POST + idempotency key| API[Node HTTP API]
  UI -->|GET status| API
  API --> Engine[Checkout engine]
  Engine --> Store[Unique key to immutable order]
  Engine --> Trace[Structured event log]
  Trace -->|Telemetry endpoint| UI
```

- The browser keeps the key stable after submitting and disables cart edits for that attempt.
- The API derives prices from its own catalog, validates quantities and inputs, and returns 409 on inconsistent reuse of any attempted key.
- A synchronous in-memory critical section represents atomicity only within a single Node process.
- The UI distinguishes status reconciliation from retry and presents failure/replay metrics and correlated events.

## Verification

```bash
npm test
npm run check
npm run build
```

Unit tests cover server-calculated prices, malformed input, payload conflicts, ambiguous timeouts and pre-commit failures. The integration test exercises concurrent Request/Response route replays and verifies that only one order is committed.

## Production trade-offs

This is a local educational prototype, not a production payment service. A real deployment requires durable storage with a unique idempotency-key constraint, transaction/outbox semantics, authorization, key retention, rate limits, structured tracing, reconciliation with payment providers and retry/backoff policies. This lab intentionally has no credentials, customer data or third-party integrations.

## Development

Initial prototype generated with AI assistance as a portfolio project; review, iterate and extend the implementation before representing it as production experience.
