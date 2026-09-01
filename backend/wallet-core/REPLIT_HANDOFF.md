# WALLET Core Backend (Module 1) — Replit Handoff Document

## Overview & Architecture

Module 1 is the authoritative financial backend for WALLET built with Node.js, TypeScript, Fastify, PostgreSQL (`pg`), Zod, and Vitest.

### Core Architecture
- **Datastore**: PostgreSQL (authoritative financial datastore).
- **Money**: Integer minor units (`amountMinor`). No floating-point amounts.
- **Ledger**: Double-entry accounting where `SUM(amount_minor) == 0` per transaction. Immutability enforced by PostgreSQL triggers.
- **Payments**: Deterministic state machine (`CREATED` -> `REQUIRES_AUTHORIZATION` -> `SUBMITTED` -> `COMPLETED`). Pessimistic row locking (`SELECT ... FOR UPDATE`) in sorted wallet ID order prevents deadlocks and overspending.
- **Idempotency**: `Idempotency-Key` headers with request payload SHA-256 hashing and response caching.
- **Orders & Refunds**: Merchant order capture, full/partial refunds with cumulative refund ceiling checks, and compensating reversals.
- **Workers**: Outbox worker and subscription/AutoPay scheduler using `FOR UPDATE SKIP LOCKED`.
- **Developer Platform**: 256-bit API keys (hashed in DB) and webhooks with HMAC-SHA256 signatures and DNS-resolving SSRF filtering.

## Quick Start Commands

```bash
cd backend/wallet-core
npm install
npm run migrate
npm run seed:test
npm run dev
```

## Running Verification & Tests

```bash
cd backend/wallet-core
npm run typecheck
npm test
npm run test:concurrency
npm run test:security
npm run reconcile
```

## What Replit May Safely Extend
- API Gateway & rate-limiting storage
- Module 2 (Mobile OTP) & Module 3 (Gmail OTP) integrations
- Session issuance & authorization grant issuance
- Real bank/card provider adapters
- Production deployment, observability, and backup configurations

## What Replit Must NOT Casually Rewrite
- Double-entry ledger zero-sum invariant
- Money representation (minor integer units)
- Ledger immutability DB triggers
- Wallet lock ordering sequence
- Idempotency hashing & response caching
