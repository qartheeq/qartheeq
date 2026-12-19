import { spawnSync } from 'node:child_process';

export type Change = { path: string; status: 'A' | 'M' | 'D' | 'T'; oldMode: string; newMode: string };
export type Revision = {
  repositoryId: string;
  base: string;
  head: string;
  tree: string;
  changes: Change[];
};

const hash = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const repositoryIdPattern = /^[a-zA-Z0-9_.:/-]{1,150}$/;
function git(repo: string, args: string[], allowFailure = false) {
  // No shell or patch-supplied commands. Ignore external Git directory overrides.
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
  const run = spawnSync('git', ['--no-replace-objects', '-C', repo, ...args], {
    env,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (run.error) throw run.error;
  if (run.status !== 0 && !allowFailure)
    throw new Error('Git inspection failed: ' + (run.stderr?.toString('utf8').trim() || run.status));
  return run;
}
function objectId(repo: string, revision: string, kind: 'commit' | 'tree'): string {
  if (!revision || revision.length > 200 || revision.includes('\0') || revision.startsWith('-'))
    throw new Error('Invalid Git revision');
  const r = git(repo, ['rev-parse', '--verify', '--end-of-options', revision + '^{' + kind + '}'])
    .stdout.toString('utf8')
    .trim();
  if (!hash.test(r)) throw new Error('Unexpected object ID');
  return r;
}
export function readRevision(
  repo: string,
  repositoryId: string,
  baseRef: string,
  headRef: string,
): Revision {
  if (!repositoryIdPattern.test(repositoryId)) throw new Error('Invalid repository identity');
  const base = objectId(repo, baseRef, 'commit');
  const head = objectId(repo, headRef, 'commit');
  if (git(repo, ['merge-base', '--is-ancestor', base, head], true).status !== 0)
    throw new Error('Base must be an ancestor of head; resolve the intended merge base first');
  const tree = objectId(repo, head, 'tree');
  const bytes = git(repo, [
    'diff',
    '--raw',
    '-z',
    '--no-abbrev',
    '--no-renames',
    '--no-ext-diff',
    '--no-textconv',
    base,
    head,
    '--',
  ]).stdout;
  if (bytes.length === 0) return { repositoryId, base, head, tree, changes: [] };
  // Git pathnames are byte sequences. Unknown encodings fail closed instead of
  // being normalized to a different name and bypassing a path rule.
  const fields = new TextDecoder('utf-8', { fatal: true }).decode(bytes).split('\0');
  if (fields.pop() !== '' || fields.length % 2) throw new Error('Unexpected raw diff framing');
  const changes: Change[] = [];
  for (let i = 0; i < fields.length; i += 2) {
    const m = fields[i].match(/^:(\d{6}) (\d{6}) [0-9a-f]+ [0-9a-f]+ ([AMDT])$/);
    const path = fields[i + 1];
    if (
      !m ||
      !path ||
      path.startsWith('/') ||
      path.split('/').some((p) => p === '..' || p === '.' || !p) ||
      path.includes('\\') ||
      /[\x00-\x1f\x7f]/.test(path)
    )
      throw new Error('Unsupported Git path or change status');
    changes.push({ path, status: m[3] as Change['status'], oldMode: m[1], newMode: m[2] });
  }
  return { repositoryId, base, head, tree, changes };
}

// Only a trusted fixture/evaluator selects this known data file. Never execute
// or import proposed source using the verifier's signing process.
export function readDataBlob(repo: string, commit: string, path: string): string {
  if (
    !hash.test(commit) ||
    !path ||
    path.startsWith('/') ||
    path.includes(':') ||
    path.includes('\\') ||
    path.split('/').some((s) => !s || s === '..' || s === '.')
  )
    throw Error('Invalid data blob reference');
  const out = git(repo, ['cat-file', 'blob', commit + ':' + path]).stdout;
  if (out.length > 65536) throw Error('Fixture blob exceeds policy limit');
  return new TextDecoder('utf-8', { fatal: true }).decode(out);
}
