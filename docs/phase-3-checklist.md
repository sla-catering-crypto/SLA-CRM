# Phase 3 Implementation Checklist

Status: IN_PROGRESS. Phase 3.13 policy status, payment account and atomic booking-payment paths are implemented locally. Hosted status diagnosis, schema application/review and authenticated acceptance remain blocked.

| Area | State | Evidence / remaining work |
|---|---|---|
| Phase 2/Auth prerequisites | BLOCKED | Auth user/profile, disabled public signup, owner MFA, migration history, RLS, backups and restore remain unverified in hosted Supabase. |
| Customers and owner-only reads/writes | IMPLEMENTED locally | Directory/forms/details, search, duplicates, audit, revision checks and archive; hosted RLS tests pending. |
| Multi-session booking drafts | IMPLEMENTED locally | Session/menu editor, exact preview, safe draft recovery, overlap warnings, idempotency and optimistic revision checks. |
| Versioned business policies | IMPLEMENTED locally | Super Admin settings route, append-only history, effective date, audit and immutable confirmed-booking policy snapshots. GST remains disabled. |
| Policy installation/verification and exact disabled-state diagnosis | IMPLEMENTED locally / HOSTED BLOCKED | `get_business_policy_status()` drives visible status and booking/payment gates; idempotent initial-policy action exists. The frontend gate is verified in code; the reported hosted cause is unknown until the owner status response and migration history are inspected. |
| Cash, Bank and UPI account management | IMPLEMENTED locally | `/settings/payment-accounts`, masked bank views, owner-only edit details, defaults, status controls, one-time opening-balance entries and UPI-to-Bank linkage. Hosted RLS and CRUD tests pending. |
| Dynamic payment details and private evidence | IMPLEMENTED locally | Zero-amount method selection, method-specific date/time/reference/account, optional image upload, private bucket policies and staged cleanup function. Hosted execution and cleanup scheduling pending. |
| Atomic confirmation and initial payment metadata | IMPLEMENTED locally | Migration 013 wrapper includes booking, sessions, menus, confirmation, optional movement and metadata in one transaction. Hosted rollback/idempotency and account workflows pending. |
| Booking confirmation and optional advance | IMPLEMENTED locally | Server-recomputed total; booking snapshot plus optional advance in one RPC; zero advance creates no movement. Hosted execution pending. |
| Multiple payments, customer credit and reversals | IMPLEMENTED locally | Account/method validation, idempotency, exact balance calculations, immutable linked reversal RPC. Hosted tests pending. |
| Cancellation and refund | IMPLEMENTED locally with a scoped gate | Explicit Super Admin approval, retained charge, calculated refund and atomic ledger posting. Cancellation after a completed session is rejected when shared charges or a discount require an unapproved allocation. |
| Session completion | IMPLEMENTED locally | Revision-checked lifecycle/status history. Earned revenue is not posted until shared charge/discount allocation is approved. |
| GST | RESTRICTED BY POLICY | Unregistered; GST collection and tax invoices are disabled. Future activation needs accountant-reviewed configuration and a separate migration. |
| Migration and policy assertions | PREPARED | Timestamped migrations 011–013, nine ordered SQL Editor scripts, read-only preflights and post-install policy assertions. No hosted apply or execution verified. |
| Local unit checks | VERIFIED | TypeScript, ESLint, 27 unit tests and production build passed. Integration suite reports 21 hosted skips. |
| Public E2E | VERIFIED | Six Chromium/Firefox public sign-in/recovery/redirect cases passed. |
| Hosted integration, owner E2E and screenshots | NOT VERIFIED | Requires migration review/application, MFA owner session, synthetic records and responsive/theme capture. |

No Phase 4 work has started.
