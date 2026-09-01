# WALLET

WALLET is a premium black/gold payment interface built around a strict authority boundary:

- **WALLET server = money authority.** Accounts, authentication, wallet ownership, balances, ledger entries, payments, settlement, review/dispute state and starter credit must come from the remote authoritative backend.
- **Guardian local engine = intelligence authority.** Merchant normalization, public company research, categorization, spending patterns, possible subscriptions, price changes, duplicate signals, unusual-payment review signals, merchant caching, Money Map and Wallet AI analysis run locally.

Guardian may analyze money data already supplied by the WALLET server. Only the authoritative WALLET backend may move money. Guardian cannot create balances, settle payments, approve payments, issue starter credit or mutate a ledger.

## What is implemented

The repository contains the React/Vite WALLET UI plus a lightweight local Node.js/TypeScript Guardian service using SQLite. Production-like financial screens fail honestly when the WALLET backend is unavailable; only explicit development demo mode may load isolated fixtures.

Key product surfaces include server-driven Home, Activity, Goal Vaults and Wallet views; Wallet AI over Guardian; Guardian Monitoring and Timeline; Money Map; AI & Cloud monthly spending; merchant intelligence; monthly HTML receipt archives; transparent payment quote UI; Subscription Control Center; Funds / Review Center; Resolution Center; profile camera capture; and smart transaction receipts.

## Development requirements

- Node.js 22.12 or newer (Node.js 24+ is also supported)
- npm
- project dependencies installed with `npm install`

The repository never installs dependencies silently. On Windows, `START.bat` is the simple entry point. It validates the local dependency tree, offers an explicit Y/N install/repair only when needed, builds Guardian, runs the frontend typecheck, then launches the Electron development runtime. `START-WALLET.bat` is the canonical launcher called by `START.bat`.

## Startup modes

### Full WALLET + Guardian development mode

This is the normal local development path. It builds Guardian, starts Guardian on `127.0.0.1` with a fresh per-run local token, waits for genuine Guardian readiness, selects an available loopback frontend port, starts Vite, waits for the frontend, and opens the browser.

```bash
npm install
npm run dev:wallet
```

On Windows you may instead double-click or run:

```bat
START.bat
```

The launcher first prefers an already-packaged `desktop-dist\win-unpacked\WALLET.exe`. In a source tree it verifies Node/npm, Vite, TypeScript, Electron and `@types/node`, checks the top-level dependency tree with `npm ls`, installs or repairs only with explicit confirmation, builds Guardian, runs the frontend typecheck, reports Wallet GGUF status, then launches Electron. Startup/build failures remain visible and are written under `logs/`. Use `WALLET-DIAGNOSE.bat` or `npm run doctor` for a non-financial startup diagnostic, and `WALLET-REPAIR.bat` for development dependency repair.


### Electron desktop development mode

The Electron shell uses `contextIsolation`, disables renderer Node integration, runs Guardian with the Electron-bundled Node runtime, and exposes only allowlisted preload capabilities. Development still requires project dependencies:

```bash
npm install
npm run electron:dev
```

Build the self-contained Windows x64 release on a development/build machine with:

```bash
npm run release:windows
```

That command prepares the pinned Windows x64 `llama.cpp` runtime, runs WALLET/Guardian checks, builds production JavaScript, packages Electron, verifies bundled resources, and runs the Windows stripped-PATH smoke where supported. The installed customer application uses Electron's bundled runtime and the private WALLET GGUF helper; it does not require separately installed Node.js, npm, Electron, Python, Rust/Cargo, Java, CMake, Visual Studio, or global packages. WALLET runs as a normal Windows user.

### Wallet AI GGUF model

`Wallet GGUF/model-manifest.json` is the repository seed for the replaceable local model slot. No fake GGUF binary is shipped. In Electron, the active `Wallet GGUF/` directory is created under WALLET user data outside ASAR so a future compatible model can be replaced without modifying the executable or financial data. Replacement is staged, structurally validated, hashed, test-loaded through WALLET's bundled `llama.cpp` server, and only then atomically swapped; failed validation keeps the previous valid model. The helper listens only on `127.0.0.1` and is launched by absolute application resource path, never from `PATH`.

### Guardian local mode

Build and run Guardian without the frontend:

```bash
npm run guardian:build
npm run guardian:start
```

Guardian binds only to `127.0.0.1`. Its runtime descriptor contains a per-run local token and must never be packaged as a release secret.

### Production-like frontend mode

Run the frontend without demo fixtures:

```bash
npm run dev
```

Configure the public remote WALLET endpoints described in `.env.example`. If the remote WALLET backend or Guardian runtime is unavailable, the UI must fail honestly. This repository does **not** provide real payment settlement.

### DEMO / preview mode

Explicit isolated development fixtures are available only through:

```bash
npm run dev:demo
```

DEMO data is labelled, isolated from production-like runtime, never used as a fallback for an unavailable backend, and must never be treated as real financial state.

## Local Guardian

Guardian uses local SQLite for merchant cache/history and supports dynamic local-port fallback. Unknown merchants may be queued for bounded public research; cached intelligence prevents repeated research. Research is HTTPS-only, validates public DNS results, pins the validated address for the connection, revalidates redirects, blocks private/link-local/metadata destinations, strips remote HTML to inert text, limits response size, and enforces request timeouts.

Important local endpoints include:

- `GET /health`
- `POST /v1/transactions/ingest`
- `GET /v1/monitor?walletId=...`
- `GET /v1/timeline?walletId=...`
- `GET /v1/money-map?walletId=...`
- `GET /v1/transactions/:id/intelligence?walletId=...`
- `POST /v1/ai/query`

All endpoints require the local runtime token. Transaction intelligence and analytics are wallet-scoped and mixed-wallet ingest batches are rejected.

Guardian does **not** require a downloaded LLM or a paid AI API. Deterministic arithmetic is used for financial totals.

## Remote backend configuration

Copy `.env.example` to a local `.env` and provide only public remote endpoints required by the frontend. Do not place backend secrets, database credentials, SMTP credentials or private signing keys in frontend environment variables.

The authoritative backend contract is documented in `docs/BACKEND_INTEGRATION_CONTRACT.md`. Local Guardian behavior is documented in `docs/GUARDIAN_LOCAL_ENGINE.md`.

## Verification

```bash
npm run audit:secrets
npm run verify:static
npm run audit:security
npm run typecheck
npm run guardian:test
npm run verify:guardian
npm run test
npm run build
npm run test:all
```

A source-only Guardian path is available on Node.js 22+:

```bash
npm run guardian:test:source
```

Live public research can be checked separately:

```bash
npm run guardian:test:live
```

If the execution environment has no public network, live research is reported as unavailable rather than fabricated.

## Release hygiene

Do not package `node_modules`, runtime secrets/state, `.env`, `.git`, logs, Guardian runtime descriptors, SQLite/database files, cache, coverage, temporary test output or older ZIP archives.
