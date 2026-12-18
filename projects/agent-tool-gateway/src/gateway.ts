import { randomUUID, createHash } from 'node:crypto';

export type Ticket = { id: string; title: string; status: 'open' | 'resolved' };
export type Update = { ticketId: string; status: Ticket['status'] };
export type Audit = { at: number; actor: string; tool: string; decision: string; requestId?: string };
type Pending = { actor: string; update: Update; digest: string; expiresAt: number; approved: boolean; used: boolean };
type Decision = { decision: 'allowed' | 'denied' | 'approval_required'; reason?: string; ticket?: Ticket; requestId?: string; expiresAt?: number };

const allowedId = /^T-[0-9]{3}$/;
function plain(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function keys(value: Record<string, unknown>, expected: string[]) {
  return Object.keys(value).length === expected.length && expected.every(key => Object.hasOwn(value, key));
}
const digest = (actor: string, update: Update) =>
  createHash('sha256').update(JSON.stringify([actor, 'ticket_update', update.ticketId, update.status])).digest('hex');

/**
 * In-memory policy and approval engine. The trusted host must authenticate the
 * actor and call approve separately; the untrusted tool client never can.
 */
export class Gateway {
  private tickets = new Map<string, Ticket>([
    ['T-101', { id: 'T-101', title: 'Investigate sample checkout latency', status: 'open' }],
    ['T-102', { id: 'T-102', title: 'Review sample accessibility report', status: 'open' }]
  ]);
  private pending = new Map<string, Pending>();
  private records: Audit[] = [];
  private now: () => number;
  private ttl: number;
  constructor(options: { now?: () => number; ttlMs?: number } = {}) {
    this.now = options.now ?? Date.now;
    this.ttl = options.ttlMs ?? 60_000;
  }

  call(actor: string, tool: string, args: unknown): Decision {
    if (actor !== 'support-agent') return this.deny(actor, tool, 'Unknown actor');
    if (!plain(args)) return this.deny(actor, tool, 'Expected an object');
    if (tool === 'ticket_get') {
      if (!keys(args, ['ticketId']) || typeof args.ticketId !== 'string' || !allowedId.test(args.ticketId)) return this.deny(actor, tool, 'Invalid ticket ID');
      const ticket = this.tickets.get(args.ticketId);
      if (!ticket) return this.deny(actor, tool, 'Ticket not found');
      this.log(actor, tool, 'allowed');
      return { decision: 'allowed', ticket: { ...ticket } };
    }
    if (tool !== 'ticket_update') return this.deny(actor, tool, 'Tool not allowlisted');
    if (!(keys(args, ['ticketId', 'status']) || keys(args, ['ticketId', 'status', 'requestId'])) ||
        typeof args.ticketId !== 'string' || !allowedId.test(args.ticketId) ||
        (args.status !== 'open' && args.status !== 'resolved')) {
      return this.deny(actor, tool, 'Invalid update arguments');
    }
    const current = this.tickets.get(args.ticketId);
    if (!current) return this.deny(actor, tool, 'Ticket not found');
    const update: Update = { ticketId: args.ticketId, status: args.status };
    const fingerprint = digest(actor, update);
    if (Object.hasOwn(args, 'requestId')) {
      const requestId = args.requestId;
      if (typeof requestId !== 'string') return this.deny(actor, tool, 'Invalid approval ID');
      const record = this.pending.get(requestId);
      if (!record || record.digest !== fingerprint || record.actor !== actor || !record.approved ||
          record.used || record.expiresAt <= this.now()) return this.deny(actor, tool, 'Approval invalid, expired, unapproved or consumed', requestId);
      record.used = true;
      const ticket = { ...current, status: update.status };
      this.tickets.set(ticket.id, ticket);
      this.log(actor, tool, 'allowed', requestId);
      return { decision: 'allowed', ticket: { ...ticket }, requestId };
    }
    const requestId = randomUUID();
    const expiresAt = this.now() + this.ttl;
    this.pending.set(requestId, { actor, update, digest: fingerprint, expiresAt, approved: false, used: false });
    this.log(actor, tool, 'approval_required', requestId);
    return { decision: 'approval_required', requestId, expiresAt };
  }

  // Trusted host boundary. Not included in the model-facing MCP tool list.
  inspect(requestId: string) {
    const pending = this.pending.get(requestId);
    return pending ? { actor: pending.actor, update: { ...pending.update }, expiresAt: pending.expiresAt } : null;
  }
  approve(requestId: string, approver: string): boolean {
    const pending = this.pending.get(requestId);
    if (approver !== 'human-reviewer' || !pending || pending.used || pending.approved || pending.expiresAt <= this.now()) {
      this.log(approver, 'approve', 'denied', requestId);
      return false;
    }
    pending.approved = true;
    this.log(approver, 'approve', 'approved', requestId);
    return true;
  }
  audit(): Audit[] { return this.records.map(event => ({ ...event })); }
  private log(actor: string, tool: string, decision: string, requestId?: string) {
    // Do not log arbitrary tool args or sensitive result data.
    this.records.push({ at: this.now(), actor, tool, decision, ...(requestId ? { requestId } : {}) });
  }
  private deny(actor: string, tool: string, reason: string, id?: string): Decision {
    this.log(actor, tool, 'denied', id);
    return { decision: 'denied', reason };
  }
}
