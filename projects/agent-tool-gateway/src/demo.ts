import { Gateway } from './gateway.ts';
import { createInterface } from 'node:readline/promises';

const gateway = new Gateway();
const actor = 'support-agent';
const args = {ticketId:'T-101',status:'resolved'};
console.log('Synthetic ticket before:', gateway.call(actor,'ticket_get',{ticketId:'T-101'}));
const proposal = gateway.call(actor,'ticket_update',args);
if (!proposal.requestId) throw new Error('Expected approval request');
console.log('Proposed write:', gateway.inspect(proposal.requestId));
const prompt = createInterface({input:process.stdin,output:process.stdout});
try {
  const answer = await prompt.question('Trusted host: approve this exact update? [y/N] ');
  if (answer.trim().toLowerCase() === 'y') gateway.approve(proposal.requestId,'human-reviewer');
  console.log('Execution:',gateway.call(actor,'ticket_update',{...args,requestId:proposal.requestId}));
  console.log('Replay attempt:',gateway.call(actor,'ticket_update',{...args,requestId:proposal.requestId}));
  console.table(gateway.audit());
} finally { prompt.close(); }
