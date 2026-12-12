# Idempotent Background Transaction Processing Service

A small Node.js implementation of the Mphasis practical assessment theme. It demonstrates safe transaction processing when requests are duplicated, arrive out of sequence, or encounter simulated transient failures.

## Requirements
- Node.js 20 or later
- No third-party packages or database required

## Run the tests
```bash
npm test
```

## Run the sample batch
```bash
npm start
```

Use a different input file or write a JSON report:
```bash
node src/cli.js --input samples/transactions.json --report report.json
```

## Run the HTTP API
```bash
npm run api
```

The API listens on `http://127.0.0.1:8080`.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Health check |
| POST | `/transactions` | Submit a transaction; optional `Idempotency-Key` header overrides `requestId` |
| GET | `/transactions/{requestId}` | Read request status |
| GET | `/report` | Processing counts, balances, pending sequences and recent events |

Example request:
```bash
curl -X POST http://127.0.0.1:8080/transactions \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: REQ-101' \
  -d '{"transactionId":"TXN-101","accountId":"ACC-1","transactionType":"CREDIT","amount":100,"currency":"USD","sequenceNumber":1}'
```

## Design summary
- **Idempotency:** request IDs are remembered; transaction IDs are also checked against a payload fingerprint. The ledger is a final duplicate-effect guard.
- **Ordering:** requests are buffered by account and sequence number. A later sequence waits until the next expected sequence arrives.
- **Retry:** a configurable in-memory failure plan simulates transient errors. The retry limit is bounded; retry does not create a second ledger entry.
- **Consistency:** business checks run before the balance and ledger are committed.
- **Validation:** malformed fields and unsupported transaction types are rejected.
- **Observability:** the report includes status counts, balances, pending sequence numbers and recent processing events.
- **Persistence limitation:** state is in memory and is lost when the process stops. A production implementation should use a transactional database with unique constraints and durable queue/outbox patterns.

See [`docs/DESIGN.md`](docs/DESIGN.md) for assumptions, trade-offs, production considerations and AI-use notes.
