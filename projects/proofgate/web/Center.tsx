import { GatewayTrace } from './GatewayTrace.tsx';
import { useState } from 'react';
import {
  ShieldCheck,
  GitPullRequest,
  History as HistoryIcon,
  Activity,
  Play,
  GitBranch,
  ChevronRight,
  Github,
  BookOpen,
  ArrowUpRight,
  RefreshCw,
  CheckCircle2,
  FileText,
  ShieldAlert,
  KeyRound,
  FlaskConical,
  ScrollText,
  ChevronDown,
} from 'lucide-react';
import {
  cases,
  repoUrl,
  type Choice,
  type Scenario,
  type Result,
  type Recording,
} from '../src/center/types.ts';
import { Demo, Trace, History, scenarios, shorten } from './components.tsx';
import { GitHub, send } from './github.tsx';

const nav = [
  ['Change review', GitPullRequest],
  ['Agent trace', Activity],
  ['Run history', HistoryIcon],
] as const;
const icons = { unsafe: ShieldAlert, fixed: CheckCircle2, tampered: KeyRound, docs: FileText };
export function Center({
  initial,
  recording,
  azure = false,
}: {
  initial: Result;
  recording?: Recording;
  azure?: boolean;
}) {
  const [result, setResult] = useState(initial);
  const [tab, setTab] = useState('Change review');
  const [runs, setRuns] = useState([initial]);
  const [trace, setTrace] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [ai, setAi] = useState(azure);
  const [menu, setMenu] = useState(false);
  const live = tab === 'GitHub';
  const review = tab === 'Change review';
  const current = tab === 'Agent trace' ? trace : result;
  function go(name: string) {
    setMenu(false);
    setMessage('');
    setTab(name);
    if (name === 'Agent trace') setTrace(result);
  }
  async function execute(scenario: Scenario, choice: Choice, token?: string) {
    if (busy) return;

    setBusy(true);
    setMessage('');
    setMenu(false);
    try {
      const { result: next, aiAvailable } = recording
        ? { result: recording[scenario][choice], aiAvailable: false }
        : await send({ mode: 'demo', scenario, choice }, token);

      setResult(next);
      setAi(aiAvailable);
      setTrace(next);
      setRuns((prev) => [next, ...prev].slice(0, 20));
      setTab('Change review');
      setMessage(
        (recording ? 'Replay' : 'Run') +
          ' complete. ' +
          next.outcome +
          '. ' +
          next.checks.map((c: { label: string; status: string }) => c.label + ' ' + c.status).join('. '),
      );
    } catch (e) {
      setMessage('Error: ' + (e instanceof Error ? e.message : 'Please try again.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="shell">
      <aside>
        <div className="brand">
          <span>
            <ShieldCheck />
          </span>
          ProofGate
          <button
            className="menu"
            aria-expanded={menu}
            aria-controls="sections"
            onClick={() => setMenu(!menu)}
          >
            Menu <ChevronDown />
          </button>
        </div>
        <div id="sections" className={menu ? 'expanded' : ''}>
          <nav aria-label="Workspace">
            <h3>Workspace</h3>
            {nav.map(([name, Icon]) => (
              <button
                key={name}
                disabled={busy}
                aria-current={tab === name ? 'page' : undefined}
                onClick={() => go(name)}
              >
                <Icon />
                {name}
              </button>
            ))}
            <button
              disabled={busy}
              aria-current={live ? 'page' : undefined}
              onClick={() => go('GitHub')}
            >
              <Github />
              Pull requests
            </button>
          </nav>
          <nav aria-label="Demo scenarios">
            <h3>Demo scenarios</h3>
            {cases.map((key) => {
              const Icon = icons[key];
              return (
                <button
                  key={key}
                  disabled={busy}
                  aria-pressed={!live && result.scenario === key}
                  onClick={() => execute(key, 'pending')}
                >
                  <Icon />
                  {scenarios[key]}
                  <span />
                </button>
              );
            })}
          </nav>
          <div className="sidebarFoot">
            <a href={repoUrl + '/tree/master/projects/proofgate'} target="_blank" rel="noreferrer">
              <BookOpen />
              Documentation
              <ArrowUpRight />
            </a>
            <a
              href={repoUrl + '/blob/master/projects/proofgate/THREAT_MODEL.md'}
              target="_blank"
              rel="noreferrer"
            >
              <ScrollText />
              Threat model
              <ArrowUpRight />
            </a>
          </div>
        </div>
      </aside>
      <main>
        <header>
          <div>
            Control center <ChevronRight />
            <strong>{tab}</strong>
          </div>
          <div className="toggle" aria-label="Data source">
            <button disabled={busy} aria-pressed={!live} onClick={() => go('Change review')}>
              <FlaskConical />
              {recording ? 'Offline demo' : 'Demo'}
            </button>
            <button disabled={busy} aria-pressed={live} onClick={() => go('GitHub')}>
              <Github />
              GitHub
            </button>
          </div>
        </header>
        <div className="content">
          <div className="title">
            <div>
              <h1>{review ? result.title : live ? 'Pull requests' : tab}</h1>
              {!live && tab !== 'Run history' && (
                <div className="meta">
                  <span>
                    <GitBranch />
                    access-service
                  </span>
                  <span>{scenarios[current.scenario]}</span>
                  <code title={current.revision.head}>{shorten(current.revision.head)}</code>
                </div>
              )}
            </div>
            {review && (
              <button
                className="primary"
                disabled={busy}
                onClick={() => execute(result.scenario, result.choice)}
              >
                {busy ? <RefreshCw className="spin" /> : <Play />}
                {busy ? 'Checking…' : recording ? 'Replay checks' : 'Run checks'}
              </button>
            )}
          </div>
          <div aria-live="polite" className={message.startsWith('Error:') ? 'error' : 'sr'}>
            {message}
          </div>
          {live ? (
            <GitHub allowed={!recording} />
          ) : (
            <>
              {review ? (
                <Demo
                  result={result}
                  busy={busy}
                  run={execute}
                  generate={ai ? (token) => execute(result.scenario, result.choice, token) : undefined}
                  seeTrace={() => go('Agent trace')}
                />
              ) : tab === 'Agent trace' ? (
                <div className="stack">
                  <Trace data={trace} />
                  <GatewayTrace />
                </div>
              ) : (
                <History
                  runs={runs}
                  open={(r) => {
                    setTab('Agent trace');
                    setTrace(r);
                  }}
                />
              )}
              <footer>
                <FlaskConical />{' '}
                {recording
                  ? 'Offline replay of recorded evaluations.'
                  : 'Synthetic Git changes and simulated reviews.'}{' '}
                No repository is modified.
              </footer>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
