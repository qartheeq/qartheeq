import { mkdirSync, writeFileSync } from 'node:fs';
import { parseAudit } from '../src/center/audit.ts';

// Optional integration with the adjacent personal lab. The runtime image
// never imports this script or the gateway.
const source = new URL('../../agent-tool-gateway/src/gateway.ts', import.meta.url);
const { Gateway } = await import(source.href);
const gateway = new Gateway();
const actor = 'support-agent';
const proposal = { ticketId: 'T-101', status: 'resolved' };
gateway.call(actor, 'ticket_get', { ticketId: proposal.ticketId });
const { requestId } = gateway.call(actor, 'ticket_update', proposal);
if (!requestId || !gateway.approve(requestId, 'human-reviewer'))
  throw Error('Expected a synthetic approval');
const approved = { ...proposal, requestId };
gateway.call(actor, 'ticket_update', approved);
gateway.call(actor, 'ticket_update', approved);
const trace = JSON.stringify(gateway.audit(), null, 2);
const rows = parseAudit(trace);
if (rows.map((r) => r.decision).join(',') !== 'allowed,approval_required,approved,allowed,denied')
  throw Error('Gateway contract changed');
mkdirSync('dist', { recursive: true });
writeFileSync('dist/gateway-audit.json', trace + '\n');
console.log(
  'Recorded a synthetic request, approval, tool execution and denied replay in dist/gateway-audit.json',
);
