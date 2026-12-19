import { makePlan } from '../policy.ts';
import type { Change } from '../git.ts';
import { repository, type Pull, type Inspection, type Observation } from './types.ts';
import { localReport } from './risk.ts';
import { startTrace } from './trace.ts';

type User = { login: string; type: string };
type RawPull = {
  number: number;
  title: string;
  user: User;
  state: string;
  head: { sha: string; repo: { full_name: string } | null };
  base: { sha: string; repo: { full_name: string } };
  changed_files: number;
  draft: boolean;
};
type Review = { user: User | null; state: string; commit_id: string };
type File = {
  filename: string;
  previous_filename?: string;
  status: string;
  additions: number;
  deletions: number;
};
type Workflow = {
  head_sha: string;
  event: string;
  status: string;
  conclusion: string | null;
  id: number;
  pull_requests: { number: number; head: { sha: string }; base: { sha: string } }[];
};
export type Read = <T>(path: string) => Promise<T>;

export const github: Read = async <T>(path: string) => {
  const response = await fetch('https://api.github.com/repos/' + repository + '/' + path, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ProofGate-portfolio' },
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    cache: 'no-store',
  });
  if (
    !response.ok ||
    (response.headers.get('link')?.includes('rel="next"') && !path.startsWith('pulls?'))
  )
    throw Error('Incomplete GitHub response');
  return (await response.json()) as T;
};
function sameRepository(p: RawPull) {
  return p.head.repo?.full_name === repository && p.base.repo?.full_name === repository;
}
function toPull(p: RawPull): Pull {
  if (!sameRepository(p) || ![p.head.sha, p.base.sha].every((s) => /^[a-f0-9]{40}$/.test(s)))
    throw Error('Unsupported repository or revision');
  return {
    number: p.number,
    title: p.title.slice(0, 200),
    author: p.user.login,
    state: p.state,
    head: p.head.sha,
    base: p.base.sha,
    fileCount: p.changed_files ?? 0,
    draft: p.draft,
  };
}
export async function listPulls(read: Read = github) {
  const rows = await read<RawPull[]>('pulls?state=open&per_page=30');
  return rows.filter(sameRepository).map(toPull);
}
// The reviews endpoint returns chronological records. Comments do not
// erase decisions. Dismissals, later requests and new commits invalidate them.
export function reviewState(p: Pull, rows: Review[], trusted: string[]) {
  const latest = new Map<string, Review>();
  const allowed = new Set(trusted.map((n) => n.toLowerCase()));
  for (const item of rows) {
    const name = item.user?.login.toLowerCase();
    if (!name || item.user?.type !== 'User' || !allowed.has(name) || name === p.author.toLowerCase())
      continue;
    if (item.state === 'COMMENTED' || item.state === 'PENDING') continue;
    latest.set(name, item);
  }
  const valid = [...latest]
    .filter(([, r]) => r.state === 'APPROVED' && r.commit_id === p.head)
    .map(([name]) => name);
  if ([...latest.values()].some((r) => r.state === 'CHANGES_REQUESTED'))
    return { review: 'Changes requested', reviewers: [] };
  return {
    review: valid.length ? 'Approved on GitHub' : 'Awaiting independent review',
    reviewers: valid,
  };
}
export function paths(files: File[]): Change[] {
  const out: Change[] = [];
  for (const file of files) {
    if (
      !file.filename ||
      !['added', 'removed', 'modified', 'renamed', 'changed', 'copied'].includes(file.status)
    )
      throw Error('Unknown file status');
    if (file.status === 'renamed') {
      if (!file.previous_filename) throw Error('Rename origin missing');
      out.push({ path: file.previous_filename, status: 'D', oldMode: 'unknown', newMode: 'unknown' });
    }
    out.push({
      path: file.filename,
      status:
        file.status === 'removed'
          ? 'D'
          : file.status === 'modified' || file.status === 'changed'
            ? 'M'
            : 'A',
      oldMode: 'unknown',
      newMode: 'unknown',
    });
  }
  return out;
}

export async function inspect(
  number: number,
  trusted: string[],
  read: Read = github,
): Promise<Inspection> {
  if (!Number.isSafeInteger(number) || number < 1 || number > 99999999)
    throw Error('Invalid pull number');
  const { id, record, spans } = startTrace();
  const path = 'pulls/' + number;
  const pull = toPull(await read<RawPull>(path));
  if (pull.number !== number || pull.fileCount < 1 || pull.fileCount > 100)
    throw Error('Incomplete review scope');
  record('GitHub reader', 'Pinned PR #' + number + ' to ' + pull.head.slice(0, 8) + '.');
  const [files, reviews, runs] = await Promise.all([
    read<File[]>(path + '/files?per_page=100'),
    read<Review[]>(path + '/reviews?per_page=100'),
    read<{ workflow_runs: Workflow[] }>(
      'actions/workflows/portfolio-ci.yml/runs?event=pull_request&head_sha=' +
        pull.head +
        '&per_page=100',
    ),
  ]);
  if (files.length !== pull.fileCount || reviews.length > 100) throw Error('Incomplete pull request');
  const changes = paths(files);
  // REST file metadata omits file modes. Never use this plan for signing.
  const plan = makePlan({
    repositoryId: repository,
    base: pull.base,
    head: pull.head,
    tree: 'unverified',
    changes,
  });
  record(
    'Policy agent',
    files.length + ' files, ' + plan.requirements.length + ' required checks.',
    plan.blockers.length ? 'stop' : 'ok',
  );
  const vote = reviewState(pull, reviews, trusted);
  const ci = runs.workflow_runs
    .filter(
      (r) =>
        r.event === 'pull_request' &&
        r.head_sha === pull.head &&
        r.pull_requests?.some(
          (pr) => pr.number === number && pr.head.sha === pull.head && pr.base.sha === pull.base,
        ),
    )
    .sort((a, b) => b.id - a.id)[0];
  const success = ci?.status === 'completed' && ci.conclusion === 'success';
  record(
    'Workflow evidence',
    ci?.conclusion || ci?.status || 'No matching CI run',
    success ? 'ok' : 'wait',
  );
  record('GitHub review', vote.review, vote.reviewers.length ? 'ok' : 'wait');
  const again = toPull(await read<RawPull>(path));
  if (
    again.number !== number ||
    again.head !== pull.head ||
    again.base !== pull.base ||
    again.fileCount !== pull.fileCount ||
    again.state !== pull.state ||
    again.draft !== pull.draft
  )
    throw Error('Pull request changed');
  const blockers = [...plan.blockers];
  if (pull.state !== 'open' || pull.draft) blockers.push('Closed or draft pull request');
  if (!success) blockers.push('Missing successful CI for this revision and base');
  if (!vote.reviewers.length) blockers.push(vote.review);
  const names: Record<string, string> = {
    auth: 'access',
    data: 'infra',
    'file-budget': 'large',
    dependencies: 'dependencies',
    'control-plane': 'controls',
    deletion: 'deletion',
  };
  const flags = new Set(plan.findings.map((f) => names[f.rule] || 'sensitive'));
  if (files.every((f) => /\.md$/i.test(f.filename))) flags.add('docs');
  if (ci?.conclusion === 'failure') flags.add('failed');
  const observation: Observation = {
    flags: [...flags],
    files: files.length,
    additions: files.reduce((n, f) => n + f.additions, 0),
    deletions: files.reduce((n, f) => n + f.deletions, 0),
  };
  const report = localReport(observation);
  record('Risk model', report.risk + ' advisory risk based on metadata only.');
  return {
    pull,
    paths: changes.map((c) => c.path),
    requirements: plan.requirements.map((r) => r.id),
    blockers,
    ...vote,
    ci: ci?.conclusion || ci?.status || 'No matching run',
    ciId: ci?.id ?? null,
    report,
    observation,
    trace: spans,
    id,
    checkedAt: new Date().toISOString(),
  };
}
