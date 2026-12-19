import { sample } from './sample.ts';
import { useState } from 'react';
import { FileText, X } from 'lucide-react';
import { parseAudit, type EventRow } from '../src/center/audit.ts';

export function GatewayTrace() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [error, setError] = useState(false);
  const [demo, setDemo] = useState(false);
  async function load(file: File) {
    setError(false);
    setDemo(false);
    setEvents([]);
    try {
      if (file.size > 65536) throw Error();
      setEvents(parseAudit(await file.text()));
    } catch {
      setError(true);
    }
  }
  return (
    <section className="card audit">
      <div className="cardTitle">
        <h2>
          <FileText />
          Agent Tool Gateway
        </h2>
        {events.length > 0 && (
          <button className="line" onClick={() => setEvents([])}>
            <X />
            Clear trace
          </button>
        )}
      </div>
      <p>Inspect an audit file locally. Imported events cannot change a release decision.</p>
      {!events.length ? (
        <>
          <button
            className="line"
            onClick={() => {
              setError(false);
              setDemo(true);
              setEvents(sample);
            }}
          >
            Load example trace
          </button>
          <p>
            Run <code>npm run trace:gateway</code> from the ProofGate project, then open{' '}
            <code>dist/gateway-audit.json</code>.
          </p>
          <label>
            Gateway audit JSON
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void load(file);
                e.target.value = '';
              }}
            />
          </label>
        </>
      ) : (
        <>
          <p role="status">
            {events.length} events · {events.filter((e) => e.decision === 'denied').length} denied ·{' '}
            {demo ? 'Gateway demo' : 'Local file'}
          </p>
          <div className="tableWrap">
            <table>
              <caption className="sr">Tool execution history</caption>
              <thead>
                <tr>
                  {['Elapsed', 'Actor', 'Tool', 'Operation', 'Decision'].map((h) => (
                    <th scope="col" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {events.map((e, i) => (
                  <tr key={i}>
                    <td>+{e.offset} ms</td>
                    <td>{e.actor}</td>
                    <td>
                      <code>{e.tool}</code>
                    </td>
                    <td>{e.operation ? '#' + e.operation : '—'}</td>
                    <td className={e.decision === 'denied' ? 'stopText' : ''}>
                      {e.decision.replaceAll('_', ' ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {error && (
        <p role="alert">
          Choose a gateway audit with up to 200 ordered events and a maximum size of 64 KiB.
        </p>
      )}
    </section>
  );
}
