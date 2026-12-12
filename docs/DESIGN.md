# Design Notes

## Components
- `src/processor.js`: validation, idempotency, per-account sequencing, retry simulation, ledger updates, and reporting.
- `src/server.js`: dependency-free HTTP API and an exported `createApp()` factory for integration testing.
- `src/cli.js`: batch-file execution entry point (retained from the original project).
- `test/`: Node's built-in test runner unit and API integration tests.

## Idempotency
A SHA-256 fingerprint is calculated from the business payload (account, type, amount, currency, sequence). Repeating the same request ID with the same payload returns `DUPLICATE`. Reusing a request ID with a different payload returns `IDEMPOTENCY_CONFLICT` and does not overwrite the original request. Reusing a transaction ID with an identical business payload is also a duplicate; a changed payload is a conflict. The ledger provides a final transaction-ID guard against posting twice.

## Ordering and retries
Transactions are queued per account and drained only when the next expected sequence is present. Later sequence numbers remain pending. A sequence collision is rejected before request/transaction identifiers are reserved. Transient failures are simulated using `failurePlan` and retried up to the configured retry limit.

## Persistence and production hardening
This implementation is intentionally in-memory and single-process. A production implementation should use durable storage and a transactional outbox or durable queue, unique database constraints for idempotency keys, atomic balance/ledger updates, concurrency control or partitioned account processing, bounded exponential backoff with jitter, dead-letter handling, authentication/authorization, request limits, structured logs, metrics, tracing, alerting, backups, and reconciliation.

## Assumptions and limitations
- Sequence numbering starts at 1 independently for each account.
- A terminal processing result releases its sequence slot so later records can proceed.
- `REVERSAL` currently behaves as a debit; a real system should link a reversal to an original transaction and validate that it has not already been reversed.
- Amounts use JavaScript `Number` for assessment simplicity. Production money values should use integer minor units or a decimal library.
- The in-memory state is lost on restart and does not coordinate across multiple service instances.

## AI assistance disclosure
Document the actual AI tools, prompts, suggestions accepted/rejected, and the candidate's own review and testing. Do not claim tools or work that were not used.
