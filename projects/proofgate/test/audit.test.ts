import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAudit } from '../src/center/audit.ts';
const event = {
  actor: 'support-agent',
  at: 100,
  tool: 'ticket_update',
  decision: 'approval_required',
  requestId: '12345678-abcd-1234-9876-abcdef123456',
};
test('correlate gateway events while dropping raw request IDs and timestamps', () => {
  const rows = parseAudit(JSON.stringify([event, { ...event, at: 143, decision: 'denied' }]));
  assert.deepEqual(
    rows.map((r) => [r.offset, r.operation]),
    [
      [0, 1],
      [43, 1],
    ],
  );
  assert.ok(!JSON.stringify(rows).includes(event.requestId));
});
test('reject unordered, oversized, unrecognized or payload-bearing audit data', () => {
  for (const value of [
    [],
    [event, { ...event, at: 1 }],
    Array(201).fill(event),
    [{ ...event, actor: 'unrecognized' }],
    [{ ...event, requestId: 'other' }],
    [{ ...event, args: 'never display' }],
  ]) {
    assert.throws(() => parseAudit(JSON.stringify(value)));
  }
  assert.throws(() => parseAudit(' '.repeat(65537)));
});
