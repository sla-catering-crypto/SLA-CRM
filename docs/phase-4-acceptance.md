# Phase 4 Acceptance

Status: **IN_PROGRESS locally; hosted financial acceptance BLOCKED.** Phase 4 is not complete.

## Local implementation evidence

- Shared Outside Vanta routes and sidebar navigation are implemented.
- Existing booking forms support worker-day assignments, including regular bookings.
- Worker-day wage calculations use `decimal.js`; synthetic unit cases cover the requested 21,000 event amount, 4,300 total wages, 1,800 pending after a 2,500 payment, one cost for multiple linked sessions, 4,000 for two workdays, 15,000 provisional contribution, and 17,000 closing bank balance.
- A timestamped migration, three ordered SQL Editor installation parts, a read-only verification script, and a separately guarded gate-enabling script are prepared.
- The gate is inserted false; no hosted database changes have been executed from this workspace.

## Required hosted acceptance

| Criterion | Current result | Owner verification |
|---|---|---|
| Phase 3.14 object checks and marker reconciliation | Owner later supplied results reporting markers 011–013 and required objects present | Use read-only Phase 6 verification for current state; authenticated booking test remains pending |
| Phase 4 migration marker and core objects | Owner reports marker 014 and staff/payment RPC objects present; raw gate value is `true` (owner supplied `updated_at`: 2026-12-27 02:19:06.24945+00) | Current read-only parity check and owner workflow test remain pending |
| Phase 4 policy and direct privilege configuration | Owner reports five authenticated SELECT-only owner policies using `private.active_owner()`; direct writes and anonymous reads/pay denied | Runtime RLS denial tests remain pending |
| Zero-advance booking confirms and persists after refresh | NOT RUN | MFA owner app, synthetic customer and booking |
| Payment-enabled booking confirms and persists after refresh | NOT RUN | MFA owner app, permitted method and synthetic account |
| Phase 4 migration stages and marker/object parity | Owner reports marker 014 and expected objects present; do not rerun installer parts | Use read-only verifier; owner workflow acceptance remains pending |
| Wage incurred exactly once and links to one expense | NOT RUN | Synthetic worker-day and multi-session assignment |
| Partial/full Cash, UPI and bank payment reconcile | NOT RUN | Synthetic payments, verify ledger and account balances |
| Duplicate retry, duplicate reference and concurrent settlement protections | NOT RUN | Owner-authorized hosted tests |
| Reversal and post-payment salary adjustment preserve history | NOT RUN | Synthetic wage and linked adjustment/reversal records |
| RLS denies anonymous and direct authenticated writes | NOT RUN | Hosted role/policy tests |
| ESLint, TypeScript, unit suite, public E2E and production build | PASS: lint, typecheck, 57 unit tests, 8/8 public Chromium/Firefox E2E cases, and build | E2E does not exercise authenticated Phase 4 screens |
| Hosted RLS/payment integration suite | NOT RUN: 21 tests skipped | Requires installed migration and authenticated owner test session |
| Authenticated Phase 4 responsive layouts and both themes | NOT VERIFIED | Requires owner session and hosted schema |

## Manual SQL Editor order

1. Rerun and review `supabase/manual/verify_phase_3_14.sql` after marker reconciliation. Confirm all three report `MARKER_AND_OBJECTS_PRESENT`, and review the RLS, function grants, bucket, and policy diagnostics.
2. Review Phase 4 hosted markers and actual objects. If marker 014 is absent and the Phase 4 objects are absent, run `install_phase4_part01_schema.sql`, `install_phase4_part02_booking_rpcs.sql`, and `install_phase4_part03_wage_rpcs.sql` sequentially. The posting gate is created disabled. Stop at the first error; do not rerun a committed part.
3. Run `supabase/manual/verify_phase4.sql`. Confirm marker 014 and all required objects are present, direct client writes are denied, and record the raw gate value without treating it as owner acceptance.
4. In the MFA owner application, verify policy status and both Phase 3 bookings: zero advance and payment-enabled. Refresh each booking and verify persistence; reconcile Cash/UPI/Bank payment records and account balances. Phase 4 posting remains closed during these checks.
5. After Phase 3.14 owner checks pass, review `supabase/manual/enable_phase4_posting_after_owner_verification.sql`. Its `owner_checks_complete` value defaults to false; set it true only after the checks pass, then run the script to open Phase 4 posting.
6. Run the Phase 4 synthetic wage, payment, reversal, adjustment, concurrency and RLS acceptance tests. If any test fails, close the gate before further use and investigate.

The SQL Editor cannot establish owner-authenticated RPC results. Check policy readiness and booking/payment behavior from the MFA owner application. No hosted success is claimed here.
