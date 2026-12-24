import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Gateway } from '../src/gateway.ts';
const actor='support-agent', update={ticketId:'T-101',status:'resolved'};
test('reads return copies and other actors are denied',()=>{
  const g=new Gateway();
  const r=g.call(actor,'ticket_get',{ticketId:'T-101'});
  assert.equal(r.decision,'allowed');
  r.ticket!.status='resolved';
  assert.equal(g.call(actor,'ticket_get',{ticketId:'T-101'}).ticket?.status,'open');
  assert.equal(g.call('unknown','ticket_get',{ticketId:'T-101'}).decision,'denied');
});
test('requires trusted approval and binds it to an exact update',()=>{
  const g=new Gateway();
  const r=g.call(actor,'ticket_update',update);
  assert.equal(r.decision,'approval_required');
  const requestId=r.requestId!;
  assert.deepEqual(g.inspect(requestId)?.update,update);
  assert.equal(g.call(actor,'ticket_update',{...update,requestId}).decision,'denied');
  assert.equal(g.approve(requestId,actor),false);
  assert.equal(g.approve(requestId,'human-reviewer'),true);
  assert.equal(g.call(actor,'ticket_update',{...update,ticketId:'T-102',requestId}).decision,'denied');
  assert.equal(g.call(actor,'ticket_update',{...update,status:'open',requestId}).decision,'denied');
  assert.equal(g.call(actor,'ticket_update',{...update,requestId}).ticket?.status,'resolved');
  assert.equal(g.call(actor,'ticket_update',{...update,requestId}).decision,'denied');
  assert.equal(g.call(actor,'ticket_get',{ticketId:'T-102'}).ticket?.status,'open');
});
test('expired unapproved or approved requests cannot execute',()=>{
  let time=0;
  const g=new Gateway({now:()=>time,ttlMs:100});
  const first=g.call(actor,'ticket_update',update).requestId!;
  assert.equal(g.approve(first,'human-reviewer'),true);
  const second=g.call(actor,'ticket_update',{ ...update, ticketId: 'T-102' }).requestId!;
  time=100;
  assert.equal(g.approve(second,'human-reviewer'),false);
  assert.equal(g.call(actor,'ticket_update',{...update,requestId:first}).decision,'denied');
});
test('strict schema, tool allowlist and audit decisions',()=>{
  const g=new Gateway();
  assert.equal(g.call(actor,'shell',{command:'not permitted'}).decision,'denied');
  assert.equal(g.call(actor,'ticket_update',{...update,approved:true}).decision,'denied');
  assert.equal(g.call(actor,'ticket_get',{ticketId:'T-999'}).decision,'denied');
  assert.equal(g.call(actor,'ticket_update',{...update,status:'invalid'}).decision,'denied');
  const log=g.audit();
  assert.equal(log.length,4);
  assert.ok(log.every(e=>e.decision==='denied'));
  assert.ok(!JSON.stringify(log).includes('not permitted'));
});

test('duplicate proposals share one review without extending the expiry', () => {
  let time = 0;
  const g = new Gateway({ now: () => time, ttlMs: 100, maxPending: 1 });
  const first = g.call(actor, 'ticket_update', update);
  const requestId = first.requestId!;
  time = 90;
  for (let i = 0; i < 250; i++) {
    assert.deepEqual(g.call(actor, 'ticket_update', update), first);
  }
  assert.equal(g.call(actor, 'ticket_update', { ...update, status: 'open' }).decision, 'denied');
  assert.equal(g.approve(requestId, 'human-reviewer'), true);
  assert.deepEqual(g.call(actor, 'ticket_update', update), first);
  assert.equal(g.call(actor, 'ticket_get', { ticketId: 'T-101' }).ticket?.status, 'open');
  time = 100;
  assert.equal(g.inspect(requestId), null);
  const fresh = g.call(actor, 'ticket_update', update);
  assert.notEqual(fresh.requestId, requestId);
  assert.equal(g.call(actor, 'ticket_update', { ...update, requestId }).decision, 'denied');
});

test('a full queue permits reads and approved execution, which releases capacity', () => {
  const g = new Gateway({ maxPending: 1 });
  const { requestId } = g.call(actor, 'ticket_update', update);
  assert.ok(requestId);
  const other = { ...update, ticketId: 'T-102' };
  assert.match(g.call(actor, 'ticket_update', other).reason ?? '', /queue is full/);
  assert.equal(g.call(actor, 'ticket_get', { ticketId: 'T-102' }).decision, 'allowed');
  assert.equal(g.approve(requestId, 'human-reviewer'), true);
  assert.equal(g.call(actor, 'ticket_update', { ...update, requestId }).decision, 'allowed');
  assert.equal(g.inspect(requestId), null);
  assert.equal(g.call(actor, 'ticket_update', other).decision, 'approval_required');
  assert.equal(g.call(actor, 'ticket_update', { ...update, requestId }).decision, 'denied');
  assert.equal(g.audit().at(-1)?.requestId, requestId);
});

test('audit retains recent decisions and omits free-form input from rejected calls', () => {
  let time = 0;
  const g = new Gateway({ now: () => time++ });
  for (let i = 0; i < 240; i++) g.call(actor, 'ticket_get', { ticketId: 'T-101' });
  g.call('actor-input', 'tool-input', {});
  g.call(actor, 'ticket_update', { ...update, requestId: 'request-input' });
  const rows = g.audit();
  assert.equal(rows.length, 200);
  assert.equal(rows[0].at, 42);
  assert.equal(rows.at(-2)?.actor, 'unknown');
  assert.equal(rows.at(-2)?.tool, 'unknown');
  assert.equal(rows.at(-1)?.requestId, undefined);
  assert.doesNotMatch(JSON.stringify(rows), /(?:actor|tool|request)-input/);
  rows[0].actor = 'modified';
  assert.equal(g.audit()[0].actor, actor);
});

test('rejects invalid lifecycle settings', () => {
  assert.throws(() => new Gateway({ maxPending: 0 }), RangeError);
  assert.throws(() => new Gateway({ ttlMs: Infinity }), RangeError);
});
