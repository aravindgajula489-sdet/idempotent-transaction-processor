import { createHash } from 'node:crypto';

const TERMINAL = new Set(['PROCESSED', 'FAILED', 'DUPLICATE']);

export class TransactionProcessor {
  constructor({ maxRetries = 2, failurePlan = {} } = {}) {
    this.maxRetries = maxRetries;
    this.failurePlan = new Map(Object.entries(failurePlan));
    this.requests = new Map();       // requestId -> stored request/result
    this.transactions = new Map();   // transactionId -> fingerprint
    this.ledger = new Map();         // transactionId -> ledger entry
    this.balances = new Map();
    this.nextSequence = new Map();   // accountId -> next expected sequence
    this.pending = new Map();        // accountId -> Map(sequenceNumber, record)
    this.events = [];
  }

  fingerprint(txn) {
    return createHash('sha256').update(JSON.stringify({
      accountId: txn.accountId,
      transactionType: txn.transactionType,
      amount: txn.amount,
      currency: txn.currency,
      sequenceNumber: txn.sequenceNumber
    })).digest('hex');
  }

  validate(txn) {
    const errors = [];
    for (const field of ['transactionId', 'requestId', 'accountId', 'transactionType', 'currency']) {
      if (typeof txn[field] !== 'string' || !txn[field].trim()) errors.push(`${field} is required`);
    }
    if (!['CREDIT', 'DEBIT', 'REVERSAL'].includes(txn.transactionType)) errors.push('transactionType must be CREDIT, DEBIT, or REVERSAL');
    if (!Number.isFinite(txn.amount) || txn.amount <= 0) errors.push('amount must be greater than zero');
    if (!Number.isInteger(txn.sequenceNumber) || txn.sequenceNumber < 1) errors.push('sequenceNumber must be a positive integer');
    return errors;
  }

  log(type, record, details = {}) {
    this.events.push({ time: new Date().toISOString(), type, transactionId: record?.transactionId ?? null, ...details });
  }

  submit(txn) {
    const errors = this.validate(txn);
    if (errors.length) {
      const rejected = { ...txn, status: 'FAILED', attempts: 0, errors };
      this.log('VALIDATION_FAILED', rejected, { errors });
      return rejected;
    }

    const fingerprint = this.fingerprint(txn);
    const priorRequest = this.requests.get(txn.requestId);
    if (priorRequest) {
      this.log('DUPLICATE_REQUEST', priorRequest);
      return { ...priorRequest, status: 'DUPLICATE', duplicateOf: txn.requestId };
    }

    const priorTransaction = this.transactions.get(txn.transactionId);
    if (priorTransaction) {
      const duplicate = { ...txn, status: priorTransaction === fingerprint ? 'DUPLICATE' : 'FAILED', attempts: 0,
        ...(priorTransaction === fingerprint ? { duplicateOf: txn.transactionId } : { error: 'IDEMPOTENCY_CONFLICT' }) };
      this.requests.set(txn.requestId, duplicate);
      this.log(priorTransaction === fingerprint ? 'DUPLICATE_TRANSACTION' : 'IDEMPOTENCY_CONFLICT', duplicate);
      return duplicate;
    }

    const record = { ...txn, status: 'RECEIVED', attempts: 0, fingerprint };
    this.requests.set(txn.requestId, record);
    this.transactions.set(txn.transactionId, fingerprint);
    const accountPending = this.pending.get(txn.accountId) ?? new Map();
    if (accountPending.has(txn.sequenceNumber)) {
      record.status = 'FAILED';
      record.error = 'SEQUENCE_CONFLICT';
      this.log('SEQUENCE_CONFLICT', record);
      return { ...record };
    }
    accountPending.set(txn.sequenceNumber, record);
    this.pending.set(txn.accountId, accountPending);
    if (!this.nextSequence.has(txn.accountId)) this.nextSequence.set(txn.accountId, 1);
    this.log('RECEIVED', record);
    this.drain(txn.accountId);
    return { ...record };
  }

  drain(accountId) {
    const queue = this.pending.get(accountId);
    if (!queue) return;
    while (queue.has(this.nextSequence.get(accountId))) {
      const sequence = this.nextSequence.get(accountId);
      const record = queue.get(sequence);
      queue.delete(sequence);
      this.process(record);
      // A terminal result releases this sequence slot, including validation/business failures.
      this.nextSequence.set(accountId, sequence + 1);
    }
  }

  process(record) {
    record.status = 'PROCESSING';
    this.log('PROCESSING', record);
    const plannedFailures = Number(this.failurePlan.get(record.transactionId) ?? 0);
    let transientFailures = 0;
    while (true) {
      record.attempts += 1;
      if (transientFailures < plannedFailures) {
        transientFailures += 1;
        record.status = 'RETRY_PENDING';
        this.log('RETRY_PENDING', record, { attempt: record.attempts });
        if (record.attempts > this.maxRetries) {
          record.status = 'FAILED';
          record.error = 'RETRY_EXHAUSTED';
          this.log('FAILED', record, { reason: record.error });
          break;
        }
        continue;
      }
      try {
        this.applyLedger(record);
        record.status = 'PROCESSED';
        this.log('PROCESSED', record);
      } catch (error) {
        record.status = 'FAILED';
        record.error = error.message;
        this.log('FAILED', record, { reason: record.error });
      }
      break;
    }
  }

  applyLedger(record) {
    // The ledger is the final idempotency guard: a repeated transaction cannot post twice.
    if (this.ledger.has(record.transactionId)) return;
    const current = this.balances.get(record.accountId) ?? 0;
    let next = current;
    if (record.transactionType === 'CREDIT') next += record.amount;
    if (record.transactionType === 'DEBIT' || record.transactionType === 'REVERSAL') {
      if (current < record.amount) throw new Error('INSUFFICIENT_FUNDS');
      next -= record.amount;
    }
    // Commit ledger entry and balance together after all business checks pass.
    this.ledger.set(record.transactionId, { transactionId: record.transactionId, accountId: record.accountId,
      type: record.transactionType, amount: record.amount, currency: record.currency });
    this.balances.set(record.accountId, next);
  }

  report() {
    const counts = {};
    for (const record of this.requests.values()) counts[record.status] = (counts[record.status] ?? 0) + 1;
    return {
      counts,
      totalRequests: this.requests.size,
      ledgerEntries: this.ledger.size,
      balances: Object.fromEntries(this.balances),
      pendingSequences: Object.fromEntries([...this.pending].map(([account, items]) => [account, [...items.keys()].sort((a,b) => a-b)])),
      recentEvents: this.events.slice(-50)
    };
  }

  getStatus(requestId) {
    const record = this.requests.get(requestId);
    return record ? { ...record } : null;
  }
}
