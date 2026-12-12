import test from 'node:test';
import assert from 'node:assert/strict';
import { TransactionProcessor } from '../src/processor.js';

const txn = (overrides = {}) => ({ transactionId: 'T-1', requestId: 'R-1', accountId: 'A-1', transactionType: 'CREDIT', amount: 100, currency: 'USD', sequenceNumber: 1, ...overrides });

test('processes a valid credit exactly once', () => { const p = new TransactionProcessor(); assert.equal(p.submit(txn()).status, 'PROCESSED'); assert.equal(p.balances.get('A-1'), 100); assert.equal(p.ledger.size, 1); });
test('same request and same payload is duplicate', () => { const p = new TransactionProcessor(); p.submit(txn()); assert.equal(p.submit(txn()).status, 'DUPLICATE'); assert.equal(p.balances.get('A-1'), 100); });
test('same request id with changed payload is conflict and does not overwrite original', () => { const p = new TransactionProcessor(); p.submit(txn()); const r = p.submit(txn({ amount: 500 })); assert.equal(r.error, 'IDEMPOTENCY_CONFLICT'); assert.equal(p.getStatus('R-1').amount, 100); assert.equal(p.balances.get('A-1'), 100); });
test('same transaction with new request id and same payload is duplicate', () => { const p = new TransactionProcessor(); p.submit(txn()); assert.equal(p.submit(txn({ requestId: 'R-2' })).status, 'DUPLICATE'); });
test('same transaction id with changed payload is conflict', () => { const p = new TransactionProcessor(); p.submit(txn()); assert.equal(p.submit(txn({ requestId: 'R-2', amount: 999 })).error, 'IDEMPOTENCY_CONFLICT'); });
test('buffers sequence 2 until sequence 1 arrives', () => { const p = new TransactionProcessor(); p.submit(txn({ transactionId: 'T-2', requestId: 'R-2', sequenceNumber: 2, transactionType: 'DEBIT', amount: 40 })); assert.equal(p.balances.get('A-1'), undefined); p.submit(txn()); assert.equal(p.balances.get('A-1'), 60); assert.equal(p.ledger.size, 2); });
test('sequence conflict does not reserve rejected transaction or request ids', () => { const p = new TransactionProcessor(); p.submit(txn({ transactionId: 'T-2', requestId: 'R-2', sequenceNumber: 2 })); const rejected = p.submit(txn({ transactionId: 'T-3', requestId: 'R-3', sequenceNumber: 2 })); assert.equal(rejected.error, 'SEQUENCE_CONFLICT'); assert.equal(p.transactions.has('T-3'), false); assert.equal(p.requests.has('R-3'), false); });
test('rejects invalid amount without stopping later records', () => { const p = new TransactionProcessor(); assert.equal(p.submit(txn({ amount: -5 })).status, 'FAILED'); assert.equal(p.submit(txn()).status, 'PROCESSED'); });
test('retries transient failure and posts once', () => { const p = new TransactionProcessor({ failurePlan: { 'T-1': 1 } }); const r = p.submit(txn()); assert.equal(r.status, 'PROCESSED'); assert.equal(r.attempts, 2); assert.equal(p.ledger.size, 1); });
test('fails after retry limit', () => { const p = new TransactionProcessor({ maxRetries: 1, failurePlan: { 'T-1': 5 } }); const r = p.submit(txn()); assert.equal(r.error, 'RETRY_EXHAUSTED'); assert.equal(p.ledger.size, 0); });
test('prevents debit when funds are insufficient', () => { const p = new TransactionProcessor(); p.submit(txn()); const r = p.submit(txn({ transactionId: 'T-2', requestId: 'R-2', sequenceNumber: 2, transactionType: 'DEBIT', amount: 200 })); assert.equal(r.error, 'INSUFFICIENT_FUNDS'); assert.equal(p.balances.get('A-1'), 100); });
test('reports counts and balances', () => { const p = new TransactionProcessor(); p.submit(txn()); assert.equal(p.report().counts.PROCESSED, 1); assert.equal(p.report().balances['A-1'], 100); });
