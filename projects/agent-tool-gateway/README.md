# Agent tool gateway

A runnable TypeScript experiment in **safe tool execution for AI agents**. A model-facing tool may read synthetic support tickets, but a state-changing update requires a separate approval from a trusted host. No model API key, external service, real ticketing system or credentials are required.

## Quick start

Requires Node.js 24+ (native TypeScript execution). No runtime dependencies.

```bash
npm test
npm run evaluate
npm run demo
```

The demo displays an exact synthetic ticket update, asks the trusted local operator whether to approve, executes only if authorized, and rejects a replay of the same approval. The evaluation command checks nine expected policy decisions and exits nonzero on regression.

## Architecture

```mermaid
flowchart LR
  Agent[Agent / MCP client] -->|Tool request| Gateway[Policy gateway]
  Gateway -->|Read| Tickets[Synthetic tickets]
  Gateway -->|Write proposal| Pending[Pending approval]
  Host[Trusted human host] -->|Review exact action| Pending
  Pending -->|Valid, unexpired, unused| Gateway
  Gateway -->|One approved write| Tickets
  Gateway --> Audit[Decision audit log]
```

- Explicit allowlist and strict parameter validation, before any operation.
- Approval binds to actor, tool, target and desired state using a SHA-256 digest.
- Approval expires and is single-use. Changing the ticket or requested status cannot reuse an approval.
- Repeating the same active write proposal returns its original request ID and expiry. A call without an approval ID still only requests review.
- The queue holds four active proposals by default. Queue access removes expired proposals, and execution consumes and removes the approval. A full queue rejects new distinct proposals while permitting reads and approved execution.
- The approval capability is deliberately not exposed to the model as a tool.
- The audit view keeps the latest 200 decisions. It omits free-form actor and tool names and retains UUID-shaped request IDs for correlation.

## MCP transport experiment

`npm run mcp` starts a newline-delimited JSON-RPC subprocess implementing a **limited educational subset** of MCP specification 2025-11-25. It supports initialize, initialized notification, ping, tools/list and tools/call. A compatible client can discover `ticket_get` and `ticket_update`; without host approval, writes return a proposal and never execute. Example client configuration (adapt to your client):

```json
{
  "mcpServers": {
    "synthetic-ticket-gateway": {
      "command": "node",
      "args": ["/absolute/path/to/agent-tool-gateway/src/mcp.ts"]
    }
  }
}
```

The standalone stdio process has no approval channel. For the full human-in-the-loop exercise use the interactive local demo. This design keeps approval outside the untrusted model interface. This is not a claim of conformance with every MCP specification, client or newer protocol revision.

References: [MCP 2025-11-25 transports](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports), [lifecycle](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle), and [tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools).

## Evaluation

The deterministic evaluation includes permitted reads, denied unknown tools, attempts to forge an approval, correct approved writes, changed payloads, replay and expiration. Unit tests additionally validate the transport handshake, tool discovery, subprocess framing and audit behavior. These are policy regression cases, not an LLM benchmark.

## Limitations and next steps

Queue changes and synthetic ticket updates are synchronous within one process. Scanning the bounded queue keeps the implementation simple. Multiple replicas would need a shared transactional store that consumes an approval atomically and provides durable audit retention. See [Kubernetes API Priority and Fairness](https://kubernetes.io/docs/concepts/cluster-administration/flow-control/) for the broader trade-off between bounding queued work and rejecting excess work.

This is a synthetic single-process teaching lab. A production deployment must use authenticated identities, role-based authorization, durable transactions and approval storage, bounded input/rate limits, tamper-resistant audit records, separate authenticated approval channels, an official maintained MCP SDK, and protocol/security conformance tests. Expired approvals and audit data should have a retention policy. The fixed synthetic actor in the demo is not production authentication.

The initial prototype and approval lifecycle improvements were developed with AI assistance.
