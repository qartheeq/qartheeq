export type EventRow = {
  offset: number;
  actor: string;
  tool: string;
  decision: string;
  operation: number | null;
};
export function parseAudit(text: string): EventRow[] {
  if (text.length > 65536) throw Error('Oversized file');
  const input: unknown = JSON.parse(text);
  if (!Array.isArray(input) || input.length === 0 || input.length > 200)
    throw Error('Invalid audit length');
  const operations = new Map<string, number>();
  let previous = 0;
  const start = input[0]?.at;
  return input.map((event) => {
    if (
      !event ||
      typeof event !== 'object' ||
      Object.keys(event).some((k) => !['at', 'actor', 'tool', 'decision', 'requestId'].includes(k)) ||
      !Number.isSafeInteger(event.at) ||
      event.at < previous ||
      !['support-agent', 'human-reviewer'].includes(event.actor) ||
      !['approve', 'ticket_get', 'ticket_update'].includes(event.tool) ||
      !['allowed', 'denied', 'approval_required', 'approved'].includes(event.decision)
    )
      throw Error('Unexpected gateway event');
    previous = event.at;
    const id = event.requestId;
    if (id !== undefined) {
      if (typeof id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
        throw Error('Invalid request ID');
      if (!operations.has(id)) operations.set(id, operations.size + 1);
    }
    // Relative time and local sequence numbers keep raw timestamps and IDs out of the view.
    return {
      offset: event.at - start,
      actor: event.actor,
      tool: event.tool,
      decision: event.decision,
      operation: operations.get(id) ?? null,
    };
  });
}
