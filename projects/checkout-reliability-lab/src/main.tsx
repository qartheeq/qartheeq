import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Event, Order, Scenario } from './engine.ts';
import './style.css';

type Product = { sku: string; amountCents: number };
type Telemetry = { orders: number; replays: number; failures: number; events: Event[] };
const money = (cents: number) => new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(cents / 100);
const scenarios: { value: Scenario; title: string; detail: string }[] = [
  { value: 'healthy', title: 'Healthy request', detail: 'A normal first-time order.' },
  { value: 'timeout-after-commit', title: 'Ambiguous timeout', detail: 'Order commits, but the client gets a 504.' },
  { value: 'unavailable-before-commit', title: 'Temporary outage', detail: 'The first request returns 503 before any order exists.' }
];

function App() {
  const [catalogue, setCatalogue] = useState<Product[]>([]);
  const [sku, setSku] = useState('mug');
  const [quantity, setQuantity] = useState(1);
  const [scenario, setScenario] = useState<Scenario>('timeout-after-commit');
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('Ready for simulation');
  const [order, setOrder] = useState<Order | null>(null);
  const [telemetry, setTelemetry] = useState<Telemetry>({ orders: 0, replays: 0, failures: 0, events: [] });
  const [attempted, setAttempted] = useState(false);
  const price = catalogue.find(p => p.sku === sku)?.amountCents ?? 0;
  const refresh = async () => {
    const res = await fetch('/api/telemetry');
    if (!res.ok) throw new Error('Telemetry unavailable');
    setTelemetry(await res.json());
  };
  useEffect(() => {
    fetch('/api/catalog').then(r => { if (!r.ok) throw new Error('Catalog unavailable'); return r.json(); })
      .then(setCatalogue).catch(() => setStatus('API unavailable. Start npm run api.'));
    refresh().catch(() => {});
  }, []);
  async function action(mode: 'submit' | 'lookup') {
    setBusy(true); setAttempted(true);
    try {
      const res = await fetch(mode === 'submit' ? '/api/checkout' : '/api/checkout/' + key, mode === 'submit' ? {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': key },
        body: JSON.stringify({ input: { sku, quantity }, scenario })
      } : undefined);
      const data = await res.json();
      setOrder(data.order ?? null);
      setStatus(res.status + ' · ' + (data.replayed ? 'Existing order replayed safely' : data.order ? 'Order confirmed' : data.error ?? 'Unknown response'));
    } catch {
      setStatus('Transport error · keep the same key and check status or retry.');
    } finally {
      try { await refresh(); } catch { /* preserve the main request outcome */ }
      setBusy(false);
    }
  }
  function reset() {
    setKey(crypto.randomUUID()); setAttempted(false); setOrder(null); setStatus('Ready for simulation');
  }
  return <main>
    <header><div className="eyebrow">SYSTEMS LAB / 01</div><h1>Checkout reliability</h1><p className="intro">A controlled experiment in retries, ambiguous failures and idempotency. All orders are simulated.</p></header>
    <section className="metrics" aria-label="System metrics">
      {[['COMMITTED ORDERS', telemetry.orders], ['SAFE REPLAYS', telemetry.replays], ['INJECTED FAILURES', telemetry.failures]].map(([label, value]) => <article key={label}><div>{label}</div><strong>{value}</strong></article>)}
    </section>
    <div className="layout">
      <section className="panel">
        <h2>Configure request</h2>
        <div className="fields"><label>Product<select value={sku} disabled={busy || attempted} onChange={e => setSku(e.target.value)}>{catalogue.map(p => <option key={p.sku} value={p.sku}>{p.sku} — {money(p.amountCents)}</option>)}</select></label>
        <label>Quantity<input type="number" min="1" max="10" value={quantity} disabled={busy || attempted} onChange={e => setQuantity(Number(e.target.value))}/></label></div>
        <fieldset><legend>Inject a failure</legend>{scenarios.map(s => <label className="scenario" key={s.value}><input type="radio" name="scenario" checked={scenario === s.value} disabled={busy || attempted} onChange={() => setScenario(s.value)}/><span><strong>{s.title}</strong><small>{s.detail}</small></span></label>)}</fieldset>
        <div className="summary"><span>Order total</span><strong>{money(price * quantity)}</strong></div>
        <div className="key"><span>Idempotency key</span><code>{key}</code></div>
        <div className="actions"><button disabled={busy || !catalogue.length || quantity < 1 || quantity > 10 || !Number.isInteger(quantity)} onClick={() => action('submit')}>{busy ? 'Working…' : attempted ? 'Retry same request' : 'Submit order'}</button><button className="secondary" disabled={busy || !attempted} onClick={() => action('lookup')}>Check status</button><button className="quiet" disabled={busy} onClick={reset}>New attempt</button></div>
        <div className="result" role="status" aria-live="polite"><strong>{status}</strong>{order && <div><code>{order.id}</code><p>{order.quantity} × {order.sku} · {money(order.amountCents)}</p></div>}</div>
      </section>
      <section className="panel trace"><h2>Event trace</h2><p>Latest events across the local process. The same key must not create a second order.</p>
        {telemetry.events.length ? <ol>{telemetry.events.map(e => <li key={e.id}><div><span className={'pill ' + e.outcome}>{e.outcome}</span><time dateTime={e.at}>{new Date(e.at).toLocaleTimeString()}</time></div><code>{e.key}</code></li>)}</ol> : <div className="empty">No requests recorded. Choose a scenario to begin.</div>}
      </section>
    </div>
    <footer>Local prototype · In-memory data resets when the API restarts · No real payments</footer>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
