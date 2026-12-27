# Phase 3 Acceptance Record

## Current status

**Partial — hosted structure reported, owner workflows unverified.** The owner later supplied results reporting Phase 3 marker/object parity for 011–013 and Phase 4/5 object presence. This workspace did not freshly query Supabase. Authenticated zero-advance/payment booking persistence, owner MFA and non-owner RLS remain unverified. Phase 4/5 implementation has since proceeded.

| Criterion | State | Evidence |
|---|---|---|
| Customer CRUD/search/repeat customers | IMPLEMENTED locally | Customer RPCs/pages, normalization, search, sort/pagination and archive guard; hosted RLS pending. |
| Multi-session drafts, menus and pricing | IMPLEMENTED locally | Draft RPC, revision/idempotency controls, owner customer lookup and exact preview. |
| Versioned policies and booking snapshots | IMPLEMENTED locally | Business Policies page, history table, confirmation modal and policy snapshot in confirmed booking; hosted checks pending. |
| Policy status and booking/payment gate | IMPLEMENTED locally | UI and database wrapper require the hosted status RPC to return `verified`. Owner later reported the policy and RPC objects installed; active policy status and owner-authenticated booking confirmation still need application verification. |
| Cash/Bank/UPI accounts, opening balances and privacy | IMPLEMENTED locally | Account UI, RLS-protected bank details, masked list data, one-time opening movements, linked UPI channel and shared ledger; hosted CRUD/RLS pending. |
| Payment method details and atomic confirmation | IMPLEMENTED locally | New detail-aware RPCs include one optional initial advance and metadata in the transaction; hosted execution/rollback/idempotency pending. |
| Private QR/proof upload and orphan cleanup | IMPLEMENTED locally | Auth/MFA checked route and migration policies; Edge Function has not been deployed or scheduled. |
| Discount basis and live financial calculations | VERIFIED locally | Full subtotal includes food, vehicle and additional charges; decimal.js paise rounding fixture passes. |
| Advance, payments, partial/full settlement and credit | IMPLEMENTED locally | Atomic confirmation advance and payment RPCs; hosted synthetic tests pending. |
| Cancellation/refund, reversal and completion | IMPLEMENTED locally | Owner RPCs and append-only history; hosted tests pending. Cancellation after completed sessions with shared charges/discount is restricted until allocation is approved. |
| Migration 011/012/013 and SQL Editor install files | OWNER-REPORTED STRUCTURE PRESENT | Owner supplied marker/object parity outputs; use Phase 6 read-only scripts for a current independent check. |
| Local quality gates | VERIFIED | TypeScript, ESLint, 27 unit tests, six public Chromium/Firefox E2E cases and production build pass. Twenty-one hosted integration cases skip. |
| Responsive authenticated screenshots and owner flow | NOT_VERIFIED | No MFA-complete owner browser state or authorized hosted synthetic identity was available. |
| Production readiness | NOT_VERIFIED | Hosted migration/RLS, signup setting, MFA, backup/restore and authenticated acceptance remain open. |

## Remaining policy gate

The owner confirmed percentage discounts apply to the full subtotal. Allocation of booking-level charges and discounts across meal sessions remains open. Session-earned revenue, whole-function fixed contracts and cancellation after a completed session when shared charges or a discount exist remain restricted.

Phase 4 and Phase 5 have since been implemented locally and structurally reported by the owner; see their acceptance records.
