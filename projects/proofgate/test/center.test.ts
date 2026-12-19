import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSamples } from '../src/center/samples.ts';
import { run } from '../src/center/run.ts';
import { cases, choices, repository } from '../src/center/types.ts';
import { localReport, assist, authorized, azureConfig } from '../src/center/risk.ts';
import { inspect, listPulls, reviewState, type Read } from '../src/center/github.ts';

const samples = buildSamples();
const expected = {
  unsafe: ['Blocked', 'Blocked', 'Blocked'],
  fixed: ['In review', 'Allowed', 'Blocked'],
  tampered: ['Blocked', 'Blocked', 'Blocked'],
  docs: ['Allowed', 'Allowed', 'Allowed'],
};
test('all twelve interactive decisions respect independent evidence, including a mistaken approval', () => {
  for (const scenario of cases)
    for (const [i, choice] of choices.entries()) {
      const r = run(samples, scenario, choice);
      assert.equal(r.outcome, expected[scenario][i], scenario + ' / ' + choice);
      assert.equal(r.trace.at(-1)?.name, 'Risk model');
      assert.ok(r.trace.every((span) => span.duration >= 0));
      assert.doesNotMatch(JSON.stringify(r), /PRIVATE KEY|fixture-runner|fixture-reviewer/);
    }
});
test('a fix changes the proposed revision and needs fresh approval', () => {
  const bad = run(samples, 'unsafe', 'approve'),
    next = run(samples, 'fixed', 'pending');
  assert.equal(bad.plan.scope.base, next.plan.scope.base);
  assert.notEqual(bad.plan.scope.head, next.plan.scope.head);
  assert.deepEqual(next.reasons, ['Missing passing evidence: security-review']);
  assert.equal(bad.checks.find((c) => c.id === 'regression')?.status, 'passed');
  assert.ok(bad.reasons.includes('Check failed: auth-contract'));
  assert.deepEqual(
    run(samples, 'tampered', 'approve').reasons.filter((s) => s.includes('digest')),
    ['Artifact digest mismatch: regression'],
  );
});
test('the evaluator reads the policy data, independent of the scenario name', () => {
  const mutated = structuredClone(samples);
  mutated.fixed.policy = samples.unsafe.policy;
  assert.equal(run(mutated, 'fixed', 'approve').outcome, 'Blocked');
  mutated.fixed.policy = 'null';
  assert.equal(run(mutated, 'fixed', 'approve').outcome, 'Blocked');
});
test('risk output is advisory and each evaluation has its own trace', () => {
  const results = cases.map((s) => run(samples, s, 'pending'));
  assert.deepEqual(
    results.map((r) => r.report.risk),
    ['High', 'Medium', 'High', 'Low'],
  );
  assert.equal(new Set(results.map((r) => r.id)).size, cases.length);
  assert.equal(
    localReport({ ...results[0].observation, flags: ['access', 'failed', 'regression', 'large'] }).risk,
    'High',
  );
});
const config = {
  resource: 'example',
  deployment: 'sample',
  key: 'unit-test-placeholder',
  access: 'x'.repeat(32),
};
test('Azure report requests require a separate access token and validate the resource host', () => {
  const env = {
    ...process.env,
    PROOFGATE_AZURE_RESOURCE: 'unsafe/path',
    PROOFGATE_AZURE_DEPLOYMENT: 'sample',
    PROOFGATE_AZURE_KEY: 'placeholder',
    PROOFGATE_REPORT_TOKEN: 'x'.repeat(32),
  };
  assert.equal(azureConfig(env), null);
  assert.equal(authorized(config, 'Bearer wrong'), false);
  assert.equal(authorized(config, 'Bearer ' + config.access), true);
  assert.equal(authorized(null, undefined), false);
});
test('model sees only aggregate features and cannot overturn a failed check', async () => {
  const result = run(samples, 'unsafe', 'approve');
  const report = await assist(result.observation, config, async (url, options) => {
    assert.equal(String(url), 'https://example.openai.azure.com/openai/v1/chat/completions');
    assert.doesNotMatch(
      String(options?.body),
      /src\/auth|fixture-runner|unit-test-placeholder|repositoryId/,
    );
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({ risk: 'Low', summary: 'Test advice', action: 'Inspect the diff' }),
          },
        },
      ],
    });
  });
  assert.equal(report.source, 'Azure OpenAI');
  assert.equal(result.outcome, 'Blocked');
});
test('provider errors, unexpected fields and malformed output fall back to local evidence', async () => {
  const observation = run(samples, 'unsafe', 'pending').observation;
  for (const response of [
    new Response(null, { status: 429 }),
    Response.json({ choices: [{ message: { content: 'invalid' } }] }),
    Response.json({
      choices: [
        { message: { content: '{"risk":"Low","summary":"test","action":"test","allow":true}' } },
      ],
    }),
  ]) {
    const report = await assist(observation, config, async () => response);
    assert.equal(report.source, 'Local classifier');
    assert.equal(report.risk, 'High');
    assert.ok(report.fallback);
  }
});

const sha = 'a'.repeat(40),
  base = 'b'.repeat(40),
  repo = { full_name: repository };
const pull = {
  user: { login: 'author', type: 'User' },
  number: 8,
  title: 'A test PR',
  state: 'open',
  draft: false,
  changed_files: 1,
  head: { sha, repo },
  base: { sha: base, repo },
};
const vote = { state: 'APPROVED', commit_id: sha, user: { login: 'reviewer', type: 'User' } };
function simulate(
  options: { moved?: boolean; unrelated?: boolean; partial?: boolean; fork?: boolean } = {},
): Read {
  let count = 0;
  return async <T>(path: string) => {
    if (path === 'pulls/8')
      return {
        ...pull,
        head: { sha: options.moved && count++ ? 'f'.repeat(40) : sha, repo: options.fork ? null : repo },
      } as T;
    if (path.includes('/reviews')) return [vote] as T;
    if (path.includes('/files'))
      return (
        options.partial
          ? []
          : [
              {
                filename: 'notes.md',
                previous_filename: 'projects/example/src/auth/a.ts',
                status: 'renamed',
                additions: 1,
                deletions: 1,
              },
            ]
      ) as T;
    if (path.startsWith('actions/'))
      return {
        workflow_runs: [
          {
            id: 10,
            status: 'completed',
            conclusion: 'success',
            event: 'pull_request',
            head_sha: sha,
            pull_requests: [
              { number: 8, base: { sha: options.unrelated ? 'd'.repeat(40) : base }, head: { sha } },
            ],
          },
        ],
      } as T;
    if (path.startsWith('pulls?')) return [pull, { ...pull, head: { repo: null } }] as T;
    throw Error('unexpected route');
  };
}
test('read-only GitHub inspection preserves rename origin, monorepo scope and exact CI provenance', async () => {
  const result = await inspect(8, ['reviewer'], simulate());
  assert.deepEqual(result.reviewers, ['reviewer']);
  assert.equal(result.ci, 'success');
  assert.ok(
    result.requirements.includes('auth-contract') && result.requirements.includes('deletion-review'),
  );
  assert.equal('outcome' in result, false);
  assert.equal((await inspect(8, ['reviewer'], simulate({ unrelated: true }))).ciId, null);
});
test('unsupported repositories, partial diffs and changed heads cannot return a verified snapshot', async () => {
  assert.equal((await listPulls(simulate())).length, 1);
  for (const options of [{ moved: true }, { partial: true }, { fork: true }])
    await assert.rejects(inspect(8, ['reviewer'], simulate(options)));
  await assert.rejects(inspect(-1, [], simulate()));
});
test('stale, self, bot, untrusted, dismissed and superseded review approvals cannot satisfy review', async () => {
  const p = (await listPulls(simulate()))[0];
  for (const reviews of [
    [{ ...vote, commit_id: base }],
    [{ ...vote, user: pull.user }],
    [{ ...vote, user: { login: 'reviewer', type: 'Bot' } }],
    [{ ...vote, user: { login: 'random', type: 'User' } }],
    [vote, { ...vote, state: 'DISMISSED' }],
    [vote, { ...vote, state: 'CHANGES_REQUESTED' }],
  ]) {
    assert.deepEqual(reviewState(p, reviews, ['reviewer', 'author']).reviewers, []);
  }
  assert.equal(
    reviewState(p, [vote, { ...vote, state: 'COMMENTED' }], ['reviewer']).reviewers.length,
    1,
  );
});
