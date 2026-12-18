import { CheckoutEngine, catalog, type CheckoutInput, type Scenario } from './engine.ts';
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
        const raw = await request.text();
        if (Buffer.byteLength(raw) > 8192) return json(413, { error: 'Request too large' });
        const body = JSON.parse(raw) as { input: CheckoutInput; scenario: Scenario };
        const result = engine.checkout(key, body.input, body.scenario);
        return json(result.status, result.body);
      }
      return json(404, { error: 'Unknown route' });
    } catch {
      return json(400, { error: 'Malformed request' });
    }
  };
}
