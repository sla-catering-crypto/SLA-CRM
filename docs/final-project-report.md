# SLA_CRM Phase 10 final development report

## Status and recommendation

**Phase 10: Partial. Production deployment: not recommended.** The owner reports hosted marker 021 present. An earlier verifier result showed core Phase 10 objects absent, while the latest diagnostic query resolves the expected public tables and RPC signatures. Full same-session verification of object shapes, RLS, policies, grants and triggers is still missing. Phase 8 budget RPC execution remains unverified, Phase 9 role acceptance is incomplete, Phase 5 financial posting is reported disabled, and no hosted financial fixtures or full restore rehearsal have passed.

No hosted SQL, production records, posting gate, Auth settings, Storage objects or deployment were changed in this work.

## Phase 0–10 completion matrix

| Phase | Status | Verified evidence / remaining gate |
|---|---|---|
| 0 | COMPLETED | Repository foundation, pinned stack, initial lint/typecheck/unit/build and public route checks were recorded in the progress history. |
| 1 | COMPLETED | Carbon foundation, responsive shell, themes and safe-draft work have prior Chromium/Firefox viewport evidence in `docs/progress.md`. Full assistive-technology conformance remains unverified. |
| 2 | IN_PROGRESS | Cloud-only Supabase client, Auth/MFA paths and security/migration preparation exist. Dashboard signup settings, hosted policy isolation, backup operation and recovery remain unverified. |
| 3 | IN_PROGRESS | Customer, booking, session, policy, payment and document workflows exist locally. Hosted owner booking confirmation, payment acceptance and RLS remain unverified. |
| 4 | IN_PROGRESS | Outside Vanta and wage workflows exist locally; owner reports marker 014, structural objects and a true Phase 4 gate. Hosted synthetic owner workflows and complete Phase 3.14 acceptance remain unverified. |
| 5 | IN_PROGRESS | Finance, expense, supplier, movement and reconciliation workflows exist locally. Owner last reported Phase 5 gate disabled; do not post transactions until owner acceptance and hosted gate review. |
| 6 | BLOCKED | Local audit and test infrastructure exist, but authenticated role workflows and database-plus-private-object restoration have not passed. |
| 7 | IN_PROGRESS | Calendar, PDF documents, reports, CSV/PDF exports and WhatsApp review flow exist locally. Hosted document storage/RLS and authenticated report acceptance remain unverified. |
| 8 | IN_PROGRESS | PWA, notification and budget code exists. Owner earlier reported budget RPC SQLSTATE `42702` and worker 404; successful budget retrieval and deployed 2xx delivery have not been supplied. |
| 9 | IN_PROGRESS | User/role screens and migration 018 exist locally; owner supplied structural marker/RPC outputs. Invitation lifecycle, role-specific denial and authenticated staff/accountant acceptance remain unverified. |
| 10 | IN_PROGRESS | Local close/reopen, allocation, quotation sequencing, XLSX, customer restore, owner movement analytics and admin screens are implemented/prepared. Hosted migration, imports, report attribution, advanced document handling, full role tests and recovery drill remain. |

## Implemented modules

The repository contains local modules for the dashboard/workspace shell, customers, bookings and meal sessions, Outside Vanta and staff wages, financial accounts and transactions, expenses and suppliers, policy/payment accounts, budgets, documents, reports/exports, notifications/PWA, profiles/roles, settings/audit, recovery, and system/period administration. Presence of a module is not a hosted or production acceptance result.

## Phase 10 work completed locally

- **10.1–10.2 Financial close and period locks:** prepared owner/AAL2 RPCs, immutable close/reopen events, reconciliation snapshot validation inside PostgreSQL, a shared advisory lock with reconciliation writes, and closed-date triggers for expenses, movements, meal sessions, bookings and reconciliations.
- **10.3 Multi-booking allocation:** added a Carbon page and exact-decimal owner action. The proposed SQL stores positive owner-entered allocation rows whose sum equals the source bill and retains revisions. These rows do not yet feed event-profitability reports.
- **10.4 Quotation revisions:** prepared row-locked revision sequencing in the existing document issue RPC; no hosted version/PDF fixture has run.
- **10.5 Document management:** retained the existing private immutable PDF flows. Office-document validation and broader lifecycle handling are not complete.
- **10.6 Excel exports:** added a private owner-authenticated XLSX export route and generated styled workbook parts, frozen header, filter, bounded widths and formula-safe inline text. INR values remain exact text cells to avoid spreadsheet precision loss.
- **10.7 Imports:** controlled CSV/XLSX import and preview/approval flows are not implemented.
- **10.8 Recovery:** added an owner-only archived-customer list and restore action. SQL migration 021 must be reviewed and hosted before restore can work.
- **10.9–10.10 Analytics:** existing financial reports remain provisional where session allocation decisions are unresolved. Added owner contribution/withdrawal range and monthly summaries behind an owner/AAL2 RPC.
- **10.11 Administration:** added an owner-only system information/readiness page without exposing secret values.
- **10.12 Recovery drill:** blocked on an isolated restore target, credentials and private-object backup evidence.
- **10.13–10.18:** updated access checks for new routes, improved mobile allocation layout, added exact-money tests, generated the SQL preflight/install/verify scripts and final operations documentation. Complete authenticated audit, performance benchmark, full responsive matrix and final owner acceptance remain incomplete.

## Bugs identified and fixed

- A synchronous helper exported from a file marked `"use server"` stopped the production build. It was moved to a plain model module; the final build passes.
- The period-close RPC originally accepted a client-supplied reconciliation snapshot as authoritative. It now reads active accounts and month-end reconciliation rows in PostgreSQL, compares the exact snapshot, and uses a shared advisory lock with reconciliation writes.
- The allocation RPC duplicate-booking check used an ambiguous JSONB array alias. It now names the JSONB value column explicitly.
- A client component called its Server Action outside a React transition. It now invokes the action inside `startTransition`, following the installed Next.js 16.5.3 guidance.
- The initial public recovery E2E failure did not recur. The final suite passed 14/14 in Chromium and Firefox.

These local fixes do not establish that migration 021 parses or works on the hosted database. The earlier hosted budget RPC ambiguity (`42702` for `allocated`) has not been confirmed fixed, and worker HTTP 404 responses remain consistent with the owner's report that the project had not been deployed.

## Database and hosted Supabase status

- New migration: `supabase/migrations/20261227002100_021_phase10_financial_controls_and_recovery.sql`.
- SQL Editor scripts: `supabase/manual/preflight_phase10.sql`, `supabase/manual/install_phase10.sql`, and `supabase/manual/verify_phase10.sql`.
- The installer is intended to run once. It refuses missing migration markers and partial Phase 10 object shapes; it writes marker 021 last, preserves existing rows, does not disable RLS, does not change posting gates, and requests a PostgREST schema reload.
- The install script is a byte-identical copy of migration 021. Run a read-only preflight, review actual hosted objects and backup status, execute once only after authorized review, then run the verifier.
- This workspace had no authenticated Supabase CLI/catalog connection and did not run PostgreSQL. Owner-provided output shows marker 021 present; a later diagnostic query resolves the expected public tables and RPC signatures. The earlier absent-object result conflicts with that output. SQL parsing, exact shapes, grants, RLS policies and triggers are **not verified**.
- Migration 021 requires markers 015–020 and 018; the owner supplied those marker rows. A successful Phase 8 budget RPC result is still unreported. Do not rerun the installer or edit marker 021. Run the new read-only marker-mismatch diagnostic and prepare a repair only after reviewing its outputs.
- The last owner-provided Phase 5 gate output showed `phase5_financial_posting=false`. The Phase 10 write RPCs retain that gate check and therefore remain unavailable while it is false.

## Financial accuracy and security

- Local monetary calculations use `decimal.js`; database designs use PostgreSQL `NUMERIC(16,2)`. New allocation tests verify `0.10 + 0.20 = 0.30` without binary floating-point arithmetic.
- Period close rechecks every active account's exact month-end reconciliation in the database and stores the authoritative snapshot. A trigger and shared advisory lock prevent a reconciliation update from racing the close.
- Allocation submissions verify the source expense, owner/AAL2 identity, distinct booking IDs, positive exact paise amounts, open incurred month, total equality, and Phase 5 gate. Source expense and ledger history are not rewritten.
- Existing booking revenue/cash, expense/cash, supplier/staff balances and owner movements remain distinct. Shared booking revenue allocation, GST behavior and other recorded business-policy gates remain unresolved and must stay visibly provisional.
- Local security review finds no design that disables RLS or exposes a service-role key. Hosted direct-grant, RLS, role, MFA and Storage isolation tests have not been executed.

## Automated test results

The final local checks after Phase 10 feature edits are recorded in [`final-testing-report.md`](./final-testing-report.md):

- lint: passed
- typecheck: passed
- unit tests: 93 passed, 31 skipped
- integration: command passed, 31 hosted tests skipped
- Playwright: 14/14 public Chromium/Firefox cases passed
- production build: passed

These are local code checks. They do not verify authenticated financial behavior or hosted database objects.

## Responsive, PWA and notifications

Public sign-in/recovery passed at 360, 390, 768, 1366 and 1920 pixel widths in both Carbon themes. Anonymous route guards include the new Phase 10 pages. The new authenticated allocation, period, recovery and system pages did not complete the full required viewport/theme/accessibility matrix. PWA public manifest, offline shell and static-cache tests passed; physical install and real push delivery did not. Owner reports included Edge worker HTTP 404 responses before deployment; no successful live notification delivery was verified.

## Backups and restoration

Encrypted DB and private-object archive tooling and runbooks exist. No scheduled backup, failure alert drill, isolated PostgreSQL restore, private-object restore, object hash comparison, RPO/RTO measurement or owner approval record is available. Backups do not include the private Storage object payloads in the database dump. Phase 10 recovery acceptance is blocked.

## Remaining work and manual configuration

1. Run the complete Phase 10 verifier and all diagnostic queries in one Supabase project/session; resolve any confirmed mismatch with a reviewed repair. Verify Phase 8 budget RPC object parity and obtain a successful authorized budget summary call. Deploy and test the notification worker URL/secret separately.
2. Complete Phase 9 owner, Admin, Accountant and Staff invitation, authorization, RLS, deactivation and session acceptance using isolated identities.
3. Run the Phase 10 preflight. Review marker 020, migration dependencies and all hosted object shapes, then take verified DB and private-object backups.
4. Review and authorize migration 021; run it once in the existing Supabase project's SQL Editor; run the verifier and report actual output.
5. With an owner MFA fixture and only synthetic records, test month close/reopen, exact cross-booking allocations, quotation revisions, customer restore and role denials. Keep Phase 5 gate unchanged until acceptance passes.
6. Integrate cross-booking allocations into approved report calculations; implement controlled CSV/XLSX imports and advanced office-file handling.
7. Perform Excel app-open/large-file checks, authenticated responsive/theme/accessibility and permission matrices, full finance fixtures, representative performance profile and database/private-object restoration rehearsal.
8. Configure and verify Dashboard Auth settings, SMTP/MFA, redirects, Edge worker and Vault schedule, independent backup destinations/alerts, Vercel secret environment, domain/TLS/monitoring and rollback plan.

## Remaining bugs and missing features

- The hosted monthly budget summary's last reported error was an ambiguous `allocated` column. Marker-020 and a successful live call must be verified.
- The notification worker was not deployed when the owner saw HTTP 404, so successful scheduled delivery is still absent.
- Controlled CSV/XLSX imports and advanced office-file validation are not implemented.
- Multi-booking allocation totals do not feed event-profitability or monthly report calculations.
- Other work remains gated or incomplete: hosted migration 021, Phase 9 role enforcement/acceptance, Phase 5 financial posting acceptance, authenticated report/export tests, and database/private-object restore verification.

## Production recommendation

**Do not deploy or enable financial posting yet.** The local build and public tests pass, but production readiness is blocked by unverified hosted migrations, unresolved Phase 8 budget behavior, incomplete role acceptance, disabled Phase 5 posting, missing import/report integration, absent authenticated acceptance fixtures and no successful backup restoration rehearsal. Deployment still requires explicit owner authorization.
