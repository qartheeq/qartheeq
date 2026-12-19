import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { makeFixture,fixturePlan,fixtureKeys,fixtureReceipts } from '../src/fixture.ts';

test('CLI produces an immutable plan and returns reliable release-gate exit codes',t=>{
  const f=makeFixture();t.after(f.cleanup);
  const trustDir=mkdtempSync(join(tmpdir(),'proofgate-trusted-'));t.after(()=>rmSync(trustDir,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('../src/cli.ts',import.meta.url));
  const common=['--repo',f.repo,'--repository-id','fixture/proofgate-demo','--base',f.base,'--head',f.docs];
  const plan=spawnSync(process.execPath,[cli,'plan',...common],{encoding:'utf8'});
  assert.equal(plan.status,0,plan.stderr);
  assert.deepEqual(JSON.parse(plan.stdout).scope,fixturePlan(f.repo,f.base,f.docs).scope);
  const keys=fixtureKeys();
  const trust=join(trustDir,'trust.json'),evidence=join(trustDir,'evidence.json');
  writeFileSync(trust,JSON.stringify(keys.trust));
  const receipts=fixtureReceipts(f.repo,fixturePlan(f.repo,f.base,f.docs),keys,Math.floor(Date.now()/1000));
  writeFileSync(evidence,JSON.stringify(receipts));
  const gate=()=>spawnSync(process.execPath,[cli,'gate',...common,'--trust',trust,'--evidence',evidence],{encoding:'utf8'});
  const pass=gate();assert.equal(pass.status,0,pass.stderr);assert.equal(JSON.parse(pass.stdout).decision,'allow');
  writeFileSync(evidence,'[]');
  const fail=gate();assert.equal(fail.status,1,fail.stderr);assert.equal(JSON.parse(fail.stdout).decision,'block');
  writeFileSync(evidence,'not json');
  const invalid=gate();assert.equal(invalid.status,2);
});
