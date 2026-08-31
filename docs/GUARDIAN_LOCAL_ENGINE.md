# Guardian local engine

Guardian is WALLET's local intelligence service. It receives already-authorized transaction data from the WALLET frontend and produces merchant/spending intelligence. It is not a financial backend.

## Authority boundary

Guardian MAY normalize descriptors, cache public merchant facts, categorize merchants, compute deterministic totals, infer possible recurring patterns, detect price-change/near-duplicate/unusual signals, maintain Money Map data, and answer Wallet AI questions over those results.

Guardian MUST NOT own accounts, authenticate remote users, invent balances, issue starter credit, alter wallet ownership, create/settle payments, update remote ledger state, or claim fraud from a heuristic signal.

## Ingestion flow

1. Receive a transaction that came from the authenticated WALLET server state.
2. Normalize the merchant descriptor.
3. Reuse local merchant intelligence when cached.
4. Apply deterministic classification immediately.
5. Queue bounded public research only when useful and permitted.
6. Calculate recurring/duplicate/unusual signals from the local history for the same wallet.
7. Save intelligence locally in SQLite.
8. Expose monitoring/timeline/Money Map/Wallet AI results to the WALLET UI.

Production mode never creates transaction fixtures. Demo mode may analyze its isolated development fixtures but public research is disabled for the demo synchronization path.

## Research safety

Public merchant research is keyless and conservative. Before every outbound request (including redirects), Guardian:

- permits HTTPS only;
- rejects embedded credentials;
- rejects localhost, `.local`, `.internal` and common cloud-metadata hostnames;
- resolves hostnames and rejects private, loopback, link-local and otherwise non-public IP targets;
- limits redirects, response size and request duration;
- parses text only and never executes returned HTML or scripts.

Merchant results are cached so the same normalized merchant is not researched repeatedly.

## Local transport

The service binds to `127.0.0.1` only. A fresh high-entropy token protects local calls and the browser client refuses non-loopback Guardian base URLs. The service can fall forward to another loopback port when its preferred port is occupied.

The runtime descriptor is local transient state and must not be packaged.

## Signals

Possible subscriptions use descriptor similarity, repetition, amount similarity and interval regularity. They are labelled possible until authoritative evidence exists.

Price-change signals compare recurring amounts. Near-duplicate signals identify closely timed, similarly sized payments to the same normalized merchant. Unusual signals are review hints only. UI language must say **Review recommended** rather than **Fraud detected** unless a separate authoritative risk system supplies such a determination.

## Research privacy preference

The WALLET UI exposes a local **Allow public merchant research** preference. Disabling it prevents new Guardian research requests while leaving local normalization, deterministic categorization, monitoring, Wallet AI calculations and previously cached intelligence available. Demo synchronization always disables public research regardless of this preference.

## Wallet isolation

Every analytics query is wallet-scoped. Transaction-intelligence detail requests require both the transaction ID and the active `walletId`; the SQLite lookup verifies both fields before returning intelligence. The frontend also drops/ignores cached intelligence when wallet identity changes. Mixed-wallet ingestion batches are rejected.

## Release health contract

An authorized `GET /health` returns Guardian release version `7.1.0`, authority `intelligence_only`, and bind address `127.0.0.1`. Requests without the per-run local token are denied with HTTP `403`.
