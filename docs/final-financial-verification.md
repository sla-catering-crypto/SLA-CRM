# Final financial verification

## Exact arithmetic and ledger boundaries

Application calculations use `decimal.js`; authoritative amounts use PostgreSQL `NUMERIC(16,2)`. XLSX exports preserve amounts as text cells so large INR values and paise are not rounded by spreadsheet floating-point storage. Customer collections, earned service revenue, expense recognition, cash movement and owner movements remain distinct.

The existing synthetic unit fixture in `tests/unit/finance.test.ts` covers the Phase 6 scenario. It is local arithmetic evidence only. The hosted ledger has not been reconciled using synthetic owner transactions in an isolated database.

## Phase 10 close and reopen

The locally prepared migration requires an owner MFA session and the existing Phase 5 gate. A prior month can be closed only after each active account has an exact month-end reconciliation with zero difference and the owner acknowledges review of receipts, unpaid obligations and unallocated costs. Closing creates an append-only snapshot; reopening needs a reason and adds a new history event. Triggers block inserts/updates/deletes dated within a closed month until an audited reopen.

Migration 021 is not hosted. No period has been closed or reopened. No financial fixture has been run against the hosted database.

## Multi-booking allocation

The prepared RPC only accepts an incurred, unallocated expense with no existing booking, requires at least two distinct bookings, owner-entered positive amounts, an exact sum equal to the source expense, owner MFA, an open incurred period and enabled Phase 5 gate. It appends a revision and does not change the source bill or ledger movement. A local Carbon editor displays the latest allocations, but event-profitability and monthly report attribution do not yet consume these rows, so the feature is not accepted for production financial analysis.

## Current financial blockers

- Phase 3 booking confirmation and account/payment workflow have not completed hosted end-to-end acceptance.
- Phase 4/5 posting gates and owner acceptance remain unverified; Phase 5 gate was last reported disabled.
- Session earned revenue and operating result remain provisional because shared booking charges/discounts are not allocated under an approved session policy.
- Phase 8 budget summary requires marker-020 repair verification.
- Phase 10 migration and hosted reconciliation are pending.
- No backup restore rehearsal or financial period fixture has passed.

Do not use reports as statutory accounts, tax filings or approved financial statements. GST remains disabled under the recorded owner decision.
