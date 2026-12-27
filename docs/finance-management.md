# Finance Management

## Scope

Phase 5 reuses `public.money_movements` and `public.expenses`. It does not create a second ledger. Finance routes are grouped under `/finance`: dashboard, monthly summary, expenses, suppliers, bills, customer payments, staff payments, outstanding balances, owner transactions, accounts, and transaction history.

## Dashboard and reports

`src/features/finance/read-model.ts` loads owner-authorized records in PostgREST pages of 1,000 rows and uses `decimal.js` for totals. Month boundaries use Asia/Kolkata dates. A custom inclusive date range is also available. Account balances come from the hosted payment-account RPC. Missing schema/access produces an unavailable state; it does not substitute sample amounts.

Revenue, customer cash collections, refunds, expense recognition, expense settlement, owner funds, and supplier/staff balances are displayed separately. A transfer has paired ledger rows and nets to zero in consolidated funds. Profitability stays marked provisional because Phase 3 booking-level charges and discounts do not yet have an approved session allocation.

## Posting gate

Phase 5 posting requires both the Phase 4 gate and `phase5_financial_posting` to be enabled. The Phase 5 gate is created false. UI controls read `get_finance_readiness()` and remain disabled unless it reports `phase5_enabled = true`. Every write RPC checks the owner, MFA-backed server session, policy/account constraints, request idempotency, and database gates again. Reconciliation is an observation and remains available while posting is locked; it never creates an adjustment movement.

The current workspace has not verified hosted Phase 4 acceptance. Do not enable either gate. No financial changes were applied to hosted Supabase from this workspace.

## Navigation and operations

- `/finance` and `/finance/monthly-summary`: balances, movement totals, operating estimates, dues, and recent activity.
- `/finance/expenses`: purchases and incurred costs.
- `/finance/suppliers`: optional supplier directory and balances.
- `/finance/accounts`: cash/bank balances, transfers, and reconciliation history.
- `/finance/owner-transactions`: contribution/withdrawal history.
- `/finance/transactions`: append-only movement history and linked corrections.
- `/finance/payments`, `/finance/staff-payments`, and `/finance/outstanding`: existing customer and staff workflows plus supplier dues.

Transaction history supports date, account, payment method, type, customer, supplier, booking and amount filters. It shows incoming and outgoing amounts separately, the related party and booking, account, recorder and reversal/transfer status.

## Limitations

There is no formal period close, export workflow, multi-booking allocation, statutory accounting, GST calculation, OCR, or automatic backup execution in Phase 5. Those items remain in later roadmap phases or require a separate approved business/tax decision.
