# Payment Workflow

## Access and posting

Only the active Super Admin at MFA AAL2 can confirm a booking, record a payment, manage receiving accounts, cancel a booking, issue a cancellation refund, complete a meal session or reverse a movement. RLS denies direct sensitive-table writes. Security-definer RPCs validate current policy, recompute totals, lock the booking, write audit/history rows and ledger movements in one PostgreSQL transaction.

## Confirmation

The form calculates a live exact-decimal preview. Save Draft can contain a proposed advance amount, but a draft save never inserts a movement. Confirm Booking calls `confirm_booking_with_payment_details()`, which saves the booking, sessions and menu, validates the verified policy, confirms the booking and optionally records its initial payment metadata in one transaction. A zero advance confirms without an account or movement. A positive advance requires method-specific details, an active receiving account, and payment date/time. Retries are idempotent and booking revisions are checked. On error, PostgreSQL rolls back all writes and the form remains populated.

## Payments

Later payments are appended as `customer_payment` movements; the original advance is never recreated when a draft is edited. Cash requires an active Cash account. UPI and bank transfer require an active Bank account. UPI also selects an active UPI configuration linked to that bank; it creates no separate balance. Bank transfer records NEFT, RTGS, IMPS, internal transfer or Other. UPI and bank references are checked for duplicates under a transaction lock. Multiple payments are allowed. If collections exceed the confirmed total, the excess is shown as customer credit. The Super Admin can reverse an immutable movement by recording one linked reversal with date and reason.

Payment screenshots and UPI QR images are optional private objects. The upload route checks active owner/AAL2, a 5 MB limit and PNG/JPEG/WebP file signatures. Uploading evidence does not verify receipt; an authorized user still submits the payment. Files not referenced by a saved UPI configuration or posted payment are eligible for cleanup after seven days. `supabase/functions/cleanup-payment-artifacts` is prepared but not deployed or scheduled. `supabase/config.toml` disables gateway JWT verification only for this function because it checks its own `PAYMENT_ARTIFACT_CLEANUP_TOKEN`; a strong token and service-role key must be stored as Edge Function secrets.

Payment accounts reuse the single `accounts` and `money_movements` ledgers. Bank account numbers are stored as text to preserve leading zeroes; list RPCs return only the last four digits. Full account numbers are returned only by the owner-only edit RPC. Cash and Bank opening balances can be recorded once, at their stated date, as non-revenue `opening_balance` movements. UPI is a channel and never receives an opening balance.

## Cancellation and refunds

Cancellation asks for a date, reason and Super Admin approved retained charge. It displays net amount collected and completed session charges. The retained charge cannot be below completed meal session food charges or above the confirmed booking total. If completed sessions exist alongside booking-level charges or a discount, cancellation is blocked until their session allocation is approved. Refund due is computed as `max(net collected - retained charge, 0)`. A positive refund requires a method, paying account and refund date and is posted atomically with cancellation. Completed sessions are preserved, scheduled sessions are marked cancelled, the retained charge is recorded as an adjustment, and the original receipt remains untouched.

## Session completion and revenue

Completion is revision-checked and updates booking lifecycle/status history exactly once. Session completion currently does not post earned revenue. Allocation of booking-level vehicle/additional charges and discounts across sessions remains an owner decision; financial reports must not imply a session-level revenue split until it is confirmed.

## Balances

For the Phase 3.13 reconciliation fixture, a Bank opening balance of ₹10,000 plus a ₹5,000 UPI receipt and ₹3,000 bank transfer produces one Bank balance of ₹18,000. The UPI receipt is attached to its selected Bank account and creates no extra ₹5,000 UPI balance. Local decimal unit coverage passes; hosted transaction reconciliation is pending.

Net collections = advances + payments − refunds ± linked reversal adjustments. Outstanding = `max(grand total - net collections, 0)`. Customer credit = `max(net collections - grand total, 0)`. INR storage uses PostgreSQL `NUMERIC(16,2)` and all application calculations use decimal arithmetic.
