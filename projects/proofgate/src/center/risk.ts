import { timingSafeEqual } from 'node:crypto';
import type { Level, Observation, Report } from './types.ts';

// A small, inspectable Bernoulli naive Bayes model. Each row represents
// synthetic features observed together in a change, not a customer example.
const training: Record<Level, string[]> = {
  High: [
    'access regression',
    'access regression failed',
    'access failed',
    'tamper',
    'tamper failed',
    'sensitive',
    'access sensitive',
    'large failed',
    'infra failed',
    'dependencies failed',
    'controls failed',
    'infra deletion failed',
  ],
  Medium: [
    'access',
    'access verified',
    'infra',
    'controls',
    'large',
    'dependencies',
    'deletion',
    'infra verified',
    'dependencies controls',
    'controls deletion',
    'access controls',
    'large deletion',
  ],
  Low: [
    'docs',
    'docs verified',
    'verified',
    '',
    'docs',
    'verified',
    'docs verified',
    'docs',
    'verified',
    'docs verified',
    'docs',
    'verified',
  ],
};
const vocabulary = [
  ...new Set(
    Object.values(training)
      .flat()
      .flatMap((s) => s.split(' '))
      .filter(Boolean),
  ),
];
const labels = Object.keys(training) as Level[];
const weights = labels.map((label) => {
  const rows = training[label].map((s) => new Set(s.split(' ')));
  return {
    label,
    probabilities: vocabulary.map(
      (token) => (1 + rows.filter((r) => r.has(token)).length) / (2 + rows.length),
    ),
  };
});

export function classify(observation: Observation): Level {
  const active = new Set(observation.flags);
  const scores = weights.map(({ label, probabilities }) => ({
    label,
    score: probabilities.reduce((s, p, i) => s + Math.log(active.has(vocabulary[i]) ? p : 1 - p), 0),
  }));
  return scores.sort((a, b) => b.score - a.score)[0].label;
}

const findings: Record<string, [string, string, string]> = {
  regression: [
    'Guest access',
    'The proposed rule lets guests read protected data. The baseline only checks owner and viewer access.',
    'Remove guest access, rerun the authorization check and request a fresh review.',
  ],
  tamper: [
    'Evidence mismatch',
    'The test artifact changed after the runner signed it. Its contents cannot support this release.',
    'Discard the altered artifact and rerun the trusted checks.',
  ],
  sensitive: [
    'Policy blocker',
    'A changed path or file mode violates the release policy.',
    'Inspect the blocked paths and remove the policy violation.',
  ],
  failed: [
    'Failed checks',
    'The current revision has a failing check.',
    'Resolve the failure and run the checks on the new commit.',
  ],
  access: [
    'Access control',
    'This change affects permissions. A regression could expose data to an unintended role.',
    'Check that guests remain denied and verify the viewer cannot write.',
  ],
  controls: [
    'CI or tests',
    'The proposal changes controls used to validate other changes.',
    'Have a separate reviewer inspect the validation path.',
  ],
  infra: [
    'Data or infrastructure',
    'A migration or infrastructure change may affect stored data.',
    'Rehearse the rollback on a representative fixture.',
  ],
  dependencies: [
    'Dependencies',
    'The dependency set changes in this revision.',
    'Review the lockfile and the origin of new packages.',
  ],
  deletion: [
    'File removal',
    'Previously tracked files are being removed.',
    'Check references to the deleted paths before merging.',
  ],
  large: [
    'Scope',
    'This change exceeds the review budget.',
    'Split the change or request a scope review.',
  ],
  docs: [
    'Documentation',
    'Only documentation paths changed.',
    'Verify the examples against the current access policy.',
  ],
  verified: [
    'Checks passed',
    'The automated checks returned valid passing evidence.',
    'Review the proposed behavior before releasing.',
  ],
};
export function localReport(input: Observation): Report {
  const matches = Object.keys(findings)
    .filter((k) => input.flags.includes(k))
    .map((k) => findings[k]);
  const [, summary, action] = matches[0] ?? [
    '',
    'The classifier found no specific policy signal.',
    'Inspect the diff and confirm coverage with the author.',
  ];
  return {
    source: 'Local classifier',
    risk: classify(input),
    summary,
    action,
    signals: matches.map((m) => m[0]),
  };
}

type Config = { resource: string; deployment: string; key: string; access: string };
export function azureConfig(env: NodeJS.ProcessEnv = process.env): Config | null {
  const {
    PROOFGATE_AZURE_RESOURCE: resource,
    PROOFGATE_AZURE_DEPLOYMENT: deployment,
    PROOFGATE_AZURE_KEY: key,
    PROOFGATE_REPORT_TOKEN: access,
  } = env;
  if (
    !resource ||
    !/^[a-zA-Z0-9-]{2,64}$/.test(resource) ||
    !deployment ||
    !key ||
    !access ||
    access.length < 32
  )
    return null;
  return { resource, deployment, key, access };
}
export function authorized(config: Config | null, header: string | undefined) {
  if (!config || !header) return false;
  const a = Buffer.from('Bearer ' + config.access),
    b = Buffer.from(header);
  return a.length === b.length && timingSafeEqual(a, b);
}
// Only bounded, locally derived facts leave this process. No raw PR text,
// paths, code, user identity, logs, private keys or approval authority.
export async function assist(
  input: Observation,
  config: Config,
  request: typeof fetch = fetch,
): Promise<Report> {
  const fallback = localReport(input);
  const facts = {
    signals: input.flags.filter((x) => vocabulary.includes(x)),
    files: input.files,
    added: input.additions,
    removed: input.deletions,
  };
  try {
    const response = await request(
      'https://' + config.resource + '.openai.azure.com/openai/v1/chat/completions',
      {
        method: 'POST',
        headers: { 'api-key': config.key, 'Content-Type': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          model: config.deployment,
          max_completion_tokens: 500,
          messages: [
            {
              role: 'system',
              content:
                'Write a concise advisory engineering risk report using only the supplied signals. Regression means a guest gained read access. Tamper means an artifact no longer matches. Mention uncertainty. Never claim release authority. Use one short sentence per field.',
            },
            { role: 'user', content: JSON.stringify(facts) },
          ],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'advisory',
              strict: true,
              schema: {
                type: 'object',
                properties: {
                  summary: { type: 'string' },
                  action: { type: 'string' },
                  risk: { type: 'string', enum: labels },
                },
                required: ['summary', 'action', 'risk'],
                additionalProperties: false,
              },
            },
          },
        }),
      },
    );
    if (!response.ok) throw Error();
    const body = await response.json();
    const output = JSON.parse(body.choices[0].message.content);
    if (
      !labels.includes(output.risk) ||
      ![output.summary, output.action].every(
        (s) => typeof s === 'string' && s.trim() && s.length <= 400,
      ) ||
      Object.keys(output).length !== 3
    )
      throw Error();
    return {
      source: 'Azure OpenAI',
      risk: output.risk,
      summary: output.summary,
      action: output.action,
      signals: fallback.signals,
    };
  } catch {
    return {
      ...fallback,
      fallback: 'Azure did not return a usable response. Showing the local assessment.',
    };
  }
}
