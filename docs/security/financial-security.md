# Financial Security Review

## Controls retained

- PostgreSQL `NUMERIC(16,2)` is authoritative for INR; client previews use exact decimal arithmetic and are never posting authority.
- Database RPCs recompute totals, validate payment/account type, use actor-scoped idempotency keys and hashes, lock settlement rows, prevent overpayment, and store append-only movements and linked reversals.
- Booking confirmation and initial advance are transactional. Expense source rows and allocations are not double-counted. Owner contributions/withdrawals remain funds movements and do not become revenue or operating cost.
- Account, supplier, staff, refund, reconciliation and period workflows use owner-side checks and protected RPCs. Audit actions are transactionally recorded where provided.
- Recycle Bin operations are separate from financial history. Posted payments, proofs, audit entries, issued documents and dependent costs are protected from permanent deletion.

## Phase 13 changes

No financial record, posting gate or calculation was changed. Record lifecycle authorization failures now fail closed at the app permission boundary. Prepared migration 028 corrects recent TOTP recency for permanent deletion and bulk lifecycle actions, but it is not installed. Backup tooling now includes private bill, payment artifact and generated customer-document buckets whenever they exist as private buckets.

## Verification and remaining risk

Local decimal/unit fixtures and compilation do not prove hosted ledger arithmetic, transaction locks, policy grants, race handling or replay behavior. Phase 5 remains closed until owner-run Phase 3.14/4 acceptance and isolated Phase 5 synthetic acceptance pass. The actual hosted gate state must be read through the authorized owner readiness flow; do not change it to make a test pass. Revenue allocation across completed sessions remains a documented business decision and reports remain provisional.
