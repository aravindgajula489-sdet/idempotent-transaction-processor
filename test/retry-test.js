
import test from 'node:test';
import assert from 'node:assert/strict';
import { TransactionProcessor } from '../src/processor.js';

test('retries twice and then processes successfully', () => {
  const processor = new TransactionProcessor({
    maxRetries: 2,
    failurePlan: { 'TXN-2001': 2 }
  });

  const result = processor.submit({
    transactionId: 'TXN-2001',
    requestId: 'REQ-2001',
    accountId: 'ACC-2001',
    transactionType: 'CREDIT',
    amount: 500,
    currency: 'INR',
    sequenceNumber: 1
  });

  assert.equal(result.status, 'PROCESSED');
  assert.equal(result.attempts, 3);
  assert.equal(processor.report().balances['ACC-2001'], 500);
});


test('fails after exhausting maximum retries', () => {
  const processor = new TransactionProcessor({
    maxRetries: 2,
    failurePlan: { 'TXN-2002': 3 }
  });

  const result = processor.submit({
    transactionId: 'TXN-2002',
    requestId: 'REQ-2002',
    accountId: 'ACC-2002',
    transactionType: 'CREDIT',
    amount: 500,
    currency: 'INR',
    sequenceNumber: 1
  });

  assert.equal(result.status, 'FAILED');
  assert.equal(result.attempts, 3);
  assert.equal(result.error, 'RETRY_EXHAUSTED');
  assert.equal(processor.report().ledgerEntries, 0);
});
