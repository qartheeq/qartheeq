import { readRevision } from '../src/git.ts';
import { makePlan } from '../src/policy.ts';
import { repository } from '../src/center/types.ts';
const [base, head] = process.argv.slice(2);
if (![base, head].every((sha) => /^[0-9a-f]{40}$/.test(sha))) throw Error('Missing trusted revisions');
const plan = makePlan(readRevision('.', repository, base, head));
console.log(
  JSON.stringify(
    {
      scope: plan.scope,
      changedFiles: plan.count,
      checks: plan.requirements.map((r) => r.id),
      blockingRules: plan.findings.filter((f) => f.blocking).map((f) => f.rule),
    },
    null,
    2,
  ),
);
if (plan.blockers.length) process.exitCode = 1;
