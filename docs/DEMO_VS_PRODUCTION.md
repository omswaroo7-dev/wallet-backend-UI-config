# WALLET Demo vs Production Behaviour

## Production-like mode (default)

`npm run dev` and production builds do **not** load sample financial data.

If the API URL is absent, WALLET displays a polished **Backend not configured** state. If an API is configured but no valid session exists, WALLET displays **Authentication required**. If a request fails, the affected surface displays loading/error/offline/empty state without inventing values.

Production-like mode must never silently show fixture balances, sample cards, fake transactions, fake banks, fake sessions, fake verified status, fake OTP status, or fake completed payments.

## Explicit development preview mode

Use:

```bash
npm run dev:demo
```

This reads `.env.demo`, where `VITE_WALLET_DEMO_MODE=true` is development-only. Fixtures live only under `src/dev-fixtures/`.

Demo mode is visually marked **DEMO / PREVIEW**. Fixture IDs use `demo-*` prefixes. The values exist solely to exercise the preserved WALLET UI before a backend is available.

Demo mode blocks:

- real recipient resolution
- payment submission
- payment-request submission
- profile mutation
- Goal Vault mutation
- security-session revocation
- authentication claims
- starter-credit issuance

It never silently becomes production state.

## What may be simulated in demo mode

- sample wallet summary for layout preview
- sample transaction rows for layout preview
- sample cards/banks/goals/sessions for layout preview
- read-only UI navigation and filtering
- theme customizer
- public FX/market reference queries, clearly marked as reference data

## What may never be simulated as genuine production success

- authentication success
- OTP sent/verified
- phone/email verification
- bank verification
- payment completed
- transfer accepted
- real transaction ID
- real balance change
- real starter credit
- card/bank ownership
- active security session
- production server status

## Starter credit preview

The fixture may contain a conceptual starter-credit DTO such as `amountMinor: 1000`, `currency: USD`, `status: eligible`. That does **not** add $10 to a real balance and is not claimable. The future backend alone determines eligibility and credits the ledger at most once under its anti-abuse rules.

## UI preferences

Theme, custom colors, display currency, filter/sort choices and transient GUI state are presentation preferences and may remain local. They are kept separate from server financial state.

## No fallback rule

If production API data is missing or invalid, the only legal outcomes are graceful unavailable/error/authentication states. WALLET never says “use demo fixtures instead” automatically.

## Transfer/display currency separation

Demo or production display-currency changes are visual only. A future real payment currency must come from backend wallet capabilities. Preview fixtures may illustrate a supported transfer currency, but the header display selector never becomes settlement authority.

## Production compiler guard

Demo activation is gated by Vite's development environment as well as `VITE_WALLET_DEMO_MODE=true`. The default production path cannot enable preview fixtures simply by changing local application state. No runtime code silently substitutes demo fixtures after API/auth/network errors.
