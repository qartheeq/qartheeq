import { createHash } from 'node:crypto';
import type { Revision } from './git.ts';

export type Role = 'runner' | 'reviewer';
export type Requirement = { id: string; role: Role; reason: string };
export const policy = Object.freeze({
  version: 'proofgate-2',
  maxChangedFiles: 20,
  maxReceiptAgeSeconds: 3600,
  baseline: {
    id: 'regression',
    role: 'runner',
    reason: 'Independent regression evidence is required for every change.',
  },
  rules: [
    {
      id: 'auth',
      prefixes: ['src/auth/', 'src/authorization/', 'src/permissions/', 'src/security/'],
      exact: [],
      checks: [
        {
          id: 'auth-contract',
          role: 'runner',
          reason: 'Verify authorization invariants, including denied access.',
        },
        {
          id: 'security-review',
          role: 'reviewer',
          reason: 'An authorized independent reviewer must assess the access-control change.',
        },
      ],
    },
    {
      id: 'data',
      prefixes: ['migrations/', 'db/migrations/', 'src/db/', 'infra/', 'terraform/'],
      exact: [],
      checks: [
        {
          id: 'migration-replay',
          role: 'runner',
          reason: 'Validate migration or infrastructure behavior on a representative fixture.',
        },
        { id: 'rollback-review', role: 'reviewer', reason: 'Review rollback and data-loss risks.' },
      ],
    },
    {
      id: 'dependencies',
      prefixes: [],
      exact: [
        'package.json',
        'package-lock.json',
        'pnpm-lock.yaml',
        'yarn.lock',
        'requirements.txt',
        'pyproject.toml',
        'cargo.lock',
        'go.mod',
        'go.sum',
      ],
      checks: [
        {
          id: 'dependency-review',
          role: 'reviewer',
          reason: 'Review new dependencies and supply-chain changes.',
        },
      ],
    },
    {
      id: 'control-plane',
      prefixes: ['.github/', 'ci/', 'proofgate/', 'projects/proofgate/', 'tests/', 'test/'],
      exact: ['proofgate.policy.json', 'agents.md', 'claude.md', 'dockerfile'],
      checks: [
        {
          id: 'control-review',
          role: 'reviewer',
          reason: 'Review changes to the CI, agent instructions, tests or assurance mechanism itself.',
        },
      ],
    },
  ] as const,
  deletion: { id: 'deletion-review', role: 'reviewer', reason: 'A deleted file must be accounted for.' },
  large: {
    id: 'scope-review',
    role: 'reviewer',
    reason: 'Review or split a change that exceeds the file budget.',
  },
  blockedModes: ['120000', '160000'],
  forbiddenBasenames: ['.env', '.npmrc', 'id_rsa', 'id_ed25519'],
  forbiddenSuffixes: ['.pem', '.key', '.pfx', '.p12'],
});
export const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export const policyDigest = digest(JSON.stringify(policy));
export type Plan = {
  scope: { repositoryId: string; base: string; head: string; tree: string; policyDigest: string };
  count: number;
  requirements: Requirement[];
  findings: { path: string; rule: string; reason: string; blocking: boolean }[];
  blockers: string[];
};
export function makePlan(revision: Revision): Plan {
  const requirements = new Map<string, Requirement>();
  const add = (r: Requirement) => requirements.set(r.id, r);
  add(policy.baseline as Requirement);
  const findings: Plan['findings'] = [];
  const blockers: string[] = [];
  const push = (path: string, rule: string, reason: string, blocking = false) => {
    findings.push({ path, rule, reason, blocking });
    if (blocking) blockers.push(rule + ': ' + path);
  };
  for (const change of revision.changes) {
    const path = change.path.toLowerCase();
    const basename = path.split('/').at(-1)!;
    const relative = path.replace(/^projects\/[^/]+\//, '');
    for (const rule of policy.rules) {
      if (
        rule.prefixes.some((prefix) => path.startsWith(prefix) || relative.startsWith(prefix)) ||
        rule.exact.some((name) => basename === name)
      ) {
        for (const check of rule.checks) add(check as Requirement);
        push(change.path, rule.id, 'Matched trusted path policy');
      }
    }
    if (change.status === 'D') {
      add(policy.deletion as Requirement);
      push(change.path, 'deletion', 'File removal');
    }
    if (policy.blockedModes.some((mode) => [change.oldMode, change.newMode].includes(mode)))
      push(
        change.path,
        'unsupported-mode',
        'Symlink or submodule change cannot pass this lab policy',
        true,
      );
    if (
      policy.forbiddenBasenames.includes(basename) ||
      (basename.startsWith('.env.') && basename !== '.env.example') ||
      policy.forbiddenSuffixes.some((suffix) => basename.endsWith(suffix)) ||
      path.startsWith('secrets/') ||
      relative.startsWith('secrets/')
    ) {
      push(
        change.path,
        'credential-path',
        'Sensitive-looking path is blocked; no content is inspected',
        true,
      );
    }
  }
  if (revision.changes.length > policy.maxChangedFiles) {
    add(policy.large as Requirement);
    push('(change set)', 'file-budget', 'Changed file count exceeds policy budget');
  }
  return {
    scope: {
      repositoryId: revision.repositoryId,
      base: revision.base,
      head: revision.head,
      tree: revision.tree,
      policyDigest,
    },
    count: revision.changes.length,
    requirements: [...requirements.values()].sort((a, b) => a.id.localeCompare(b.id)),
    findings,
    blockers,
  };
}
