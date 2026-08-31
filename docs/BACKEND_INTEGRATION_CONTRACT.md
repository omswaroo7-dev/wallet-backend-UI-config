# WALLET Backend Integration Contract

## Status

This repository is a **frontend-only, backend-ready WALLET client**. It does not contain a production authentication service, wallet service, ledger, payment processor, OTP dispatcher, bank/card vault, or starter-credit issuer.

The UI is intentionally fail-closed: in production-like mode, backend financial state is either validated and rendered or shown as unavailable. It is never replaced with sample money.

## Trust boundary

```text
WALLET FRONTEND
      │
      │ HTTPS (production)
      ▼
WALLET API GATEWAY
      │
 ┌────┼───────────────┐
 ▼    ▼               ▼
AUTH  WALLET        PAYMENTS
      │               │
      └──────┬────────┘
             ▼
        ACCOUNT CORE
             │
             ▼
        LEDGER DATABASE
             │
             ▼
        WALLET BALANCE
```

The browser is an untrusted presentation/client environment. It may validate shape, cache non-sensitive UI preferences, and render server data, but it is not a ledger and does not establish financial truth.

## Architectural invariants

1. **`walletId != access credential`.** A wallet is a permanent financial identity; a session/access credential is replaceable authorization.
2. **Changing credentials must never change wallet balance.** Rotating or revoking authorization cannot create, destroy, or migrate funds.
3. **Logging out must never delete wallet funds.** Logout clears/revokes authorization only.
4. **Frontend must never mint starter credit.** Promotional credit is issued only by authoritative backend rules and ledger mutation.
5. **Frontend must never authoritatively mark a payment completed.** It renders the status returned by the backend.
6. **Backend is authoritative for financial state.** Balance, pending balance, transaction status/history, goals, cards, banks, security sessions, restrictions and limits originate server-side.
7. **No permanent user secret may be embedded in frontend source.** No wallet master key, signing secret, database password, Gmail credential, OTP secret, or private token belongs in Vite/React source or public environment variables.
8. **Demo state must never silently enter production state.** Preview fixtures require explicit development opt-in and are isolated from production server state.
9. **A new eligible verified wallet may receive the $10 promotional credit at most once according to backend rules.** Reinstalling, clearing cache, changing credentials or changing devices must not reissue it.
10. **Money uses integer minor units across the API boundary.** Floating-point dollars are display/input conveniences only.

## Identity model

The future backend should model permanent identity separately from credentials:

```text
USER
  ↓
ACCOUNT
  ↓
WALLET
  ↓
LEDGER + BALANCE

DEVICE
  ↓
SESSION
  ↓
ACCESS CREDENTIAL
  ↓
authorization to access WALLET
```

A user can lose a device, revoke a session, rotate credentials, reinstall WALLET, or authenticate on a new device and still recover the same `userId`, `accountId`, `walletId`, ledger and balance after successful authentication.

Conceptual session DTO:

```ts
interface AuthSession {
  userId: string;
  accountId: string;
  walletId: string;
  accessToken?: string;
  expiresAt?: string;
}
```

The frontend does not fabricate sessions or tokens.

## Future verification model

Real verification is intentionally not implemented in this frontend stage. A future server may support:

```text
Email verification
      ↓
Phone verification
      ↓
Backend account resolution
      ↓
Existing account? ─ Yes → restore account/session
      │
      No
      ↓
Create verified account
      ↓
walletId
      ↓
Device/session authorization
```

Verification fields are represented by `VerificationState` (`emailVerified`, `phoneVerified`) only when returned by the backend. Email + phone verification can reduce abuse but is not claimed to eliminate bots. OTP issuance, resend limits, brute-force protection, duplicate-identity rules, device risk and promotional-credit abuse controls remain backend responsibilities.

## Session storage abstraction

React depends on `SecureSessionStore`, not directly on `localStorage`:

```ts
interface SecureSessionStore {
  getSession(): Promise<AuthSession | null>;
  saveSession(session: AuthSession): Promise<void>;
  clearSession(): Promise<void>;
}
```

The current browser development implementation may use memory/session-scoped development storage. A future Electron production client must replace it with operating-system-backed credential storage such as Windows Credential Manager/DPAPI, macOS Keychain, or Linux Secret Service. Financial data must not be stored as a local authoritative ledger.

## API transport

All backend calls pass through the central `ApiClient`. React components do not scatter raw backend `fetch()` calls.

Public runtime configuration:

- `VITE_WALLET_API_BASE_URL`
- `VITE_WALLET_REALTIME_URL`
- `VITE_WALLET_DEMO_MODE` (development only)

These are public endpoints/flags, not secrets. `VITE_*` values are visible in the browser bundle.

Production requires HTTPS/WSS. Local development may use loopback HTTP/WS.

The client supports or prepares for:

- authorization injection from the session abstraction
- JSON parsing
- request timeout and cancellation
- normalized errors
- request/correlation IDs
- safe retry rules
- 401 session invalidation
- idempotency headers for payment mutations
- DTO validation with Zod

Potential API contract:

```text
GET    /v1/me
PATCH  /v1/me
GET    /v1/wallet
GET    /v1/wallet/transactions
GET    /v1/wallet/limits
POST   /v1/recipients/resolve
POST   /v1/payments
POST   /v1/payment-requests
GET    /v1/cards
GET    /v1/banks
GET    /v1/goals
POST   /v1/goals
PATCH  /v1/goals/:id
GET    /v1/sessions
DELETE /v1/sessions/:id
```

Authentication/OTP endpoints are deliberately deferred.

## Money representation

Transport money is integer minor units:

```json
{
  "amountMinor": 1000,
  "currency": "USD"
}
```

For USD, `1000` means `$10.00`. Formatting and reference-currency conversion happen in presentation utilities; the frontend must never rewrite the canonical ledger because a user changes display currency.

## Starter promotional credit

Conceptual DTO:

```ts
type StarterCreditStatus =
  | "not_eligible"
  | "eligible"
  | "pending"
  | "credited"
  | "expired";

interface StarterCredit {
  amountMinor: number;
  currency: string;
  status: StarterCreditStatus;
  creditedAt?: string;
}
```

A future eligible verified account may receive `amountMinor: 1000, currency: "USD"` once. The frontend may display eligible/pending/credited/expired state but has no method that adds the credit to balance. Eligibility, anti-abuse checks, ledger entries and final balance belong to the backend.

## Wallet and transaction DTOs

The frontend validates concepts equivalent to:

```ts
interface WalletSummary {
  walletId: string;
  currency: string;
  availableBalanceMinor: number;
  pendingBalanceMinor: number;
  starterCredit?: StarterCredit;
  updatedAt: string;
}
```

Transactions include server IDs, `walletId`, type, status, integer amount, currency, creation/completion timestamps and optional safe presentation metadata. The browser never generates a transaction ID and presents it as genuine.

## Payment flow

```text
User enters recipient
      ↓
Frontend validates basic syntax
      ↓
Backend resolves recipient safely
      ↓
User enters amount
      ↓
Frontend creates operation/idempotency identifier
      ↓
POST payment intent
      ↓
Backend performs authentication/risk/limits/ledger checks
      ↓
Backend returns authoritative transaction/status
      ↓
Frontend renders exactly that status
```

The idempotency identifier prevents client retries from being ambiguous but does not itself make a payment valid. The backend must enforce idempotency.

Possible status values include `pending`, `completed`, `failed`, `cancelled`, and `reversed`. The frontend never upgrades `pending` to `completed` by itself.

## Recipient privacy

Email/phone lookup occurs server-side. The frontend must never download a complete user directory. Recipient resolution should return only minimum safe display information permitted by backend privacy rules.

## Realtime adapter

The browser realtime adapter is receive-only and prepared for events such as:

- `wallet.balance.updated`
- `transaction.created`
- `transaction.pending`
- `transaction.completed`
- `transaction.failed`
- `payment.received`
- `payment.sent`
- `goal.updated`
- `session.revoked`
- `account.security.changed`

No events are synthesized when no realtime backend exists. The adapter reports not configured/offline instead.

Browser WebSocket authorization is **not** placed in a query parameter. A future backend should use a secure same-site session or an authenticated HTTPS exchange for a short-lived, one-time realtime ticket. The ticket system is not faked here.

Realtime events trigger validated server refreshes; they do not directly mutate a local ledger.

## Error model

Normalized frontend API error codes include:

- `NETWORK_UNAVAILABLE`
- `BACKEND_NOT_CONFIGURED`
- `UNAUTHORIZED`
- `FORBIDDEN`
- `NOT_FOUND`
- `RATE_LIMITED`
- `VALIDATION_ERROR`
- `CONFLICT`
- `SERVER_ERROR`
- `TIMEOUT`
- `CANCELLED`
- `UNKNOWN`

Surfaces render idle/loading/success/empty/error/offline states using WALLET visual components. Errors never cause automatic substitution of demo data.

## Authorization failure and logout

On `401`/expired session:

1. invalidate local authorization;
2. do not delete or reset wallet data on the server;
3. require reauthentication;
4. reload the same account/wallet after successful authentication.

Logout invokes the session abstraction and clears client-side server cache. It never calls a “delete wallet” operation, mints a new wallet, or resets balance to a starter amount.

## Future Electron migration

The frontend service boundary is transport-agnostic. A future Electron application can use:

```text
React UI
   ↓
typed frontend services
   ↓
secure Electron bridge and/or HTTPS
   ↓
WALLET backend
```

Electron must not expose Node primitives directly to the renderer. Session credentials should move to OS-backed secure storage. This repository intentionally does not package Electron in the current frontend-only stage.

## Settlement currency versus display currency

The header currency selector is a presentation preference only. It may convert server-originated amounts for display using clearly labelled reference FX data, but it must never alter the canonical currency of a wallet, Goal Vault, transaction, or payment intent.

A future `WalletSummary` may return `supportedTransferCurrencies`. Send/Request uses only those backend capabilities (falling back to the authoritative wallet currency when the field is absent). Changing the UI display currency must not change a payment's settlement currency.

## Cross-resource identity consistency

DTO shape validation is necessary but insufficient for a financial client. After session restoration, server responses are also checked against the active permanent identity:

- `/v1/me` must match session `userId`, `accountId`, and `walletId`
- `/v1/wallet` must match session `walletId`
- every transaction/Goal Vault must belong to session `walletId`
- payment responses must contain a transaction belonging to session `walletId`

A mismatch is rejected as `INVALID_RESPONSE`, the financial surfaces fail closed, and WALLET does not render the inconsistent values as authoritative money.

## Contract implementation status

- **FRONTEND_IMPLEMENTED:** API transport, DTO validation, normalized errors, session abstraction, server-state cache/rendering, connection states, explicit demo boundary, payment intent UI, idempotency preparation, identity consistency checks, local theme/display preferences.
- **BACKEND_CONTRACT_PREPARED:** account/wallet/session identity, wallet/transaction/card/bank/goal/session DTOs, payment and payment-request endpoints, recipient resolution, starter-credit state, realtime event vocabulary.
- **BACKEND_NOT_IMPLEMENTED / REQUIRES_SERVER:** real authentication, OTP, account creation/resolution, wallet/ledger/database, cards/banks, Goal Vault mutations, session revocation, risk/limits enforcement, starter-credit issuance, payment settlement.
- **DEMO_ONLY:** isolated read-only fixtures under `src/dev-fixtures/` for UI preview; never financial execution.

For account-scoped resources, `PaymentCard` and `BankAccount` carry `accountId`; `SecuritySession` carries `userId` and `accountId`. WALLET rejects a cross-account card, bank, or security-session response instead of displaying it under the active session.

---

## Payment transparency and control extensions

These contracts extend the authoritative WALLET backend without moving financial authority into the frontend or Guardian.

### Exact payment quote

`POST /v1/payments/quote`

Input contains recipient, amount/currency and the selected payment source when one is chosen. The response should include a short-lived `quoteId`, amount, fee, recipient-received amount, total charged, source/destination currency when conversion applies, exchange rate, conversion spread (when known), selected payment source, and expiry. The send flow displays these values before confirmation and sends the quote identifier back with the payment intent. The frontend never calculates or guesses an authoritative fee/FX quote.

### Server review state on transactions

A transaction may include authoritative review metadata: review/case id, reason, affected amount, start time, status, requested evidence, submitted evidence, next expected step and appeal/escalation status. Missing fields render as not supplied; the client must not manufacture a reason or deadline.

### Server dispute state on transactions

A transaction may include authoritative dispute metadata: case id, reason, amount, status, opened time, deadline, refund status and appeal status. Detailed case timelines live in the control endpoints below.

### Subscription authorizations

`GET /v1/subscriptions`

Optional mutation contracts:

- `POST /v1/subscriptions/:id/disable`
- `POST /v1/subscriptions/:id/payment-source`

The response model exposes merchant, amount/currency when fixed, frequency when known, next expected payment when known, preferred payment source, last-payment status, current authorization status, and backend capability flags for disabling/changing source.

### Merchant payment-source lock

- `GET /v1/payment-source-locks`
- `PUT /v1/payment-source-locks/:merchantKey`

The backend remains authoritative for enforcing a merchant-specific card/account preference. The UI only presents and requests the preference.

### Funds / Review Center

`GET /v1/reviews`

Cases should expose the reason, current status, affected amount, review start, requested/submitted evidence, next expected step, escalation/appeal status and an ordered timeline.

### Resolution Center

`GET /v1/disputes`

Cases should expose opened time, reason, amount, evidence, merchant response, deadlines, status, refund state, appeal state, human-review escalation state and an ordered timeline.

### Truthfulness rule

If these endpoints are missing, offline or return no data, WALLET shows unavailable/empty server state. It never substitutes Guardian guesses or demo fixtures in production.
