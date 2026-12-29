# Phase 5 Acceptance

## Purpose

The old process had a circular dependency: Phase 5 posting RPCs require the Phase 5 gate, while the old activation SQL required those posting checks before it would enable the gate. The old `owner_checks_complete` variable was fixed to `false`, so that script could never activate posting.

Migration `20261228002400` introduces an authenticated rollback acceptance runner, an RLS-protected acceptance record, and separate owner approval, production activation, and post-activation RPCs. Every action requires the active Super Admin at AAL2. The Phase 5 gate stays false while test writes run: the test runner updates it inside a nested exception subtransaction, exercises the actual functions, raises a deliberate rollback signal, and commits only the resulting test evidence and its audit event. Accounts, customers, bookings, staff, expenses, movements, mutation requests and their audit rows are rolled back.

The acceptance runner tests:

- Synthetic customer creation.
- Regular booking with zero advance and booking with an advance, including persisted booking and movement checks.
- Outside Vanta confirmation, worker assignment, wage incurrence, partial salary payment and full settlement.
- Finance expense and supplier-credit purchase, partial and full supplier payments, and duplicate idempotency retry.
- Owner contribution and withdrawal, paired internal transfer, exact account reconciliation and a linked financial reversal.

## Acceptance stages

| Stage | Evidence |
|---|---|
| A — Structural database verification | Required migration markers and RPCs, verified business policy, Phase 4 gate, private bill bucket, expected API privileges, and acceptance runner objects. |
| B — Booking workflow verification | Customer, zero-advance booking, advance booking, persisted bookings and the advance movement. |
| C — Staff wage workflow verification | Outside Vanta event and worker assignment, incurred wage, partial payment and full settlement. |
| D — Finance workflow verification | Expense, supplier credit, partial/full settlement, idempotent retry, owner movements, transfer, reconciliation and reversal. |
| E — Owner approval | Explicit active Super Admin acknowledgement at AAL2 for a fully passing run. |
| F — Production activation | Separate explicit acknowledgement; audited owner-only RPC enables the Phase 5 gate. |
| G — Post-activation verification | Hosted readiness, gate, bucket and expense form availability are verified. |

## Exact hosted execution order

1. Run `supabase/manual/phase5_acceptance_preflight.sql` in the selected project's Supabase SQL Editor. Confirm the reported Phase 4 gate is true and Phase 5 gate is false. Resolve any missing prerequisite before proceeding.
2. Review and run `supabase/migrations/20261228002400_024_phase5_acceptance_workflow.sql` once in SQL Editor. It refuses to overwrite an existing acceptance workflow and does not enable the Phase 5 gate.
3. Run `supabase/manual/phase5_acceptance_tests.sql` to confirm the RPC surface and read the owner execution note.
4. Sign in as the active Super Admin, complete MFA to AAL2, and open `/settings/system`. Choose **Run synthetic acceptance tests**.
5. Run `supabase/manual/phase5_acceptance_verification.sql`. All four test stages and rollback must pass. If one fails, resolve that failure and rerun the tests. Do not approve a failed run.
6. On `/settings/system`, review the results, tick the owner approval acknowledgement and choose **Approve acceptance**.
7. Tick the separate production activation acknowledgement and choose **Activate Phase 5 posting**. This is the only step that changes the live posting gate; its actor and result are written to `audit_logs`.
8. Run `supabase/manual/phase5_post_activation_checks.sql`; then choose **Verify post-activation readiness** in `/settings/system`.
9. Open `/finance/expenses/new` and confirm that the expense form reports posting available. Do not submit a real expense merely to verify the screen.

The test, approval, activation and post-activation calls must run through the authenticated application. Supabase SQL Editor does not carry the signed-in owner JWT and AAL2 claim; these scripts do not impersonate a user or set JWT claims. The SQL Editor test/approval/activation scripts are read-only.

The previous `supabase/manual/enable_phase5_posting_after_owner_verification.sql` is now a read-only deprecation notice and status query. Never set an owner-check flag or update the gate manually.

### Other Phase 5 checks

This runner also checks quick and detailed expense creation, exact item totals, zero initial payment, and duplicate payment-reference rejection. It does not simulate two concurrent authenticated PostgreSQL sessions, validate browser bill upload/signature handling, or verify cross-month report presentation. Existing unit fixtures cover exact shared-cost allocation (`₹1,001` to `₹333.67` / `₹667.33`) and cross-month calculations; these are not hosted acceptance evidence. Keep those additional authenticated/reporting and attachment checks in the Phase 5 release checklist. The owner activation RPC intentionally gates on the explicit database business-function suite above; it does not claim those separate UI, multi-session or backup checks have passed.

## Verification status

### Owner-reported failure and time repair (28-12-2026)

Owner run `7013b8a5-083b-4eae-a607-82c74a563e07` reported structural verification and rollback passed, booking acceptance failed, and wages/finance did not run. The booking call supplied PostgreSQL `CURRENT_TIME` (`time with time zone`) to an RPC declared with `time without time zone`. This does not indicate that the booking RPC is missing: the structural signature check passed.

Forward migration `20261228002500_025_fix_phase5_acceptance_time.sql` replaces only the acceptance runner. All its date/time inputs now derive from one transaction-start instant in Asia/Kolkata, with explicitly typed `date` and `time without time zone` variables. The repair keeps the owner/MFA guard, rollback assertions, existing failed-run evidence, and disabled posting gate. Migration 024 remains unchanged. The repair checks the installed runner's source against the expected migration-024 body and aborts on drift; do not bypass this check if it fails.

For the already-installed workflow:

1. Review and apply `supabase/manual/repair_phase5_acceptance_time.sql` in the existing project's SQL Editor after authorizing the hosted repair. This is the SQL Editor copy of migration 025; run one copy only, and do not rerun migration 024.
2. Run `supabase/manual/verify_phase5_acceptance_time.sql`. Repair/typed-time/IST/guard flags should be true, anonymous execution false, and Phase 5 posting still false. The prior failed run remains visible until rerun.
3. Optionally run `supabase/tests/phase5_acceptance_time.sql`; it checks types, IST date rollover and RPC signature resolution using PREPARE without executing financial functions.
4. Reload `/settings/system` with owner MFA and choose **Run synthetic acceptance tests** again. Approve/activate only if all stages and rollback pass. The repair itself does not certify acceptance or authorize activation.

The source repair and SQL regression checks are prepared locally. This workspace has not applied migration 025 or rerun hosted acceptance. The owner-reported failure is the latest runtime evidence.

The owner previously supplied structural checks showing Phase 4 enabled, Phase 5 disabled, the Phase 5 base schema present, expected six privilege checks false, and the Phase 4 columns present. The owner now reports an executed migration-024 acceptance run with structural and rollback checks passed and booking acceptance failed as detailed above. This workspace did not execute hosted SQL. Owner approval, production activation and post-activation form availability remain unverified.
