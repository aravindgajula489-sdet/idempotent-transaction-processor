# Idempotent Background Transaction Processor

A Node.js implementation of an idempotent transaction-processing service. It demonstrates duplicate detection, request and transaction idempotency, per-account sequence ordering, bounded retries, an in-memory ledger, reporting, and a REST API.

## Requirements
- Node.js 20 or later (tested with Node.js 24)
- No third-party dependencies

## Run
```bash
npm test
npm start
npm run api
```

The API listens on `http://127.0.0.1:8080` by default. Set `PORT` to change the port.

## API
- `GET /health` — service health
- `POST /transactions` — submit a transaction; optional `Idempotency-Key` header overrides `requestId`
- `GET /transactions/{requestId}` — retrieve request status
- `GET /report` — counts, balances, pending sequences, and recent events

Example request:
```json
{
  "transactionId": "TXN-1001",
  "requestId": "REQ-1001",
  "accountId": "ACC-01",
  "transactionType": "CREDIT",
  "amount": 125.5,
  "currency": "USD",
  "sequenceNumber": 1
}
```

## Design notes
See [docs/DESIGN.md](docs/DESIGN.md). The service uses in-memory state for assessment simplicity; restarting the process clears data. It is a single-process demonstration, not a distributed exactly-once financial system.

## Test coverage
Unit tests cover idempotency, changed-payload conflicts, sequence buffering/conflicts, retries, insufficient funds, and reporting. API integration tests cover health, submit, lookup, duplicate-key conflict, report, not-found, and malformed JSON.
