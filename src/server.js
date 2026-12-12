import { createServer } from 'node:http';
import { TransactionProcessor } from './processor.js';

const processor = new TransactionProcessor();
const server = createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  const send = (status, body) => { res.statusCode = status; res.end(JSON.stringify(body)); };
  try {
    if (req.method === 'GET' && req.url === '/health') return send(200, { status: 'UP' });
    if (req.method === 'GET' && req.url === '/report') return send(200, processor.report());
    if (req.method === 'POST' && req.url === '/transactions') {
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
    const match = req.url.match(/^\/transactions\/([^/]+)$/);
    if (req.method === 'GET' && match) {
      const result = processor.getStatus(decodeURIComponent(match[1]));
      return result ? send(200, result) : send(404, { error: 'Transaction request not found' });
    }
    return send(404, { error: 'Route not found' });
  } catch {
    return send(400, { error: 'Invalid JSON or request' });
  }
});
const port = Number(process.env.PORT ?? 8080);
server.listen(port, '127.0.0.1', () => console.log(`Transaction API listening at http://127.0.0.1:${port}`));
