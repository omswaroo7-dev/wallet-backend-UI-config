# WALLET Core Backend (Module 1)

Authoritative payment engine, double-entry ledger, Fastify HTTP API, and developer platform for WALLET.

## Architecture & Features

- **Database Datastore**: PostgreSQL with integer minor units for financial amounts.
- **Double-Entry Ledger**: Every transaction requires balanced ledger entries (`SUM(amount_minor) == 0`). DB triggers (`trg_prevent_ledger_update_delete`) enforce immutability of posted entries.
- **Payment Engine**: Deterministic state machine (`CREATED`, `REQUIRES_AUTHORIZATION`, `SUBMITTED`, `COMPLETED`, `FAILED`, `REFUNDED`). Locks resources in sorted wallet ID order to prevent deadlocks and races under concurrency.
- **Idempotency Service**: Prevents duplicate execution on concurrent requests using `Idempotency-Key` headers, request payload hashing, and response caching.
- **Merchant Orders & Refunds**: Capture orders, full and partial refunds with strict invariant check (`SUM(refunds) <= captured_amount`), and transaction reversals.
- **Subscriptions & AutoPay**: Recurrence engine with `FOR UPDATE SKIP LOCKED` background outbox worker for race-free execution.
- **Developer Credentials & Webhooks**: 256-bit cryptographically secure API keys stored as SHA-256 hashes, webhooks with HMAC-SHA256 signatures, and SSRF destination validation.

## Development Setup

```bash
cd backend/wallet-core
npm install
npm run migrate
npm run seed:test
npm run dev
```

## Running Verification & Tests

```bash
npm run typecheck
npm test
npm run test:concurrency
npm run test:security
npm run reconcile
```
