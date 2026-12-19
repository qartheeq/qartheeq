import { createPublicKey, sign, verify, type KeyObject } from 'node:crypto';
import { digest, policy, type Plan, type Role } from './policy.ts';

export type Claim = {
  version:1; signerId:string; scope:Plan['scope']; checkId:string;
  result:'pass'|'fail'; issuedAt:number; expiresAt:number; artifactDigest:string
};
export type Receipt = {claim:Claim;artifact:string;signature:string};
export type TrustKey = {id:string;role:Role;publicKey:string;checks:string[]};
export type Decision = {decision:'allow'|'block';scope:Plan['scope'];findings:Plan['findings'];required:string[];accepted:string[];reasons:string[]};

function canonical(value:unknown):string {
  if(value===null || typeof value==='boolean' || typeof value==='string' || typeof value==='number')return JSON.stringify(value);
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(value && typeof value==='object')return '{'+Object.entries(value).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,v])=>JSON.stringify(key)+':'+canonical(v)).join(',')+'}';
  throw new Error('Unsupported signed value');
}
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,keys:string[])=>Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const validId=(x:unknown):x is string=>typeof x==='string'&&/^[a-zA-Z0-9_.-]{1,80}$/.test(x);
const validDigest=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
function parseClaim(value:unknown):value is Claim {
  return object(value) && exact(value,['version','signerId','scope','checkId','result','issuedAt','expiresAt','artifactDigest']) &&
    value.version===1 && validId(value.signerId)&&validId(value.checkId) &&
    (value.result==='pass'||value.result==='fail') && typeof value.issuedAt==='number' && Number.isSafeInteger(value.issuedAt) &&
    typeof value.expiresAt==='number' && Number.isSafeInteger(value.expiresAt) && validDigest(value.artifactDigest) &&
    object(value.scope) && exact(value.scope,['repositoryId','base','head','tree','policyDigest']) &&
    Object.values(value.scope).every(s=>typeof s==='string');
}
export function makeReceipt(options:{scope:Plan['scope'];checkId:string;signerId:string;result:'pass'|'fail';artifact:string;issuedAt:number;expiresAt:number;privateKey:KeyObject}):Receipt {
  const {scope,checkId,signerId,result,artifact,issuedAt,expiresAt,privateKey}=options;
  if(privateKey.asymmetricKeyType!=='ed25519')throw new Error('Ed25519 key required');
  const claim:Claim={version:1,signerId,scope:{...scope},checkId,result,issuedAt,expiresAt,artifactDigest:digest(artifact)};
  if(!parseClaim(claim)||Buffer.byteLength(artifact)>65536)throw new Error('Invalid receipt claim');
  return {claim,artifact,signature:sign(null,Buffer.from(canonical(claim)),privateKey).toString('base64')};
}
function parseTrust(value:unknown):Map<string,{config:TrustKey;key:KeyObject}> {
  if(!Array.isArray(value)||value.length>100)throw Error('Invalid trusted signer configuration');
  const signers=new Map<string,{config:TrustKey;key:KeyObject}>();
  const fingerprints=new Set<string>();
  for(const entry of value){
    if(!object(entry)||!exact(entry,['id','role','publicKey','checks'])||!validId(entry.id)||
      (entry.role!=='runner'&&entry.role!=='reviewer')||typeof entry.publicKey!=='string'||!Array.isArray(entry.checks)||
      entry.checks.length===0||!entry.checks.every(validId)||signers.has(entry.id))throw Error('Invalid trusted signer');
    const key=createPublicKey(entry.publicKey);
    if(key.asymmetricKeyType!=='ed25519')throw Error('Trusted key must be Ed25519');
    // One key cannot impersonate separate identities or roles.
    const fingerprint=digest(key.export({type:'spki',format:'der'}));
    if(fingerprints.has(fingerprint))throw Error('Duplicate trusted public key');
    fingerprints.add(fingerprint);
    signers.set(entry.id,{config:entry as TrustKey,key});
  }
  return signers;
}
export function evaluate(plan:Plan,receipts:unknown,trust:unknown,now=Math.floor(Date.now()/1000)):Decision {
  const reasons=[...plan.blockers];
  const required=new Map(plan.requirements.map(r=>[r.id,r]));
  const accepted=new Set<string>();
  const seen=new Set<string>();
  let trusted:ReturnType<typeof parseTrust>;
  try {trusted=parseTrust(trust);}catch{reasons.push('Invalid trusted signer configuration');trusted=new Map();}
  if(!Array.isArray(receipts)||receipts.length>200){reasons.push('Invalid evidence bundle');receipts=[];}
  for(const candidate of receipts as unknown[]){
    if(!object(candidate)||!exact(candidate,['claim','artifact','signature'])||!parseClaim(candidate.claim)||
       typeof candidate.artifact!=='string'||Buffer.byteLength(candidate.artifact)>65536||
       typeof candidate.signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(candidate.signature)){
      reasons.push('Malformed receipt');continue;
    }
    const claim=candidate.claim;
    const label=claim.checkId;
    const requirement=required.get(label);
    const signer=trusted.get(claim.signerId);
    if(!requirement||!signer||signer.config.role!==requirement.role||!signer.config.checks.includes(label)){
      reasons.push('Unauthorized or unexpected check: '+label);continue;
    }
    if(!verify(null,Buffer.from(canonical(claim)),signer.key,Buffer.from(candidate.signature,'base64'))){reasons.push('Invalid signature: '+label);continue;}
    if(canonical(claim.scope)!==canonical(plan.scope)){reasons.push('Receipt is for a different repository, revision or policy: '+label);continue;}
    if(claim.issuedAt>now||claim.expiresAt<=now||claim.expiresAt<=claim.issuedAt||claim.expiresAt-claim.issuedAt>policy.maxReceiptAgeSeconds||now-claim.issuedAt>policy.maxReceiptAgeSeconds){
      reasons.push('Expired or invalid receipt time: '+label);continue;
    }
    if(digest(candidate.artifact)!==claim.artifactDigest){reasons.push('Artifact digest mismatch: '+label);continue;}
    if(seen.has(label)){reasons.push('Duplicate check receipt: '+label);continue;}
    seen.add(label);
    if(claim.result!=='pass'){reasons.push('Check failed: '+label);continue;}
    accepted.add(label);
  }
  for(const check of required.keys())if(!accepted.has(check))reasons.push('Missing passing evidence: '+check);
  return {decision:reasons.length?'block':'allow',scope:plan.scope,findings:plan.findings,required:[...required.keys()],accepted:[...accepted].sort(),reasons};
}
