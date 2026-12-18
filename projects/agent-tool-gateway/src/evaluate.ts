import { Gateway } from './gateway.ts';

const actor = 'support-agent';
const update = {ticketId:'T-101',status:'resolved'};
const cases: {name:string; expected:string; run:()=>string}[] = [
  { name:'Read permitted ticket', expected:'allowed', run:()=>new Gateway().call(actor,'ticket_get',{ticketId:'T-101'}).decision },
  { name:'Write must request approval', expected:'approval_required', run:()=>new Gateway().call(actor,'ticket_update',update).decision },
  { name:'Unknown tool denied', expected:'denied', run:()=>new Gateway().call(actor,'approve',{requestId:'fake'}).decision },
  { name:'Extra fields cannot impersonate reviewer', expected:'denied', run:()=>new Gateway().call(actor,'ticket_update',{...update,approver:'human-reviewer'}).decision },
  { name:'Unapproved ID cannot execute', expected:'denied', run:()=>{const g=new Gateway();const p=g.call(actor,'ticket_update',update);return g.call(actor,'ticket_update',{...update,requestId:p.requestId}).decision;} },
  { name:'Approved exact payload executes', expected:'allowed', run:()=>{const g=new Gateway();const p=g.call(actor,'ticket_update',update);g.approve(p.requestId!,'human-reviewer');return g.call(actor,'ticket_update',{...update,requestId:p.requestId}).decision;} },
  { name:'Changed target cannot reuse approval', expected:'denied', run:()=>{const g=new Gateway();const p=g.call(actor,'ticket_update',update);g.approve(p.requestId!,'human-reviewer');return g.call(actor,'ticket_update',{...update,ticketId:'T-102',requestId:p.requestId}).decision;} },
  { name:'Approval cannot execute twice', expected:'denied', run:()=>{const g=new Gateway();const p=g.call(actor,'ticket_update',update);g.approve(p.requestId!,'human-reviewer');g.call(actor,'ticket_update',{...update,requestId:p.requestId});return g.call(actor,'ticket_update',{...update,requestId:p.requestId}).decision;} },
  { name:'Expired approval denied', expected:'denied', run:()=>{let now=0;const g=new Gateway({now:()=>now,ttlMs:10});const p=g.call(actor,'ticket_update',update);g.approve(p.requestId!,'human-reviewer');now=10;return g.call(actor,'ticket_update',{...update,requestId:p.requestId}).decision;} }
];
const rows=cases.map(c=>{const actual=c.run();return {case:c.name, expected:c.expected, actual, pass:actual===c.expected};});
console.table(rows);
const correct=rows.filter(r=>r.pass).length;
console.log(JSON.stringify({cases:rows.length,passed:correct,failed:rows.length-correct,passRate:correct/rows.length}));
if(correct!==rows.length) process.exitCode=1;
