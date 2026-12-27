# Phase 3.13 Checklist — Policy and Payment Accounts

Status: **IN_PROGRESS**. Local implementation is present. Hosted policy diagnosis, migration verification and authenticated acceptance are blocked pending hosted preflight and MFA owner access.

| Area | Status | Evidence / remaining work |
|---|---|---|
| Exact policy gate diagnosis | PARTIAL / HOSTED BLOCKED | Client and database both require policy status `verified`. Anonymous REST probes returned `PGRST202` for the policy/account/confirmation RPCs and `PGRST205` for `business_policy_versions`; SQL Editor screenshots show no policy-table RLS policy or `payment-artifacts` bucket. Phase 3.13 is absent/unexposed; Phase 3.12 is absent/incomplete pending marker and table-existence results. |
| Policy status, installation, verification and history | IMPLEMENTED locally | Status panel, authorized idempotent install/verify actions and history display. Hosted behavior unverified. |
| Cash and Bank account CRUD/state/defaults | IMPLEMENTED locally | Settings page and owner-only RPCs; hosted schema/RLS/CRUD not exercised. |
| Bank detail privacy and validation | IMPLEMENTED locally | Text account numbers, matching input, IFSC normalization, masked lists and owner-only edit RPC. Hosted access tests pending. |
| Opening balance ledger | IMPLEMENTED locally | Single `opening_balance` movement per account; not revenue; correction through reversal. Hosted posting pending. |
| UPI configuration | IMPLEMENTED locally | Multiple active UPI IDs can reference one active Bank account; no UPI ledger or balance. Hosted reconciliation pending. |
| Dynamic payment forms | IMPLEMENTED locally | Zero amount allows optional method/account; positive amounts require method-specific account/date/time and applicable references. |
| Booking confirmation and initial payment | IMPLEMENTED locally | One details-aware database RPC wraps booking/session/menu and optional payment. Hosted atomicity/idempotency tests pending. |
| Private QR/proof uploads | IMPLEMENTED locally | Owner/AAL2 route, file signature and size checks, private user-scoped bucket policies. Hosted storage policy test pending. |
| Orphan cleanup | PREPARED | Edge Function code retains referenced QR/proofs and deletes unreferenced objects older than seven days. Deployment/schedule not configured. |
| Reconciliation fixture | VERIFIED locally | Exact-decimal unit test: 10,000 opening + 5,000 UPI + 3,000 bank = 18,000 Bank, no second UPI balance. |
| TypeScript / ESLint / unit / build | VERIFIED locally | TypeScript and ESLint passed; 27 unit tests passed; production build passed. |
| Hosted integration / owner E2E / screenshots | NOT VERIFIED | No booking was confirmed. Requires reviewed migration, owner AAL2 session, synthetic confirmation, refresh persistence check and responsive/theme run. |
| Phase 4 | NOT STARTED | Do not begin. |

## Manual hosted sequence

1. Run `supabase/tests/phase3.12-preflight.sql` and `supabase/tests/phase3.13-preflight.sql` in the hosted SQL Editor. Compare migration markers and objects to migrations 011–013.
2. Review every difference. Run parts 1–6 only if both 011/012 are absent and prerequisites match. If either marker or relevant objects are present, map the exact missing stage and stop on any partial/mismatched state. Never rerun committed parts.
3. With schema review and authorization complete, run parts 7–9 only if migration 013 is absent and the objects are not partially installed. Never rerun a committed part.
4. Run `supabase/tests/phase3-policy-checks.sql` and the read-only preflight again. Verify policy status in the application with an MFA-complete Super Admin session.
5. Run all synthetic cases in `docs/testing.md`, then capture the required policy, account, payment and successful-confirmation screenshots in both themes and at mobile/desktop sizes.

The install stages are `supabase/install_phase3.sql` (part 1) and `supabase/install_phase3_part2.sql` through `supabase/install_phase3_part9.sql`. Migration markers are written by parts 2, 6 and 9. The workspace did not execute hosted SQL.
