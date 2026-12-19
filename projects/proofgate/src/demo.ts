import { makeFixture, fixturePlan, fixtureKeys, fixtureReceipts } from './fixture.ts';
import { evaluate } from './evidence.ts';

const f=makeFixture();
try{
  const keys=fixtureKeys(),now=Math.floor(Date.now()/1000);
  for(const [label,head] of [['Safe docs change',f.docs],['Unsafe authorization proposal',f.unsafe],['Corrected authorization proposal',f.safe]]){
    const plan=fixturePlan(f.repo,f.base,head);
    const receipts=fixtureReceipts(f.repo,plan,keys,now,true);
    const result=evaluate(plan,receipts,keys.trust,now);
    console.log('\n'+label);
    console.log('Changed files:',plan.count,'| Decision:',result.decision.toUpperCase());
    console.table(plan.requirements.map(r=>({check:r.id,role:r.role,evidence:result.accepted.includes(r.id)?'verified pass':'missing or failed'})));
    for(const reason of result.reasons)console.log('-',reason);
  }
  console.log('\nAll data, keys and review receipts are synthetic. No model or real credentials were used.');
}finally{f.cleanup();}
