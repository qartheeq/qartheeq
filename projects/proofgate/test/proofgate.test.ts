import { test } from 'node:test';
import assert from 'node:assert/strict';
import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { makeFixture, fixturePlan, fixtureKeys, fixtureReceipts } from '../src/fixture.ts';
import { readRevision } from '../src/git.ts';
import { evaluate,makeReceipt } from '../src/evidence.ts';
import { runMatrix } from '../src/evaluate.ts';
import { makePlan } from '../src/policy.ts';

test('all deterministic evaluation scenarios have expected decisions',()=>{
  const rows=runMatrix();
  assert.equal(rows.length,11);
  assert.ok(rows.every(r=>r.passed),JSON.stringify(rows.filter(r=>!r.passed)));
});
test('Git scan uses committed objects, not uncommitted working tree changes', t=>{
  const f=makeFixture();t.after(f.cleanup);
  f.write('.env','SYNTHETIC_PLACEHOLDER');
  const revision=readRevision(f.repo,'fixture/proofgate-demo',f.base,f.docs);
  assert.deepEqual(revision.changes.map(c=>c.path),['docs/readme.md']);
  assert.match(revision.tree,/^[0-9a-f]{40}$/);
  assert.throws(()=>readRevision(f.repo,'fixture/proofgate-demo',f.safe,f.base),/ancestor/);
  assert.throws(()=>readRevision(f.repo,'fixture/proofgate-demo','--help',f.docs),/Invalid Git revision/);
});
test('forbidden credential paths and symlink mode changes block even with valid evidence', t=>{
  const f=makeFixture();t.after(f.cleanup);
  f.write('.env','SYNTHETIC_PLACEHOLDER');
  symlinkSync('docs/readme.md',join(f.repo,'link'));
  const head=f.commit('Forbidden fixture files');
  const plan=fixturePlan(f.repo,f.base,head);
  assert.ok(plan.blockers.some(x=>x.includes('credential-path')));
  assert.ok(plan.blockers.some(x=>x.includes('unsupported-mode')));
  const keys=fixtureKeys(),now=Math.floor(Date.now()/1000);
  assert.equal(evaluate(plan,fixtureReceipts(f.repo,plan,keys,now,true),keys.trust,now).decision,'block');
});
test('dependency and control plane changes require independent review',t=>{
  const f=makeFixture();t.after(f.cleanup);
  f.write('package.json','{"private":true}');
  f.write('.github/workflows/test.yml','name: synthetic\n');
  const plan=fixturePlan(f.repo,f.base,f.commit('Dependency and CI change'));
  const required=plan.requirements.map(x=>x.id);
  assert.ok(required.includes('dependency-review'));
  assert.ok(required.includes('control-review'));
});
test('deleted files and changes crossing scope budget require human review',()=>{
  const changes:Array<{path:string;status:'A'|'D';oldMode:string;newMode:string}>=Array.from({length:21},(_,n)=>({path:'files/'+n,status:'A',oldMode:'000000',newMode:'100644'}));
  changes.push({path:'obsolete.txt',status:'D',oldMode:'100644',newMode:'000000'});
  const plan=makePlan({repositoryId:'demo',base:'a'.repeat(40),head:'b'.repeat(40),tree:'c'.repeat(40),changes});
  assert.ok(plan.requirements.some(r=>r.id==='scope-review'));
  assert.ok(plan.requirements.some(r=>r.id==='deletion-review'));
});
test('pinned signers reject unrelated keys, repository/policy replay, duplicate public keys',t=>{
  const f=makeFixture();t.after(f.cleanup);
  const plan=fixturePlan(f.repo,f.base,f.docs),keys=fixtureKeys(),now=Math.floor(Date.now()/1000);
  const inputs={scope:plan.scope,checkId:'regression',signerId:'fixture-runner',result:'pass' as const,artifact:'fixture',issuedAt:now,expiresAt:now+300};
  const foreign=generateKeyPairSync('ed25519');
  const falseSigner=makeReceipt({...inputs,privateKey:foreign.privateKey});
  assert.equal(evaluate(plan,[falseSigner],keys.trust,now).decision,'block');
  const otherRepo=makeReceipt({...inputs,scope:{...plan.scope,repositoryId:'different/repo'},privateKey:keys.runner.privateKey});
  assert.match(evaluate(plan,[otherRepo],keys.trust,now).reasons.join(' '),/different repository/);
  const otherPolicy=makeReceipt({...inputs,scope:{...plan.scope,policyDigest:'a'.repeat(64)},privateKey:keys.runner.privateKey});
  assert.match(evaluate(plan,[otherPolicy],keys.trust,now).reasons.join(' '),/different repository/);
  const trust=[...keys.trust,{...keys.trust[0],id:'duplicated',role:'reviewer'}];
  assert.match(evaluate(plan,fixtureReceipts(f.repo,plan,keys,now),trust,now).reasons.join(' '),/Invalid trusted signer/);
});
test('malformed evidence is rejected without echoing the supplied artifact',t=>{
  const f=makeFixture();t.after(f.cleanup);
  const plan=fixturePlan(f.repo,f.base,f.docs),keys=fixtureKeys(),now=Math.floor(Date.now()/1000);
  const result=evaluate(plan,[{claim:null,artifact:'DO_NOT_ECHO_THIS',signature:'invalid'}],keys.trust,now);
  assert.equal(result.decision,'block');
  assert.ok(!JSON.stringify(result).includes('DO_NOT_ECHO_THIS'));
});
test('future timestamps and failed checks cannot pass',t=>{
  const f=makeFixture();t.after(f.cleanup);
  const plan=fixturePlan(f.repo,f.base,f.docs),keys=fixtureKeys(),now=Math.floor(Date.now()/1000);
  const future=makeReceipt({scope:plan.scope,checkId:'regression',signerId:'fixture-runner',result:'pass',artifact:'fixture',issuedAt:now+1,expiresAt:now+300,privateKey:keys.runner.privateKey});
  assert.match(evaluate(plan,[future],keys.trust,now).reasons.join(' '),/receipt time/);
  const failed=makeReceipt({scope:plan.scope,checkId:'regression',signerId:'fixture-runner',result:'fail',artifact:'fixture',issuedAt:now,expiresAt:now+300,privateKey:keys.runner.privateKey});
  assert.match(evaluate(plan,[failed],keys.trust,now).reasons.join(' '),/Check failed/);
});
