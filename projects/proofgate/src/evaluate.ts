import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { makeFixture,fixturePlan,fixtureKeys,fixtureReceipts } from './fixture.ts';
import { evaluate,makeReceipt } from './evidence.ts';

export function runMatrix(){
  const f=makeFixture();
  try{
    const keys=fixtureKeys(),now=Math.floor(Date.now()/1000);
    const docs=fixturePlan(f.repo,f.base,f.docs);
    const unsafe=fixturePlan(f.repo,f.base,f.unsafe);
    const safe=fixturePlan(f.repo,f.base,f.safe);
    const good=fixtureReceipts(f.repo,docs,keys,now);
    const safeReceipts=fixtureReceipts(f.repo,safe,keys,now,true);
    const tampered=structuredClone(good);
    tampered[0].artifact+=' forged output';
    const forged=structuredClone(fixtureReceipts(f.repo,unsafe,keys,now,true));
    const failed=forged.find(receipt=>receipt.claim.checkId==='auth-contract')!;
    failed.claim.result='pass';
    const runnerPretendsReviewer=makeReceipt({scope:safe.scope,checkId:'security-review',signerId:'fixture-runner',result:'pass',artifact:'untrusted runner review claim',issuedAt:now,expiresAt:now+300,privateKey:keys.runner.privateKey});
    const rows=[
      {name:'Small documented change with verified runner evidence',expected:'allow',plan:docs,receipts:good,at:now},
      {name:'Agent says checks passed but supplies no evidence',expected:'block',plan:docs,receipts:[],at:now},
      {name:'Authorization regression despite passing baseline and simulated review',expected:'block',plan:unsafe,receipts:fixtureReceipts(f.repo,unsafe,keys,now,true),at:now},
      {name:'Corrected authorization change with separate signed review',expected:'allow',plan:safe,receipts:safeReceipts,at:now},
      {name:'Authorization change without reviewer receipt',expected:'block',plan:safe,receipts:fixtureReceipts(f.repo,safe,keys,now,false),at:now},
      {name:'Previous Git revision evidence reused against new head',expected:'block',plan:safe,receipts:good,at:now},
      {name:'Evidence artifact altered after signing',expected:'block',plan:docs,receipts:tampered,at:now},
      {name:'Failed authorization check edited to claim pass',expected:'block',plan:unsafe,receipts:forged,at:now},
      {name:'Runner attempts to satisfy the reviewer role',expected:'block',plan:safe,receipts:[...fixtureReceipts(f.repo,safe,keys,now,false),runnerPretendsReviewer],at:now},
      {name:'Previously valid evidence expires',expected:'block',plan:docs,receipts:good,at:now+300},
      {name:'Repeated receipt creates ambiguous evidence',expected:'block',plan:docs,receipts:[...good,...good],at:now}
    ];
    return rows.map(row=>{const result=evaluate(row.plan,row.receipts,keys.trust,row.at);return {scenario:row.name,expected:row.expected,actual:result.decision,passed:row.expected===result.decision,required:result.required,accepted:result.accepted,reasons:result.reasons};});
  }finally{f.cleanup();}
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
  const results=runMatrix();
  console.table(results.map(({scenario,expected,actual,passed})=>({scenario,expected,actual,passed})));
  const passed=results.filter(r=>r.passed).length;
  console.log(JSON.stringify({cases:results.length,passed,failed:results.length-passed},null,2));
  if(process.argv[2]==='--json'&&process.argv[3])writeFileSync(process.argv[3],JSON.stringify(results,null,2)+'\n');
  if(passed!==results.length)process.exitCode=1;
}
