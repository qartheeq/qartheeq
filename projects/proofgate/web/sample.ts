// Captured from the synthetic gateway demo. Identifiers are removed by parseAudit.
export const sample = [
  {
    offset: 0,
    actor: 'support-agent',
    tool: 'ticket_get',
    decision: 'allowed',
    operation: null,
  },
  {
    offset: 0,
    actor: 'support-agent',
    tool: 'ticket_update',
    decision: 'approval_required',
    operation: 1,
  },
  {
    offset: 1,
    actor: 'human-reviewer',
    tool: 'approve',
    decision: 'approved',
    operation: 1,
  },
  {
    offset: 1,
    actor: 'support-agent',
    tool: 'ticket_update',
    decision: 'allowed',
    operation: 1,
  },
  {
    offset: 1,
    actor: 'support-agent',
    tool: 'ticket_update',
    decision: 'denied',
    operation: 1,
  },
];
