# Expense Management

## Data model

Expenses reuse `public.expenses` and are extended with purchase and service dates, supplier snapshots, bill metadata, item totals, classification and revision. `expense_items` records the detail behind the expense total; it is not counted as another expense. A single expense may have up to five private attachments and several session allocations.

## Entry modes and totals

Quick mode records one amount and description. Detailed mode records up to 100 items with decimal quantity (up to three places), allowed unit, unit price and a line amount rounded half-up to paise. Both modes retain their form state when switching. The bill total is:

`sum(rounded item lines) - bill discount + additional charges + delivery charges + rounding adjustment`

The browser preview uses `decimal.js`; the security-definer RPC independently recalculates the total. PostgreSQL stores INR amounts as `NUMERIC(16,2)`. Paid amount is optional, cannot exceed the bill, and must use a verified allowed payment method and matching active cash/bank account when positive.

## Classification and timing

- Direct session expense: one active meal session.
- Shared booking expense: split across eligible sessions in proportion to session base charges; ordered session IDs are deterministic and the last eligible row receives the rounding remainder.
- General operating expense: recognized by incurred date.
- Asset purchase: tracked separately from operating result.
- Unallocated expense: excluded from final event profitability and shown as pending.

Supplier purchase date, expense incurred date, optional service date, and actual payment date are kept separately. A direct or shared event cost is matched in the month of completed session service. Unmatched costs remain pending. Worker-day wages continue to use the one existing Phase 4 wage expense and are allocated across linked eligible sessions without creating a duplicate wage.

Shared costs across multiple bookings remain unavailable in the application read model. Phase 10 migration 021 prepares an owner-entered allocation RPC with immutable revision snapshots; it is not hosted and no allocation UI is available yet. Changes to posted purchase amounts use `expense_adjustments` history and a reason. Posted rows are not deleted.

## Bills

Bills use the private `sla-private-bills` bucket. The upload route requires an active Super Admin AAL2 session, checks file signatures (JPEG, PNG, WebP or PDF), limits each file to 10 MB, uses a random owner/expense path, hashes the bytes, and calls an owner RPC to attach metadata. Objects remain staged until the metadata RPC succeeds; failed attachment registration removes the new object when possible. The existing `cleanup-payment-artifacts` Edge Function also removes bill objects unreferenced for seven days, but it has not been deployed or scheduled. Downloads use short-lived signed URLs through the authorized route. Missing bills require an explanation. OCR is not included.

## Hosted status

The manual SQL install and verification scripts are prepared. Hosted upload/read, duplicate, concurrency, and cross-month tests have not run. The database gate remains closed until Phase 4 acceptance and Phase 5 owner tests pass.
