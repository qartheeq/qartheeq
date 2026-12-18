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
  const second=g.call(actor,'ticket_update',update).requestId!;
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
