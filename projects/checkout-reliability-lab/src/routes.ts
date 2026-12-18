import { CheckoutEngine, catalog, type CheckoutInput, type Scenario } from './engine.ts';
import { isStorageBusy } from './store.ts';
function json(status: number, body: unknown) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}
export function createRouter(engine = new CheckoutEngine()) {
  return async (request: Request): Promise<Response> => {
    const path = new URL(request.url).pathname;
    try {
      if (request.method === 'GET' && path === '/api/catalog') return json(200, catalog);
      if (request.method === 'GET' && path === '/api/telemetry') return json(200, engine.snapshot());
      const match = path.match(/^\/api\/checkout\/([a-zA-Z0-9_-]{8,80})$/);
      if (request.method === 'GET' && match) {
        const order = engine.lookup(match[1]);
        return json(order ? 200 : 404, order ? { order } : { error: 'No committed order for this key' });
      }
      if (request.method === 'POST' && path === '/api/checkout') {
        const key = request.headers.get('idempotency-key');
        if (!key) return json(400, { error: 'Idempotency-Key header required' });
        let raw: string;
        let body: { input: CheckoutInput; scenario: Scenario };
        try {
          raw = await request.text();
          if (Buffer.byteLength(raw) > 8192) return json(413, { error: 'Request too large' });
          body = JSON.parse(raw);
          if (!body || typeof body !== 'object' || Array.isArray(body)) return json(400, { error: 'Malformed request' });
        } catch {
          return json(400, { error: 'Malformed request' });
        }
        const result = engine.checkout(key, body.input, body.scenario);
        return json(result.status, result.body);
      }
      return json(404, { error: 'Unknown route' });
    } catch (error) {
      if (isStorageBusy(error)) return json(503, { error: 'Storage busy; retry with the same key' });
      // Do not report a storage failure as a bad client payload or leak SQL details.
      return json(500, { error: 'Unexpected storage failure; check status before retrying' });
    }
  };
}
