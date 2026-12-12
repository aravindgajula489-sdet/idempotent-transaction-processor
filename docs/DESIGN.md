# Design Notes

## Architecture
The solution is separated into a transaction-processing domain (`src/processor.js`), a batch runner (`src/cli.js`) and a small HTTP adapter (`src/server.js`). The adapter accepts input; the processor owns validation, idempotency, ordering, retry and ledger rules.

## Idempotency and duplicate detection
Two identifiers are used. `requestId` identifies a delivery/retry, while `transactionId` identifies the business operation. A SHA-256 fingerprint detects reuse of a transaction ID with a changed payload. The in-memory ledger also refuses to apply an already-posted transaction ID. Replaying a request therefore cannot increase the balance twice.

## Out-of-order strategy
Sequence numbers are scoped to an account. The processor starts with expected sequence 1 and buffers later sequence numbers. When the missing sequence arrives, it drains consecutive records in order. This simple approach is deterministic, but a missing sequence can hold later work; a production system needs gap timeout, alerting and operator resolution.

## Retry and failure handling
A configurable failure plan simulates transient failures. Each record has a bounded attempt count. Once the limit is exceeded, it becomes `FAILED`; otherwise it is processed on a later attempt. The ledger's unique transaction identity protects against duplicate effects.

## Observability
The processor records timestamped lifecycle events and exposes a report with counts, balances, pending sequence gaps and recent events. A production system should use structured logs, metrics, tracing and alert thresholds while masking customer data.

## Assumptions and trade-offs
- The assessment permits lightweight/in-memory persistence; this implementation uses memory only.
- Sequence numbers start at 1 per account. If the business uses a different starting point, the expected-sequence policy must be configurable.
- Amounts are represented as JavaScript numbers for assessment simplicity. Production financial systems should use integer minor units or a decimal library to avoid floating-point precision issues.
- The example is single-process and does not claim distributed exactly-once delivery. It demonstrates exactly-once effect within this process.

## Production hardening
Use a durable database transaction for the idempotency record, ledger entry and balance update; enforce unique constraints on request and transaction IDs; use a durable queue; coordinate concurrent workers with locking/optimistic concurrency; persist retry attempts and dead-letter records; secure administrative endpoints; and add metrics, tracing, monitoring, backups and reconciliation.

## AI-assisted development
AI assistance can accelerate scaffolding, test-case brainstorming and documentation. The candidate should review generated code, run the test suite, inspect edge cases and be prepared to explain every design decision. Record the actual tools and prompts used during your own work before submission; do not claim tools you did not use.
