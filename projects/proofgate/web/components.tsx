import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Download,
  FileCode2,
  GitBranch,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
  Activity,
  Lock,
  ArrowRight,
  RotateCcw,
  KeyRound,
  GitPullRequest,
} from 'lucide-react';
import type { Choice, Inspection, Result, Report, Span, Scenario } from '../src/center/types.ts';

export const scenarios: Record<Scenario, string> = {
  unsafe: 'Guest access',
  fixed: 'Corrected policy',
  tampered: 'Altered evidence',
  docs: 'Documentation',
};
export function shorten(sha: string) {
  return sha.slice(0, 8);
}
export function download(data: Result | Inspection) {
  const link = document.createElement('a');
  link.download = 'proofgate-' + data.id + '.json';
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  );
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Trace({ data }: { data: Result | Inspection }) {
  const total = data.trace.reduce((n, s) => n + s.duration, 0);
  return (
    <section className="card trace">
      <div className="cardTitle">
        <h2>
          <Activity />
          Execution trace
        </h2>
        <button className="line" onClick={() => download(data)}>
          <Download />
          Export JSON
        </button>
      </div>
      <div className="meta traceMeta">
        <code>{data.id}</code>
        <span>{total.toFixed(2)} ms</span>
      </div>
      <ol>
        {data.trace.map((s: Span, i) => (
          <li key={i} className={s.state}>
            <div className="traceIcon">
              {s.state === 'stop' ? <X /> : s.state === 'wait' ? <Clock3 /> : <Check />}
            </div>
            <div>
              <h3>{s.name}</h3>
              <p>{s.detail}</p>
              <div className="rail">
                <div
                  style={{
                    marginLeft: (100 * s.elapsed) / (total || 1) + '%',
                    width: (100 * s.duration) / (total || 1) + '%',
                  }}
                />
              </div>
            </div>
            <code>{s.duration.toFixed(2)} ms</code>
          </li>
        ))}
      </ol>
      <p className="footnote">
        Measured during this run. Each bar shows where a step falls in the total elapsed time.
      </p>
    </section>
  );
}
export function Risk({
  report,
  onGenerate,
  busy,
}: {
  report: Report;
  onGenerate?: (token: string) => void;
  busy: boolean;
}) {
  const [token, setToken] = useState('');
  return (
    <section className="card risk">
      <div className="cardTitle">
        <h2>
          <Sparkles />
          AI risk report
        </h2>
        <span className={'chip ' + report.risk}>
          <i />
          {report.risk} risk
        </span>
      </div>
      <p>{report.summary}</p>
      <div className="recommend">
        <h3>Recommended action</h3>
        <p>{report.action}</p>
      </div>
      <details>
        <summary>
          <ChevronRight />
          {report.source}
        </summary>
        <p>{report.signals.join(' · ') || 'No matching signal'}</p>
        <p>
          {report.source === 'Local classifier'
            ? 'A small model trained on synthetic examples assigns the risk level. Explanations come from matched signals.'
            : 'Generated from structured signals. Check this advice against the diff.'}{' '}
          The report cannot approve a release.
        </p>
      </details>
      {report.fallback && <p role="status">{report.fallback}</p>}
      {onGenerate && (
        <details>
          <summary>
            <KeyRound />
            Generate with Azure OpenAI
          </summary>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onGenerate(token);
              setToken('');
            }}
          >
            <label>
              Report access token
              <input
                type="password"
                required
                minLength={32}
                autoComplete="off"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </label>
            <button disabled={busy} className="line">
              Send signals to Azure
            </button>
          </form>
        </details>
      )}
    </section>
  );
}
function diff(before: string, after: string) {
  const old = before.trimEnd().split('\n'),
    fresh = after.trimEnd().split('\n');
  const rows: { kind: string; n: number; text: string }[] = [];
  // The lab edits individual policy lines and appends documentation.
  for (let i = 0; i < Math.max(old.length, fresh.length); i++) {
    if (old[i] === fresh[i]) rows.push({ kind: ' ', n: i + 1, text: old[i] });
    else {
      if (old[i] !== undefined) rows.push({ kind: '-', n: i + 1, text: old[i] });
      if (fresh[i] !== undefined) rows.push({ kind: '+', n: i + 1, text: fresh[i] });
    }
  }
  return rows;
}
export function Demo({
  result,
  busy,
  run,
  generate,
  seeTrace,
}: {
  result: Result;
  busy: boolean;
  run: (s: Scenario, c: Choice) => void;
  generate?: (token: string) => void;
  seeTrace: () => void;
}) {
  const { scenario, checks, outcome, report, choice, observation, plan } = result;
  const blocked = outcome === 'Blocked';
  const pending = outcome === 'In review';
  const Icon = blocked ? XCircle : pending ? Clock3 : CheckCircle2;
  const reason =
    scenario === 'unsafe'
      ? 'Guests gained read access to protected data.'
      : scenario === 'tampered'
        ? 'The test artifact changed after signing.'
        : choice === 'reject' && scenario !== 'docs'
          ? 'The reviewer requested changes.'
          : pending
            ? 'All automated checks passed. A fresh approval is required.'
            : 'Every required check passed for this revision.';
  const action =
    scenario === 'unsafe' ? 'Apply fix' : scenario === 'tampered' ? 'Restore evidence' : 'Reset demo';
  return (
    <>
      <section className={'banner ' + (blocked ? 'bad' : pending ? 'waiting' : 'good')} role="status">
        <div className="statusIcon">
          <Icon />
        </div>
        <div>
          <h2>{pending ? 'Awaiting approval' : blocked ? 'Release blocked' : 'Release allowed'}</h2>
          <p>{reason}</p>
        </div>
        <button
          className="line"
          disabled={busy}
          onClick={() => run(action === 'Reset demo' ? 'unsafe' : 'fixed', 'pending')}
        >
          {action}
          {action === 'Reset demo' ? <RotateCcw /> : <ArrowRight />}
        </button>
      </section>
      <div className="grid">
        <div className="stack">
          <section className="card diff">
            <div className="cardTitle">
              <h2>
                <FileCode2 />
                {result.revision.changes[0].path}
              </h2>
              <div className="counts">
                <b>+{observation.additions}</b> <b>−{observation.deletions}</b>
              </div>
            </div>
            <div className="code" aria-label="Changes from the base revision">
              {diff(result.before, result.after).map(({ n, kind, text }, i) => (
                <div className={kind === '+' ? 'add' : kind === '-' ? 'remove' : ''} key={i}>
                  <span>{n}</span>
                  <span>{kind}</span>
                  <code>{text}</code>
                </div>
              ))}
            </div>
          </section>
          <section className="card checks">
            <div className="cardTitle">
              <h2>
                <ShieldCheck />
                Independent checks
              </h2>
              <span className="muted">
                {checks.filter((c) => c.status === 'passed').length} of {checks.length} passed
              </span>
            </div>
            {checks.map((c) => (
              <details key={c.id} className={c.status}>
                <summary>
                  {c.status === 'passed' ? (
                    <CheckCircle2 />
                  ) : c.status === 'failed' ? (
                    <XCircle />
                  ) : (
                    <Clock3 />
                  )}
                  <strong>{c.label}</strong>
                  <span>{c.status}</span>
                  <ChevronRight />
                </summary>
                <p>{c.detail}</p>
              </details>
            ))}
            <button className="plain" onClick={seeTrace}>
              <Activity />
              View execution trace <ArrowRight />
            </button>
          </section>
        </div>
        <div className="stack">
          <Risk report={report} onGenerate={generate} busy={busy} />
          {scenario !== 'docs' && (
            <section className="card approval">
              <h2>
                <GitPullRequest />
                Human review
              </h2>
              <p>
                {choice === 'approve'
                  ? 'Simulated approval recorded.'
                  : choice === 'reject'
                    ? 'Changes requested in this simulation.'
                    : 'Act as the reviewer for this demo.'}{' '}
                {blocked && scenario !== 'fixed'
                  ? 'Approval cannot override a failed check.'
                  : 'A new commit resets the decision.'}
              </p>
              <div className="votes">
                <button
                  disabled={busy || choice === 'approve'}
                  className="approve"
                  onClick={() => run(scenario, 'approve')}
                >
                  <Check />
                  {choice === 'approve' ? 'Approved' : 'Approve'}
                </button>
                <button
                  className="line"
                  disabled={busy || choice === 'reject'}
                  onClick={() => run(scenario, 'reject')}
                >
                  {choice === 'reject' ? 'Requested' : 'Request changes'}
                </button>
              </div>
            </section>
          )}
          <details className="card details">
            <summary>
              <Lock />
              Revision evidence
              <ChevronRight />
            </summary>
            <dl>
              {Object.entries(plan.scope).map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>
                    <code>{value}</code>
                  </dd>
                </div>
              ))}
            </dl>
            {result.reasons.map((r) => (
              <p key={r}>{r}</p>
            ))}
            <button className="line" onClick={() => download(result)}>
              <Download />
              Export run
            </button>
          </details>
        </div>
      </div>
    </>
  );
}
export function History({ runs, open }: { runs: Result[]; open: (r: Result) => void }) {
  return (
    <section className="card history">
      <div className="cardTitle">
        <h2>
          <Clock3 />
          Demo evaluations
        </h2>
        <span className="muted">This session · {runs.length}</span>
      </div>
      {runs.map((r, index) => (
        <button key={index} onClick={() => open(r)}>
          <GitBranch />
          <div>
            <strong>{scenarios[r.scenario]}</strong>
            <p>
              {shorten(r.revision.head)} ·{' '}
              {r.scenario === 'docs'
                ? 'Review exempt'
                : r.choice === 'pending'
                  ? 'No review'
                  : r.choice === 'approve'
                    ? 'Approved'
                    : 'Changes requested'}
            </p>
          </div>
          <span
            className={
              'chip ' + (r.outcome === 'Blocked' ? 'High' : r.outcome === 'Allowed' ? 'Low' : 'Medium')
            }
          >
            {r.outcome}
          </span>
          <ChevronRight />
        </button>
      ))}
      <p className="footnote">
        Select a run to inspect its trace. Up to 20 demo results stay in this tab until you reload.
      </p>
    </section>
  );
}
