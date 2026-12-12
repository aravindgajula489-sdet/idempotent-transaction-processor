import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';

let server; let base;
test('REST API integration', async (t) => {
  server = createApp();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve())));

  let response = await fetch(`${base}/health`);
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), { status: 'UP' });

  const payload = { transactionId: 'API-T1', requestId: 'API-R1', accountId: 'API-A1', transactionType: 'CREDIT', amount: 75, currency: 'USD', sequenceNumber: 1 };
  response = await fetch(`${base}/transactions`, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': 'API-R1' }, body: JSON.stringify(payload) });
  assert.equal(response.status, 202); assert.equal((await response.json()).status, 'PROCESSED');

  response = await fetch(`${base}/transactions/API-R1`);
  assert.equal(response.status, 200); assert.equal((await response.json()).transactionId, 'API-T1');

  response = await fetch(`${base}/transactions`, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': 'API-R1' }, body: JSON.stringify({ ...payload, amount: 90 }) });
  assert.equal(response.status, 422); assert.equal((await response.json()).error, 'IDEMPOTENCY_CONFLICT');

  response = await fetch(`${base}/report`);
  assert.equal(response.status, 200); assert.equal((await response.json()).ledgerEntries, 1);

  response = await fetch(`${base}/transactions/unknown`);
  assert.equal(response.status, 404);

  response = await fetch(`${base}/transactions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad json' });
  assert.equal(response.status, 400);
});
