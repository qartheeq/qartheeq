import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createProtocol } from '../src/mcp.ts';

const req=(id:number,method:string,params:Record<string,unknown>={})=>JSON.stringify({jsonrpc:'2.0',id,method,params});
const init=req(1,'initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'test',version:'1'}});
const initialized=JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'});

test('initialization, notification, tool discovery and denial responses',()=>{
  const handle=createProtocol();
  assert.equal(handle(req(0,'tools/list'))?.error?.code,-32002);
  const handshake=handle(init)?.result as {protocolVersion:string};
  assert.equal(handshake.protocolVersion,'2025-11-25');
  assert.equal(handle(initialized),null);
  const list=handle(req(2,'tools/list'))?.result as {tools:{name:string}[]};
  assert.deepEqual(list.tools.map(t=>t.name),['ticket_get','ticket_update']);
  const denied=handle(req(3,'tools/call',{name:'approve',arguments:{requestId:'fake'}}))?.result as {isError:boolean};
  assert.equal(denied.isError,true);
});
test('stdio emits only JSON-RPC responses; reads and pending writes work',()=>{
  const proposal = {name:'ticket_update',arguments:{ticketId:'T-101',status:'resolved'}};
  const input=[init,initialized,req(2,'tools/list'),req(3,'tools/call',{name:'ticket_get',arguments:{ticketId:'T-101'}}),req(4,'tools/call',proposal),req(5,'tools/call',proposal)].join('\n')+'\n';
  const run=spawnSync(process.execPath,['src/mcp.ts'],{input,encoding:'utf8'});
  assert.equal(run.status,0,run.stderr);
  const replies=run.stdout.trim().split('\n').map(line=>JSON.parse(line));
  assert.equal(replies.length,5);
  assert.equal(replies[0].result.protocolVersion,'2025-11-25');
  assert.equal(JSON.parse(replies[2].result.content[0].text).decision,'allowed');
  assert.equal(JSON.parse(replies[3].result.content[0].text).decision,'approval_required');
  assert.deepEqual(JSON.parse(replies[4].result.content[0].text), JSON.parse(replies[3].result.content[0].text));
});
