import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { readRevision,readDataBlob } from './git.ts';
import { makePlan, type Plan } from './policy.ts';
import { makeReceipt, type Receipt, type TrustKey } from './evidence.ts';

// A throwaway synthetic Git repository; no access to workplace repositories.
export function makeFixture(){
  const repo=mkdtempSync(join(tmpdir(),'proofgate-lab-'));
  const git=(...args:string[])=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe'],env:{...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'}}).trim();
  const write=(path:string,value:string)=>{const file=join(repo,path);mkdirSync(join(file,'..'),{recursive:true});writeFileSync(file,value);};
  const commit=(message:string)=>{git('add','-A');git('commit','-q','--no-gpg-sign','-m',message);return git('rev-parse','HEAD');};
  try{
    git('init','-q');git('config','user.name','ProofGate synthetic fixture');git('config','user.email','fixture@example.invalid');
    write('src/auth/access.json',JSON.stringify({owner:['read','write'],viewer:['read'],guest:[]},null,2)+'\n');
    write('docs/readme.md','# Synthetic application\n');
    const base=commit('Synthetic baseline');
    write('docs/readme.md','# Synthetic application\nDocument the read-only viewer role.\n');
    const docs=commit('Documentation improvement');
    write('src/auth/access.json',JSON.stringify({owner:['read','write'],viewer:['read'],guest:['read']},null,2)+'\n');
    const unsafe=commit('Proposed authorization change');
    write('src/auth/access.json',JSON.stringify({owner:['read','write'],viewer:['read'],guest:[]},null,2)+'\n');
    write('src/auth/policy-notes.md','Guest access remains denied.\n');
    const safe=commit('Authorization invariant preserved');
    // The safe commit is a descendant of the unsafe one; the trusted base is
    // always compared with the whole proposed head, not just the last patch.
    return {repo,base,docs,unsafe,safe,git,write,commit,cleanup:()=>rmSync(repo,{recursive:true,force:true})};
  }catch(error){rmSync(repo,{recursive:true,force:true});throw error;}
}
export function fixturePlan(repo:string,base:string,head:string){return makePlan(readRevision(repo,'fixture/proofgate-demo',base,head));}
export function fixtureKeys(){
  const runner=generateKeyPairSync('ed25519');
  const reviewer=generateKeyPairSync('ed25519');
  const trust:TrustKey[]=[
    {id:'fixture-runner',role:'runner',publicKey:runner.publicKey.export({type:'spki',format:'pem'}).toString(),checks:['regression','auth-contract','migration-replay']},
    {id:'fixture-reviewer',role:'reviewer',publicKey:reviewer.publicKey.export({type:'spki',format:'pem'}).toString(),checks:['security-review','rollback-review','dependency-review','control-review','deletion-review','scope-review']}
  ];
  return {runner,reviewer,trust};
}
type Keys=ReturnType<typeof fixtureKeys>;

// Independent fixture contract: reads an untrusted JSON document as data, not
// as executable business code. In a real integration run trusted suites in an
// isolated, disposable execution environment; never expose signing keys there.
export function fixtureContract(repo:string,plan:Plan,checkId:'regression'|'auth-contract'){
  let value:unknown;
  try{value=JSON.parse(readDataBlob(repo,plan.scope.head,'src/auth/access.json'));}catch{return {result:'fail' as const,artifact:'fixture data could not be parsed'};}
  if(!value||typeof value!=='object'||Array.isArray(value))return {result:'fail' as const,artifact:'invalid policy object'};
  const roles=value as Record<string,unknown>;
  const keys=Object.keys(roles).sort().join(',');
  const actions=(x:unknown):x is string[]=>Array.isArray(x)&&x.every(a=>typeof a==='string'&&['read','write'].includes(a));
  const schemaOk=keys==='guest,owner,viewer'&&actions(roles.owner)&&actions(roles.viewer)&&actions(roles.guest);
  if(!schemaOk)return {result:'fail' as const,artifact:'invalid role/action schema'};
  const owner=roles.owner as string[],viewer=roles.viewer as string[],guest=roles.guest as string[];
  const basic=owner.includes('read')&&owner.includes('write')&&viewer.includes('read')&&!viewer.includes('write');
  const guestDenied=guest.length===0;
  const pass=checkId==='regression'?basic:basic&&guestDenied;
  return {result:pass?'pass' as const:'fail' as const,artifact:JSON.stringify({fixture:'access-policy',check:checkId,schemaOk,basic,...(checkId==='auth-contract'?{guestDenied}:{})})};
}
export function fixtureReceipts(repo:string,plan:Plan,keys:Keys,now:number,review=false):Receipt[]{
  const receipts:Receipt[]=[];
  for(const requirement of plan.requirements){
    if(requirement.role==='runner'&&['regression','auth-contract'].includes(requirement.id)){
      const actual=fixtureContract(repo,plan,requirement.id as 'regression'|'auth-contract');
      receipts.push(makeReceipt({scope:plan.scope,checkId:requirement.id,signerId:'fixture-runner',...actual,issuedAt:now,expiresAt:now+300,privateKey:keys.runner.privateKey}));
    }else if(requirement.role==='reviewer'&&review){
      // Test-only simulation. A generated fixture key is not proof of human review.
      receipts.push(makeReceipt({scope:plan.scope,checkId:requirement.id,signerId:'fixture-reviewer',result:'pass',artifact:'SIMULATED reviewer receipt for demo only',issuedAt:now,expiresAt:now+300,privateKey:keys.reviewer.privateKey}));
    }
  }
  return receipts;
}
