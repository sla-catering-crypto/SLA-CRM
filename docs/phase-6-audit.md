# Phase 6 — Integration Audit and Production Readiness

## Status

**BLOCKED.** Phase 6 local audit work is in progress. Release 1.0 is not ready for owner acceptance because the hosted finance gate is closed, authenticated synthetic workflows have not run in an isolated project, and database plus private-file restoration has not been rehearsed.

## Scope and evidence

- Reviewed the project instructions, Development Plan revision 1.2, architecture, database, security, finance, testing, progress, known issues, and Phase 3–5 acceptance material.
- Reviewed migrations 011–015, the Phase 5 SQL verifier, booking and finance RPCs, server actions, dashboard/read models, storage routes, backup scripts, and CI configuration.
- The owner supplied prior Supabase SQL Editor results reporting migration markers 011–015, their counted objects, expected RPC grants, RLS/policies, private storage, and constraints present. Those are owner-provided structural results, not results freshly obtained by this workspace.
- No hosted SQL was run and no hosted records, migration markers, gates, or Storage objects were changed in this audit.
- Local checks are recorded below after the current source changes. A local calculation test does not substitute for database transaction or owner workflow testing.

## Findings fixed locally

- Added a Phase 6 exact-decimal integrated scenario fixture covering regular booking and Outside Vanta totals, collections, supplier/staff payables, operating result, and cash/bank closing funds.
- Removed two unreferenced Phase 1 demo/placeholder modules and an unused synthetic identity constant.
- Removed the real owner UUID from anonymous route E2E cases; those cases now use synthetic UUIDs.
- Added safe security response headers in Next.js configuration and `no-store`/no-referrer headers to private bill redirects.
- MFA enrollment and verification now catch request failures and always clear their busy state.
- Added workspace, root and global Carbon error boundaries with a sanitized retry message, plus a custom not-found page.
- Owner movement, transfer, reconciliation, supplier payment/status, payment-account, and policy actions now show a sanitized retry/check-history message on thrown network failures. Financial request keys remain stable after an uncertain response where the existing form uses an idempotency key.
- Dashboard financial matching now groups movements by booking rather than rescanning the complete movement list for every booking. Wage/Outside Vanta reads no longer silently stop at fixed 1,000/2,000/5,000 row caps and wage lookups use maps.
- Anonymous CI now includes the integration test command. Owner-state E2E suites require explicit `SLA_E2E_ISOLATED=1` as well as the ignored owner state file.

## Hosted database

Read-only inventory and parity scripts are prepared at [phase_6_database_audit.sql](../supabase/manual/phase_6_database_audit.sql) and [phase_6_database_verify.sql](../supabase/manual/phase_6_database_verify.sql). They report migration markers against expected relations and RPCs, function permissions, RLS/direct grants, policies, private buckets, policy presence, and gate values. They do not repair markers or mutate data.

The owner supplied previous structural evidence for markers 011–015 and the expected high-level object counts. The owner has now also supplied the gate query output from both Phase 6 SQL scripts: `phase4_financial_posting` is `true` (updated at 2026-12-27 02:19:06.24945+00) and `phase5_financial_posting` is `false` (updated at 2026-12-27 04:08:56.161774+00); both queries agree. These are raw gate-row values, not proof that Phase 3.14 or Phase 4 owner workflows passed. RPC signatures and runtime validation, policy activation, RLS behavior for multiple identities, private file access, and Phase 3.14 end-to-end booking confirmation remain unverified here.

## Business workflows

No authenticated browser session tied to an isolated authorized Supabase project is available. Do not run the owner workflows against production data. Workflows A–G in [user-acceptance-testing.md](user-acceptance-testing.md) remain blocked. The Phase 5 posting gate remains false according to the owner’s latest supplied output, so finance mutations are expected to reject at the database boundary.

## Financial scenario

The independent calculation fixture is in `tests/unit/finance.test.ts`. It asserts:

| Measure | Expected |
|---|---:|
| Regular booking | ₹100,000.00 |
| Regular booking balance after ₹20,000 advance and ₹70,000 final payment | ₹10,000.00 due |
| Outside Vanta booking and payment | ₹20,000.00; zero due |
| Total collections | ₹110,000.00 |
| Incurred expenses | ₹55,000.00 |
| Supplier payable | ₹10,000.00 |
| Staff wage payable | ₹5,000.00 |
| Operating result, before any unprovided allocations | ₹65,000.00 |
| Closing cash | ₹20,000.00 |
| Closing bank | ₹105,000.00 |
| Consolidated closing funds | ₹125,000.00 |

These are local arithmetic assertions only. No hosted result or live ledger balance was compared. Revenue recognition and allocation remain subject to the approved business rules in `docs/financial-rules.md`.

## Security, performance, backup, and UI

- Local source checks found no browser service-role key or tracked `.env.local`. The publishable Supabase key is the only app-side Supabase key in the documented configuration.
- The owner-provided structural output reported anonymous reads and direct authenticated writes denied for selected sensitive tables, with expected authenticated RPC access. It is not an independent non-owner isolation test.
- Public signup, Dashboard MFA/password policy, Auth rate limits, Vercel spend alerts, production domain callbacks, and monitored error reporting require owner Dashboard/hosting access and remain unverified.
- Global security headers are now configured. A Content Security Policy has not been added because Carbon/Next asset behavior needs deployment verification first.
- Dashboard still reads full historical ledgers for some derived totals; large-history performance needs database aggregation and measured staging data. No Lighthouse or field performance measurements were made.
- The repository contains encrypted database/private-object backup tooling and a disabled scheduled workflow. No successful scheduled backup, failure alert drill, independent destination proof, or isolated restoration result is available. See `docs/backup-recovery-test.md`.
- Current authenticated layout, both themes, and current first-release workflows were not measured at all required viewport sizes. Old Phase 1 screenshots and demonstration assertions are not current release evidence.

## Automated results

See `docs/release-v1.0.md` for the actual current run counts. Browser workflow, hosted integration, backup restoration, accessibility, and performance outcomes are marked unavailable or blocked rather than inferred from source.

## Release blockers

1. Obtain an isolated hosted test project or owner-authorized non-production tenant and MFA-complete synthetic owner fixture.
2. Run Phase 3.14 zero-advance and payment-enabled booking tests, including refresh persistence, before evaluating the Phase 4/5 posting gates.
3. Complete synthetic workflows A–G, including non-owner isolation and idempotency/concurrency checks.
4. Complete an actual isolated database and object restore, compare counts/hashes, test RLS, and document recovery time.
5. Confirm Dashboard security settings, callbacks, rate limits, monitoring and spend alerts.
6. Measure current responsive accessibility and performance targets using the isolated environment.
7. Resolve the documented session revenue allocation policy before treating finance results as final.

## Recommended next action

Run the two read-only SQL files in the Supabase SQL Editor and preserve the outputs. Then prepare an isolated non-production Supabase project/environment and synthetic owner MFA fixture for the blocked workflow and restore tests. Keep the production posting gate closed until those checks and the owner’s acceptance pass.
