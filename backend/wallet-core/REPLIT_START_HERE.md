# REPLIT AGENT — START HERE

Welcome to WALLET Core Backend (Module 1).

## 1. Read Frozen Invariants First
Before modifying backend logic, inspect:
- `FINANCIAL_INVARIANTS.json`
- `ARCHITECTURE_BOUNDARIES.json`
- `MODULE_OWNERSHIP.json`

## 2. Key Rules
1. **Ledger is Source of Truth**: All wallet balances derive from double-entry entries (`SUM(amount_minor) == 0`).
2. **Never Use Floating Point**: Money is stored in integer minor units.
3. **No Unauthenticated Ledger Writes**: Module 2 (Mobile OTP) and Module 3 (Gmail OTP) must issue authorization grants/sessions through the gateway and MUST NOT write directly to ledger tables.
4. **Deterministic Locks**: Payment transfers MUST lock wallets in sorted ID order.

## 3. Verify Setup
Run:
```bash
cd backend/wallet-core
npm install
npm run migrate
npm run seed:test
npm test
npm run reconcile
```
