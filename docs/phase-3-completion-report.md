# Phase 3 — Completion Report

## Status

**Partial / hosted verification blocked.** Phase 3.13 is implemented locally. This session did not inspect or change the hosted Supabase database, and no MFA-complete owner browser state was available. Do not use live confirmation or payments until the hosted migration and security checks are completed.

## Implemented

- Policy installation/verification status, active version, effective date, last change and modifier, missing configuration, available methods, refresh, verify, initial installation and policy history.
- `/settings/payment-accounts` with Carbon tabs, search, view/edit, active/default actions, Cash and Bank accounts, UPI configurations and one-time opening-balance entry.
- Bank numbers remain text, preserving leading zeroes. Lists show only the final four digits; the full number is available only through the owner-only edit RPC. Audit details omit full bank data.
- UPI configurations require an active linked Bank account and store selected UPI ID as payment metadata. UPI has no independent balance.
- RHF/Zod discriminated payment validation for zero, Cash, UPI and Bank Transfer flows; optional payment images; quick account setup while retaining booking form state.
- An atomic confirmation RPC wraps booking/session/menu writes, confirmation, optional advance, and payment detail metadata. Zero advance creates no movement. Idempotency and duplicate bank/UPI reference checks are enforced by the database functions.
- Private payment-artifact upload route with active-owner/AAL2, 5 MB and image signature validation. Staged cleanup code is prepared as an Edge Function, but is not deployed or scheduled.
- Exact-decimal Bank reconciliation fixture: opening 10,000 + UPI 5,000 + Bank Transfer 3,000 = one Bank balance of 18,000, with no additional UPI balance.

## Important files

- `src/features/bookings/booking-form.tsx`, `booking-schema.ts`, `actions.ts`, `record-payment-dialog.tsx`
- `src/features/settings/policy-status-panel.tsx`, `policy-actions.ts`, `payment-accounts-manager.tsx`, `payment-account-actions.ts`, `payment-account-schema.ts`
- `src/app/api/payment-artifacts/route.ts` and `supabase/functions/cleanup-payment-artifacts/index.ts`
- `supabase/migrations/20261226001300_013_policy_verification_payment_accounts.sql`
- `supabase/tests/phase3.13-preflight.sql` and `scripts/generate-phase3-install.mjs`

## Database changes

Migration 013 adds policy status and idempotent initial-policy functions; account nickname/default/status metadata; private bank account details; UPI configurations linked to Bank accounts; opening-balance movements; private payment artifacts; an append-only payment details extension; and details-aware atomic confirmation/payment RPCs. It reuses `accounts` and `money_movements` and does not create a competing ledger.

The generated SQL Editor stages are `supabase/install_phase3.sql` (part 1) and `supabase/install_phase3_part2.sql` through `supabase/install_phase3_part9.sql`. Parts 1–2 contain migration 011, parts 3–6 migration 012, and parts 7–9 migration 013. The markers are written in parts 2, 6 and 9. The 013 stages must only run after preflight and schema review. No stage was executed against hosted Supabase by this session.

## Security changes

- Sensitive bank and payment detail tables have direct grants revoked and RLS enabled. Security-definer RPCs check the active owner. The application requires owner MFA AAL2.
- Payment account lists return masked bank numbers. QR/proof objects use a private bucket and user-scoped object paths.
- The confirmation wrapper keeps draft/session/menu writes and optional receipt posting in one transaction. Payment details append to the existing movement and never create a second UPI balance.
- SQL audit entries do not include full bank numbers. Never put admin keys in browser code or tracked files.

## Test results

| Check | Result |
|---|---|
| TypeScript | PASS — `tsc --noEmit` |
| ESLint | PASS — ESLint with zero warnings |
| Unit tests | PASS — 27 passed; 21 hosted cases skipped by default |
| Integration tests | SKIPPED — 21 hosted RLS cases; no authorized hosted test configuration |
| E2E tests | PASS — 6 public Chromium/Firefox cases |
| Production build | PASS — Next.js 16.5.3 webpack build |
| Deno Edge Function typecheck/deployment | NOT RUN — Deno is unavailable; cleanup is prepared only |
| Supabase CLI migration history/dry run | NOT AVAILABLE — CLI is absent and no authenticated CLI session exists |
| Hosted migration, policy and RLS | NOT RUN — hosted history was not inspected and no change was authorized |
| Authenticated booking/account scenarios | NOT RUN — no MFA owner browser state and verified hosted schema |
| Requested Phase 3.13 screenshots | NOT CAPTURED — no authenticated owner browser state |
| Payment artifact cleanup schedule | NOT CONFIGURED — Edge Function is prepared only |

The shell does not have `pnpm` available. Checks ran using the repository's installed local binaries; Playwright starts the local Next.js binary directly. The build printed informational Carbon v12 feature-flag notices.

## Exact cause of the disabled UI

The immediate code-level gate is known: the booking form disables confirmation and payment choices until `get_business_policy_status()` returns a valid parsed status with `verification_status = "verified"`; each method must also be present in `allowed_payment_methods`. The database confirmation wrapper independently rejects an unverified status. The gate is not hardcoded to true and is not bypassed.

The exact hosted reason is **not verified**. It could be a missing/unapplied Phase 3.13 status RPC, missing or invalid policy row, an RPC/permission error, or a policy response that fails validation. Naming one of those as the cause would be guesswork without the hosted migration result and an authenticated owner status response.

## Acceptance criteria

| Criterion | Result |
|---|---|
| Local policy and account UI implementation | IMPLEMENTED; hosted state unverified |
| Zero-advance/no-account validation | Unit/schema reviewed; live workflow not run |
| Cash/UPI/Bank Transfer posting and full/partial payments | Implemented in UI/actions/RPCs; hosted transactions not run |
| UPI linked-bank single-balance reconciliation | Local exact-decimal fixture passes; hosted reconciliation not run |
| Duplicate reference/idempotent retry/atomic rollback | Implemented in SQL; hosted transaction tests not run |
| RLS, owner MFA, private Storage and unauthorized denial | Prepared in code/SQL; hosted assertions not run |
| Mobile layout, both themes and requested screenshots | Public login/recovery E2E only; owner payment screens not verified |
| Phase 4 | NOT STARTED |

## Manual hosted verification

1. In Supabase SQL Editor, run `supabase/tests/phase3.12-preflight.sql` and `supabase/tests/phase3.13-preflight.sql`. Inspect `app_schema_versions`, table existence, RLS and policies. Stop if any existing objects or versions differ from the migration prerequisites.
2. If both 011 and 012 are absent and their prerequisites match, review and run installer parts 1–6 in order. If either is present, or markers and objects disagree, stop and map only the missing stage. Never rerun a committed part.
3. After review and authorization, run parts 7, 8 and 9 in order only if migration 013 and its objects are absent. If a part fails, inspect hosted state before retrying; never rerun a committed part.
4. Rerun the preflight and `supabase/tests/phase3-policy-checks.sql`. Sign in as the verified owner at AAL2 and inspect Settings → Business Policies. Use “Install initial approved policy” only if status says there is no effective policy; it preserves existing history. Then run “Verify policy”.
5. With synthetic customers and accounts, verify zero advance with no accounts, each payment method, account setup during booking, duplicate references and retry, invalid/deactivated accounts, failed uploads, draft-only save and policy reload. Check that the 10,000 + 5,000 UPI + 3,000 transfer fixture yields one 18,000 Bank balance.
6. Verify anonymous/non-owner access, private Storage, and the policy/booking/payment flows in both Carbon themes at mobile and desktop sizes. Capture the requested screenshots only after the authorized owner session is available.
7. Deploy and schedule the cleanup Edge Function only after reviewing hosted references/policies and configuring its token and service-role key privately. Do not put either secret in source or chat.

## Remaining issues

- Hosted migration state, owner policy status, account/payment behavior, RLS and Storage are unverified.
- Authenticated browser tests and screenshots have not been run.
- Payment-artifact cleanup is not deployed or scheduled.
- Phase 2 owner, signup, MFA, backup and restore checks remain open.
- Shared charge/discount allocation across completed meal sessions remains a business decision. Earned-revenue reporting and affected completed-session cancellations remain gated.

## Next development step

Complete the read-only hosted preflight and owner-authenticated verification, then run only authorized missing migration parts and synthetic acceptance tests. Do not begin Phase 4.
