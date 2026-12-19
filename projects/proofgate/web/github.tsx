import { useState } from 'react';
import { ExternalLink, GitPullRequest, RefreshCw, ShieldCheck, Search } from 'lucide-react';
import { repoUrl, repository, type Inspection, type Pull } from '../src/center/types.ts';
import { Risk, shorten, Trace } from './components.tsx';

export async function send(body: object, token?: string) {
  const response = await fetch('/api/center', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify({ ...body, assist: !!token }),
    signal: AbortSignal.timeout(35000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.message || 'Request unavailable. Please try again.');
  return data;
}
export function GitHub({ allowed }: { allowed: boolean }) {
  const [rows, setRows] = useState<Pull[] | null>(null);
  const [number, setNumber] = useState('');
  const [pr, setPr] = useState<Inspection | null>(null);
  const [busy, setBusy] = useState(false);
  const [available, setAvailable] = useState(false);
  const [error, setError] = useState('');
  async function load(n?: number, token?: string) {
    setError('');
    setBusy(true);
    setPr(null);
    try {
      if (n) {
        setNumber(String(n));
        const data = await send({ mode: 'github', number: n }, token);
        setPr(data.result);
        setAvailable(data.aiAvailable);
      } else {
        setRows(null);
        setRows((await send({ mode: 'list' })).pulls);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'GitHub unavailable.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack github">
      <section className="card">
        <div className="cardTitle">
          <h2>
            <GitPullRequest />
            {repository}
          </h2>
          <a className="plain" target="_blank" rel="noreferrer" href={repoUrl + '/pulls'}>
            Open on GitHub <ExternalLink />
          </a>
        </div>
        {allowed ? (
          <>
            <p>
              Inspect a same-repository pull request. Reviews stay on GitHub. This dashboard has
              read-only access.
            </p>
            <form
              className="prForm"
              onSubmit={(e) => {
                e.preventDefault();
                void load(Number(number));
              }}
            >
              <label>
                PR number
                <input
                  aria-label="PR number"
                  type="number"
                  min="1"
                  max="99999999"
                  required
                  placeholder="e.g. 12"
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                />
              </label>
              <button className="primary" disabled={busy}>
                <Search />
                Inspect PR
              </button>
              <button className="line" type="button" disabled={busy} onClick={() => load()}>
                <RefreshCw />
                List open PRs
              </button>
            </form>
          </>
        ) : (
          <p>
            This offline replay contains only the demo. Run the Next.js dashboard to inspect live pull
            requests.
          </p>
        )}
        {busy && <p role="status">Reading GitHub…</p>}
        {error && <p role="alert">{error}</p>}
        {rows && (
          <div className="prList">
            {!rows.length && (
              <p>
                No same-repository PRs in the first 30 open results. Try a PR number or use the demo.
              </p>
            )}
            {rows.map((p) => (
              <button className="plain" disabled={busy} key={p.number} onClick={() => load(p.number)}>
                #{p.number} · {p.title}
              </button>
            ))}
          </div>
        )}
      </section>
      {pr && (
        <>
          <div className="grid">
            <section className="card live">
              <h2>
                #{pr.pull.number} {pr.pull.title}
              </h2>
              <p>
                {pr.pull.author} · {pr.pull.state} · <code>{shorten(pr.pull.head)}</code>
              </p>
              <h3>Advisory snapshot</h3>
              <p>
                CI ·{' '}
                {pr.ciId ? (
                  <a href={repoUrl + '/actions/runs/' + pr.ciId} target="_blank" rel="noreferrer">
                    {pr.ci}
                  </a>
                ) : (
                  pr.ci
                )}
              </p>
              <p>
                Review · {pr.review} {pr.reviewers.join(', ')}
              </p>
              {pr.blockers.map((x) => (
                <p key={x} className="stopText">
                  {x}
                </p>
              ))}
              <p>
                <ShieldCheck /> File metadata cannot prove release readiness. Signed CLI evidence is
                still required.
              </p>
              <div className="votes">
                <a
                  className="primary"
                  target="_blank"
                  rel="noreferrer"
                  href={repoUrl + '/pull/' + pr.pull.number + '/files'}
                >
                  Review on GitHub <ExternalLink />
                </a>
                <button className="line" onClick={() => load(pr.pull.number)}>
                  <RefreshCw />
                  Refresh
                </button>
              </div>
              <h3>Required checks</h3>
              <p>{pr.requirements.join(' · ')}</p>
              <details>
                <summary>Changed paths ({pr.paths.length})</summary>
                {pr.paths.map((p, i) => (
                  <p key={i}>
                    <code>{p}</code>
                  </p>
                ))}
              </details>
            </section>
            <Risk
              report={pr.report}
              busy={busy}
              onGenerate={available ? (token) => load(pr.pull.number, token) : undefined}
            />
          </div>
          <Trace data={pr} />
        </>
      )}
    </div>
  );
}
