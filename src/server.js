import { createServer } from 'node:http';
import { TransactionProcessor } from './processor.js';

export function createApp({ processor = new TransactionProcessor() } = {}) {
  return createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const send = (status, body) => { res.statusCode = status; res.end(JSON.stringify(body)); };
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && url.pathname === '/health') return send(200, { status: 'UP' });
      if (req.method === 'GET' && url.pathname === '/report') return send(200, processor.report());
      if (req.method === 'POST' && url.pathname === '/transactions') {
        let raw = '';
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 65536) return send(413, { error: 'Request body too large' });
        }
        const txn = JSON.parse(raw);
        const requestId = req.headers['idempotency-key'];
        if (requestId) txn.requestId = requestId;
        const result = processor.submit(txn);
        const status = result.status === 'FAILED' ? 422 : result.status === 'DUPLICATE' ? 200 : 202;
        return send(status, result);
      }
      const match = url.pathname.match(/^\/transactions\/([^/]+)$/);
      if (req.method === 'GET' && match) {
        const result = processor.getStatus(decodeURIComponent(match[1]));
        return result ? send(200, result) : send(404, { error: 'Transaction request not found' });
      }
      return send(404, { error: 'Route not found' });
    } catch (error) {
      return send(400, { error: error instanceof SyntaxError ? 'Invalid JSON' : 'Invalid request' });
    }
  });
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const port = Number(process.env.PORT ?? 8080);
  createApp().listen(port, '127.0.0.1', () => console.log(`Transaction API listening at http://127.0.0.1:${port}`));
}
