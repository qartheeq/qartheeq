import { readFileSync } from 'node:fs';
import { readRevision } from './git.ts';
import { makePlan } from './policy.ts';
import { evaluate } from './evidence.ts';

function flags(args:string[],allowed:string[]) {
  if(args.length%2!==0)throw Error('Flags require values');
  const entries:Record<string,string>=Object.create(null);
  for(let i=0;i<args.length;i+=2){
    if(!allowed.includes(args[i])||Object.hasOwn(entries,args[i]))throw Error('Unknown or duplicate flag: '+args[i]);
    entries[args[i]]=args[i+1];
  }
  for(const flag of allowed)if(!entries[flag])throw Error('Required flag missing: '+flag);
  return entries;
}
try{
  const command=process.argv[2];
  const common=['--repo','--repository-id','--base','--head'];
  if(command!=='plan'&&command!=='gate')throw Error('Use plan or gate');
  const args=flags(process.argv.slice(3),command==='gate'?[...common,'--trust','--evidence']:common);
  const plan=makePlan(readRevision(args['--repo'],args['--repository-id'],args['--base'],args['--head']));
  if(command==='plan')console.log(JSON.stringify(plan,null,2));
  else{
    // The trust file must live outside the proposed/agent-controlled workspace.
    // CLI does not run any untrusted test, arbitrary shell command or network request.
    const load=(path:string)=>{const bytes=readFileSync(path);if(bytes.length>16*1024*1024)throw Error('Evidence input exceeds the lab limit');return JSON.parse(bytes.toString('utf8'));};
    const result=evaluate(plan,load(args['--evidence']),load(args['--trust']));
    console.log(JSON.stringify(result,null,2));
    process.exitCode=result.decision==='allow'?0:1;
  }
}catch(error){
  console.error(error instanceof Error?error.message:'Unrecognized error');
  process.exitCode=2;
}
