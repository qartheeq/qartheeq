import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fork } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { CheckoutEngine, type Result } from '../src/engine.ts';
import { createRouter } from '../src/routes.ts';

const input = { sku: 'mug', quantity: 2 };
function database(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'checkout-lab-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'checkout.sqlite');
}

test('a post-commit timeout survives closing and reopening the database', t => {
  const path = database(t);
  const first = new CheckoutEngine({databasePath:path});
  assert.equal(first.checkout('restart-key', input, 'timeout-after-commit').status, 504);
  const order = first.lookup('restart-key');
  assert.ok(order);
  first.close();

  const reopened = new CheckoutEngine({databasePath:path});
  try {
    assert.deepEqual(reopened.lookup('restart-key'), order);
    assert.deepEqual(reopened.checkout('restart-key', input, 'healthy').body.order, order);
    assert.equal(reopened.checkout('restart-key', {...input, quantity:3}, 'healthy').status, 409);
    assert.equal(reopened.snapshot().orders, 1);
    assert.equal(reopened.snapshot().replays, 1);
    assert.equal(reopened.snapshot().failures, 1);
  } finally { reopened.close(); }
});

test('pre-commit failure, payload ownership and attempt count persist', t => {
  const path = database(t);
  const first = new CheckoutEngine({databasePath:path});
  assert.equal(first.checkout('persistent-failure', input, 'unavailable-before-commit').status, 503);
  first.close();

  const reopened = new CheckoutEngine({databasePath:path});
  try {
    assert.equal(reopened.lookup('persistent-failure'), null);
    assert.equal(reopened.checkout('persistent-failure', {...input, quantity:1}, 'healthy').status, 409);
    assert.equal(reopened.checkout('persistent-failure', input, 'unavailable-before-commit').status, 201);
    assert.equal(reopened.snapshot().orders, 1);
  } finally { reopened.close(); }
});

test('six independent processes race on one database and produce exactly one order', { timeout: 15000 }, async t => {
  const path = database(t);
  const setup = new CheckoutEngine({ databasePath:path });
  setup.close();
  const fixture = fileURLToPath(new URL('fixtures/checkout-worker.ts', import.meta.url));
  const workers = Array.from({length:6}, () => fork(fixture, [path], {stdio:['ignore','ignore','pipe','ipc']}));
  t.after(() => { for (const child of workers) if (child.exitCode === null) child.kill(); });
  const ready = workers.map(worker => new Promise<void>((resolve,reject) => {
    worker.once('error',reject);
    worker.once('exit',code=>reject(new Error('Worker exited before ready: '+code)));
    worker.on('message', msg => { if (msg && typeof msg==='object' && 'ready' in msg) resolve(); });
  }));
  const results = workers.map(worker => new Promise<Result>((resolve,reject) => {
    let stderr='';
    worker.stderr?.on('data',chunk=>{stderr+=String(chunk);});
    worker.once('error',reject);
    worker.once('exit',code=>reject(new Error('Worker exited without result: '+code+' '+stderr)));
    worker.on('message',msg=>{if(msg && typeof msg==='object' && 'status' in msg) resolve(msg as Result);});
  }));
  // Attach rejection handlers before waiting for the ready barrier.
  const allResults = Promise.all(results);
  void allResults.catch(()=>{});
  await Promise.all(ready);
  for (const worker of workers) worker.send('go');
  const replies = await allResults;
  assert.equal(replies.filter(result=>result.status===201).length,1);
  assert.equal(replies.filter(result=>result.status===200).length,5);
  assert.equal(new Set(replies.map(result=>result.body.order?.id)).size,1);
  const inspect = new CheckoutEngine({databasePath:path});
  try {
    assert.equal(inspect.snapshot().orders,1);
    assert.equal(inspect.snapshot().replays,5);
  } finally {inspect.close();}
});

test('committed data survives an abrupt worker termination after the simulated timeout', { timeout: 15000 }, async t => {
  const path = database(t);
  const fixture = fileURLToPath(new URL('fixtures/checkout-worker.ts', import.meta.url));
  const child = fork(fixture, [path, 'hold-after-commit'], {stdio:['ignore','ignore','inherit','ipc']});
  t.after(() => {if (child.exitCode === null && child.signalCode === null) child.kill();});
  const exited = new Promise<NodeJS.Signals | null>(resolve => child.once('exit',(_,signal)=>resolve(signal)));
  const result = await new Promise<Result>((resolve,reject)=>{
    child.once('error',reject);
    child.once('exit',code=>reject(new Error('Worker exited before checkout: '+code)));
    child.on('message',msg=>{
      if(msg && typeof msg==='object' && 'ready' in msg) child.send('go');
      else if(msg && typeof msg==='object' && 'status' in msg) resolve(msg as Result);
    });
  });
  assert.equal(result.status,504);
  child.kill('SIGKILL');
  assert.equal(await exited,'SIGKILL');
  const reopened = new CheckoutEngine({databasePath:path});
  try {
    const order = reopened.lookup('abrupt-exit-key');
    assert.ok(order);
    assert.deepEqual(reopened.checkout('abrupt-exit-key',{sku:'mug',quantity:1},'healthy').body.order,order);
    assert.equal(reopened.snapshot().orders,1);
  } finally {reopened.close();}
});

test('a failed event insert rolls back the order and returns a server error', async t => {
  const path = database(t);
  const engine = new CheckoutEngine({databasePath:path});
  const admin = new DatabaseSync(path);
  try {
    admin.exec("CREATE TRIGGER fail_event BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT, 'test failure'); END");
    const route=createRouter(engine);
    const send=()=>route(new Request('http://localhost/api/checkout',{method:'POST',headers:{'idempotency-key':'rollback-key'},body:JSON.stringify({input,scenario:'healthy'})}));
    assert.equal((await send()).status,500);
    assert.equal(engine.lookup('rollback-key'),null);
    assert.deepEqual(engine.snapshot(), {orders:0,replays:0,failures:0,events:[]});
    admin.exec('DROP TRIGGER fail_event');
    assert.equal((await send()).status,201);
    assert.equal(engine.snapshot().orders,1);
  } finally {admin.close();engine.close();}
});

test('writer contention returns retryable storage busy without changing order state', t => {
  const path = database(t);
  const engine = new CheckoutEngine({databasePath:path,busyTimeoutMs:10});
  const lock = new DatabaseSync(path);
  try {
    lock.exec('BEGIN IMMEDIATE');
    const blocked=engine.checkout('locked-key',input,'healthy');
    assert.equal(blocked.status,503);
    assert.match(blocked.body.error??'',/same key/);
    lock.exec('ROLLBACK');
    assert.equal(engine.checkout('locked-key',input,'healthy').status,201);
    assert.equal(engine.snapshot().orders,1);
  } finally {lock.close();engine.close();}
});

test('latest events are bounded while aggregate counts remain complete', () => {
  const engine = new CheckoutEngine();
  try {
    for(let i=0;i<112;i++) engine.checkout('bounded-key',input,'healthy');
    const state=engine.snapshot();
    assert.equal(state.orders,1);
    assert.equal(state.replays,111);
    assert.equal(state.events.length,100);
    assert.ok(state.events.every(e=>e.outcome==='replayed'));
  } finally {engine.close();}
});
