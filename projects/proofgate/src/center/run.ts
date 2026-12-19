import { makePlan } from '../policy.ts';
import { makeReceipt, evaluate, type Receipt } from '../evidence.ts';
import { checkAccess } from '../access.ts';
import { fixtureKeys } from '../fixture.ts';
import { localReport } from './risk.ts';
import { startTrace } from './trace.ts';
import type { Samples, Scenario, Choice, Check, Result, Observation } from './types.ts';

const titles: Record<Scenario, string> = {
  unsafe: 'Expand viewer permissions',
  fixed: 'Restrict access to viewers',
  tampered: 'Verify a modified test artifact',
  docs: 'Document the viewer role',
};

export function run(
  samples: Samples,
  scenario: Scenario,
  choice: Choice,
  now = Math.floor(Date.now() / 1000),
): Result {
  const { id, record, spans } = startTrace();
  const sample = samples[scenario];
  const plan = makePlan(sample.revision);
  const checks: Check[] = [];
  record(
    'Policy agent',
    'Matched the committed paths to ' + plan.requirements.length + ' required checks.',
  );
  const keys = fixtureKeys();
  const receipts: Receipt[] = [];
  const flags: string[] = scenario === 'docs' ? ['docs'] : ['access'];
  const scope = plan.scope;
  const times = { issuedAt: now, expiresAt: now + 300 };
  for (const checkId of ['regression', 'auth-contract'] as const) {
    if (!plan.requirements.some((r) => r.id === checkId)) continue;
    const verdict = checkAccess(sample.policy, checkId);
    const pass = verdict.result === 'pass';
    const label = checkId === 'regression' ? 'Baseline tests' : 'Authorization contract';
    const detail =
      checkId === 'regression'
        ? pass
          ? 'Owner and viewer permissions match the contract.'
          : 'Owner or viewer permissions failed.'
        : pass
          ? 'Guests cannot read or write.'
          : 'Guest access must be empty. Received ["read"].';
    if (!pass) flags.push('failed');
    if (!pass && checkId === 'auth-contract' && scenario === 'unsafe') flags.push('regression');
    receipts.push(
      makeReceipt({
        scope,
        signerId: 'fixture-runner',
        checkId,
        ...verdict,
        ...times,
        privateKey: keys.runner.privateKey,
      }),
    );
    checks.push({ id: checkId, label, status: pass ? 'passed' : 'failed', detail });
    record(label, detail, pass ? 'ok' : 'stop');
  }
  if (scenario === 'tampered') {
    receipts[0].artifact += ' altered';
    flags.push('tamper', 'failed');
  }
  if (plan.requirements.some((r) => r.id === 'security-review')) {
    const detail =
      choice === 'pending'
        ? 'A separate reviewer must sign this revision.'
        : choice === 'reject'
          ? 'Reviewer requested changes.'
          : 'Reviewer approved this exact revision.';
    if (choice !== 'pending')
      receipts.push(
        makeReceipt({
          scope,
          signerId: 'fixture-reviewer',
          checkId: 'security-review',
          result: choice === 'approve' ? 'pass' : 'fail',
          ...times,
          artifact: 'SIMULATION ONLY: ' + choice,
          privateKey: keys.reviewer.privateKey,
        }),
      );
    checks.push({
      id: 'security-review',
      label: 'Human approval',
      status: choice === 'approve' ? 'passed' : choice === 'reject' ? 'failed' : 'pending',
      detail,
    });
    record(
      'Simulated reviewer',
      detail,
      choice === 'pending' ? 'wait' : choice === 'approve' ? 'ok' : 'stop',
    );
  }
  const decision = evaluate(plan, receipts, keys.trust, now);
  const integrity = !decision.reasons.some((r) =>
    /mismatch|signature|Malformed|Expired|Unauthorized|Duplicate/.test(r),
  );
  checks.splice(2, 0, {
    id: 'integrity',
    label: 'Evidence integrity',
    status: integrity ? 'passed' : 'failed',
    detail: integrity
      ? 'Submitted signatures and artifact digests match.'
      : 'The signed artifact digest does not match.',
  });
  const pendingOnly =
    decision.reasons.length === 1 && decision.reasons[0] === 'Missing passing evidence: security-review';
  const outcome = decision.decision === 'allow' ? 'Allowed' : pendingOnly ? 'In review' : 'Blocked';
  record(
    'Evidence verifier',
    decision.reasons.join(' · ') || 'All required receipts verified.',
    outcome === 'Allowed' ? 'ok' : pendingOnly ? 'wait' : 'stop',
  );
  if (!flags.includes('failed')) flags.push('verified');
  const lines = (s: string) => s.trimEnd().split('\n');
  const observation: Observation = {
    flags,
    files: plan.count,
    additions: lines(sample.after).filter((l) => !lines(sample.before).includes(l)).length,
    deletions: lines(sample.before).filter((l) => !lines(sample.after).includes(l)).length,
  };
  const report = localReport(observation);
  record('Risk model', report.risk + ' advisory risk. Release decision already recorded.');
  return {
    id,
    scenario,
    title: titles[scenario],
    choice,
    created: new Date(now * 1000).toISOString(),
    plan,
    revision: sample.revision,
    before: sample.before,
    after: sample.after,
    checks,
    outcome,
    reasons: decision.reasons,
    trace: spans,
    observation,
    report,
  };
}
