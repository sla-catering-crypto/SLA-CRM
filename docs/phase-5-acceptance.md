# Phase 5 Acceptance

## Local implementation

Phase 5 source includes the existing-ledger expense extension, item and allocation models, supplier records, private bills, settlements, owner movements, paired transfers, reconciliation history, reporting pages and exact-decimal fixtures. Migration 015 leaves its private posting gate false and is additive to business records. Server Actions and Routes require owner/AAL2 authentication as appropriate; SQL RPCs independently check owner status, policy, account and the Phase 4/5 gates. No hosted database mutation was performed by this workspace session.

## Hosted install order

1. Read-only verify the existing Phase 2–4 markers and object state. The owner-provided latest Phase 5 summary reports marker 015 and the Phase 4 gate row true. Run `supabase/manual/verify_phase_3_14.sql` and `supabase/manual/verify_phase4.sql` to retain the complete prerequisite evidence.
2. Migration 015 is now reported installed; do not rerun its installer stages. The marker is inserted in part 04 only.
3. Stop on the first error. Do not rerun a committed stage. The first reported Phase 5 part 01 attempt stopped because the original SQL tried to recreate Phase 4's existing `private.feature_gates` table. The updated script now validates and reuses that table. A later part 02 attempt reported a PL/pgSQL parser error at the payment account type check; the updated script now uses separate `FOUND` and account-type checks. Rerun the read-only verifier first. Retry only the failed stage if its prerequisite stage is committed, its marker is absent, and the failed stage's objects are absent.
4. Run `supabase/manual/verify_phase5.sql` read-only. Compare all marker, RPC, grant, RLS and bucket outputs against the expected values. Report discrepancies; do not update markers by hand.
5. The latest summary reports the Phase 4 gate row true and the Phase 5 gate false. Review the full Phase 3.14, Phase 4 and Phase 5 evidence before any further gate change. Do not enable Phase 5 based on marker/RPC/bucket presence alone.

## Local checks

| Check | Result |
|---|---|
| TypeScript | Passed with `node node_modules/typescript/bin/tsc --noEmit` in the latest Phase 6 check |
| ESLint | Passed with `node node_modules/eslint/bin/eslint.js . --max-warnings=0` in the latest Phase 6 check |
| Unit tests | 57 passed; 21 hosted tests skipped |
| Hosted integration | 21 skipped; no authenticated hosted owner session was available |
| E2E | Public/auth redirect, not-found, responsive login and security-header checks; see latest Phase 6 report |
| Production build | Passed with `node node_modules/next/dist/bin/next build --webpack` |
| Hosted SQL verification | Owner supplied read-only verifier outputs 1–8; structural markers, object, privilege, RLS, policy, storage, and constraint checks match the local migration. Functional owner acceptance is still pending. |

## Synthetic fixtures

`tests/unit/finance.test.ts` covers account cash flow, supplier credit, owner movement, staff settlement, internal transfer, cross-month costs, shared allocation, detailed items and large amounts. Expected values include: ₹80,000 closing cash in fixture 1; ₹10,000 expense/₹4,000 paid/₹6,000 due; ₹23,500 owner scenario funds with no profit impact; ₹5,000 wage paid in two settlements; ₹50,000 combined funds after a ₹10,000 transfer; ₹333.67/₹667.33 shared expense allocation; and ₹5,100 detailed purchase items.

## Required owner acceptance not yet verified

The hosted structural checks pass, but the Phase 5 gate is false and blocks posting RPCs. This means posting acceptance cannot be completed while the gate remains false. Enabling the gate would expose live posting to the authorized owner in the hosted project, so obtain explicit owner authorization for a controlled synthetic test window first. Do not run the current gate-enable script unchanged: its `owner_checks_complete` guard requires posting tests to have passed already.


- Run Phase 3.14 zero-advance and payment-enabled bookings, refresh, and confirm persisted state. Then complete Phase 4 owner booking/staff/wage acceptance and enable the Phase 4 gate only through its reviewed process.
- After an owner-authorized controlled test window is approved, verify with synthetic records: quick and detailed expense creation, item rounding, optional zero payment, partial/full supplier credit, duplicate request retry, duplicate references, concurrent supplier settlement, reversals, owner movements, transfer pairs, account reconciliation and historical date reporting.
- Verify a December 31 purchase used by a completed January 1 session is December cash outflow, January direct cost and zero December matched cost. Verify the ₹1,001 shared cost allocates ₹333.67/₹667.33.
- Verify an unauthorized/non-owner session cannot read bank details/bills or call posting RPCs, and that an invalid file signature, oversize file, duplicate, failed upload and signed URL expiry are handled safely.
- Capture authenticated screenshots of all major Finance screens at required mobile/tablet/desktop sizes and both Carbon themes. No authenticated screenshot or owner session is available in the workspace.
- Read-only hosted structural verification is now reported complete from outputs 1–8. Perform posting acceptance only through the approved controlled test window and record its evidence before considering the gate final.

## Manual SQL Editor instructions

The owner supplied outputs 1–8 from `verify_phase5.sql`. Reported results show migration markers 011–015 and required objects present, the public RPCs executable by `authenticated` but not `anon` or `PUBLIC`, private helper functions inaccessible to API roles, RLS enabled on all nine listed finance tables, no direct authenticated table writes, owner-scoped data read policies plus an active-category read policy, private bill storage policies, and constraints matching migration 015. The raw Phase 4 gate row is `true` (owner-supplied `updated_at`: 2026-12-27 02:19:06.24945+00) and the Phase 5 gate is `false` (`updated_at`: 2026-12-27 04:08:56.161774+00). Both Phase 6 gate queries agree. These outputs verify only the raw gate rows; they do not verify end-to-end owner workflows.

## Current status

Phase 5 is **implemented locally and structurally verified in the hosted database, with posting acceptance still blocked**. The owner supplied verifier outputs 1–8 reporting markers 011–015, required objects and RPC grants, RLS/policies, private storage, and constraints present. The Phase 4 gate row is true and the Phase 5 gate remains false. Synthetic owner workflows, financial persistence, concurrency/idempotency, and authenticated bill access still require acceptance. Do not declare Phase 5 complete or enable its posting gate until those checks pass.
