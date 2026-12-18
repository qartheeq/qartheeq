import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { Gateway } from './gateway.ts';

/** Educational, dependency-free subset of MCP 2025-11-25 over stdio.
 * The separate trusted approval method is deliberately not remotely exposed. */
const tools = [
  { name: 'ticket_get', description: 'Read a synthetic support ticket.', inputSchema: {
    type: 'object', properties: { ticketId: {type:'string', pattern:'^T-[0-9]{3}$'} }, required:['ticketId'], additionalProperties:false
  }, annotations: { readOnlyHint: true }},
  { name: 'ticket_update', description: 'Request an approval for a synthetic ticket update; only a separate trusted host can authorize execution.', inputSchema: {
    type: 'object', properties: { ticketId: {type:'string', pattern:'^T-[0-9]{3}$'}, status:{type:'string',enum:['open','resolved']},requestId:{type:'string'} },required:['ticketId','status'],additionalProperties:false
  }}
];
type RPC = {jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown>};

export function createProtocol(gateway = new Gateway()) {
  let phase: 'new' | 'initializing' | 'ready' = 'new';
  return (line: string) => {
    let msg: RPC;
    try { msg = JSON.parse(line); }
    catch { return { jsonrpc:'2.0', id:null, error:{code:-32700,message:'Parse error'} }; }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return {jsonrpc:'2.0',id:null,error:{code:-32600,message:'Invalid request'}};
    }
    const id = msg.id;
    const success = (result: unknown) => ({ jsonrpc:'2.0', id, result });
    const error = (code: number, message: string) => ({ jsonrpc:'2.0', id, error:{code,message} });
    if (id === undefined) {
      if (msg.method === 'notifications/initialized' && phase === 'initializing') phase = 'ready';
      return null;
    }
    if (typeof id !== 'string' && typeof id !== 'number') return {jsonrpc:'2.0',id:null,error:{code:-32600,message:'Invalid request ID'}};
    if (msg.method === 'initialize') {
      if (phase !== 'new' || typeof msg.params?.protocolVersion !== 'string') return error(-32602,'Invalid initialization');
      phase = 'initializing';
      return success({protocolVersion:'2025-11-25',capabilities:{tools:{listChanged:false}},serverInfo:{name:'agent-tool-gateway',version:'0.1.0'}});
    }
    if (msg.method === 'ping') return success({});
    if (phase !== 'ready') return error(-32002,'Server not initialized');
    if (msg.method === 'tools/list') return success({tools});
    if (msg.method === 'tools/call') {
      if (typeof msg.params?.name !== 'string') return error(-32602,'Tool name required');
      const result = gateway.call('support-agent', msg.params.name, msg.params.arguments ?? {});
      return success({content:[{type:'text',text:JSON.stringify(result)}], ...(result.decision === 'denied' ? {isError:true} : {})});
    }
    return error(-32601,'Method not found');
  };
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const handle = createProtocol();
  const lines = createInterface({input:process.stdin,crlfDelay:Infinity});
  for await (const line of lines) {
    const response = handle(line);
    if (response) process.stdout.write(JSON.stringify(response) + '\n');
  }
}
