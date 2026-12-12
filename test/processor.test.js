import test from 'node:test';
import assert from 'node:assert/strict';
import { TransactionProcessor } from '../src/processor.js';

const txn = (overrides = {}) => ({ transactionId: 'T-1', requestId: 'R-1', accountId: 'A-1',
  transactionType: 'CREDIT', amount: 100, currency: 'USD', sequenceNumber: 1, ...overrides });

test('processes a valid credit exactly once', () => {
  const p = new TransactionProcessor();
  assert.equal(p.submit(txn()).status, 'PROCESSED');
  assert.equal(p.balances.get('A-1'), 100);
  assert.equal(p.ledger.size, 1);
});

test('same request replay is marked duplicate and does not change balance', () => {
  const p = new TransactionProcessor();
  p.submit(txn());
  assert.equal(p.submit(txn()).status, 'DUPLICATE');
  assert.equal(p.balances.get('A-1'), 100);
  assert.equal(p.ledger.size, 1);
});

test('same transaction with a new request id is duplicate', () => {
  const p = new TransactionProcessor();
  p.submit(txn());
  assert.equal(p.submit(txn({ requestId: 'R-2' })).status, 'DUPLICATE');
  assert.equal(p.balances.get('A-1'), 100);
});

test('same transaction id with changed payload is rejected as conflict', () => {
  const p = new TransactionProcessor();
  p.submit(txn());
  const result = p.submit(txn({ requestId: 'R-2', amount: 999 }));
  assert.equal(result.status, 'FAILED');
  assert.equal(result.error, 'IDEMPOTENCY_CONFLICT');
  assert.equal(p.balances.get('A-1'), 100);
});

test('buffers sequence 2 until sequence 1 arrives, then processes in order', () => {
  const p = new TransactionProcessor();
  const second = txn({ transactionId: 'T-2', requestId: 'R-2', sequenceNumber: 2, transactionType: 'DEBIT', amount: 40 });
  p.submit(second);
  assert.equal(p.balances.get('A-1'), undefined);
  p.submit(txn());
  assert.equal(p.balances.get('A-1'), 60);
  assert.equal(p.ledger.size, 2);
});

test('rejects invalid amount without stopping later records', () => {
  const p = new TransactionProcessor();
  assert.equal(p.submit(txn({ amount: -5 })).status, 'FAILED');
  assert.equal(p.submit(txn()).status, 'PROCESSED');
});

test('retries a transient failure and posts only one ledger entry', () => {
  const p = new TransactionProcessor({ failurePlan: { 'T-1': 1 } });
  const result = p.submit(txn());
  assert.equal(result.status, 'PROCESSED');
  assert.equal(result.attempts, 2);
  assert.equal(p.ledger.size, 1);
  assert.equal(p.balances.get('A-1'), 100);
});

test('marks record failed after retry limit', () => {
  const p = new TransactionProcessor({ maxRetries: 1, failurePlan: { 'T-1': 5 } });
  const result = p.submit(txn());
  assert.equal(result.status, 'FAILED');
  assert.equal(result.error, 'RETRY_EXHAUSTED');
  assert.equal(p.ledger.size, 0);
});

test('prevents debit when funds are insufficient', () => {
  const p = new TransactionProcessor();
  p.submit(txn());
  const result = p.submit(txn({ transactionId: 'T-2', requestId: 'R-2', sequenceNumber: 2, transactionType: 'DEBIT', amount: 200 }));
  assert.equal(result.status, 'FAILED');
  assert.equal(result.error, 'INSUFFICIENT_FUNDS');
  assert.equal(p.balances.get('A-1'), 100);
});

test('reports counts and account balances', () => {
  const p = new TransactionProcessor();
  p.submit(txn());
  const report = p.report();
  assert.equal(report.counts.PROCESSED, 1);
  assert.equal(report.balances['A-1'], 100);
});
