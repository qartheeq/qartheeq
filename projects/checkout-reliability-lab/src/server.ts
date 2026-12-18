import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { createRouter } from './routes.ts';

export function makeServer() {
  const route = createRouter();
  return createServer(async (req, res) => {
    try {
      const chunks: Buffer[] = [];
      let length = 0;
      for await (const chunk of req) {
        const data = Buffer.from(chunk);
        length += data.length;
        if (length > 8192) {
          res.writeHead(413, { 'content-type': 'application/json' });
          return res.end(JSON.stringify({ error: 'Request too large' }));
        }
        chunks.push(data);
      }
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
      }
      const method = req.method ?? 'GET';
      const response = await route(new Request('http://localhost' + (req.url ?? '/'), {
        method, headers, ...(method === 'GET' || method === 'HEAD' ? {} : { body: Buffer.concat(chunks).toString('utf8') })
      }));
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
    } catch {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid request' }));
    }
  });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  makeServer().listen(4301, '127.0.0.1', () => console.log('Checkout API: http://127.0.0.1:4301'));
}
