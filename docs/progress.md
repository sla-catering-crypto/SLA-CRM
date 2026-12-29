# SLA_CRM Progress

## Current phase

Phase 13 defensive security audit is IN_PROGRESS. Local hardening and public regression checks pass. Owner-supplied output confirms markers 026–028, repaired Recycle Bin RPC ordering, a recent-TOTP/AAL2 helper with safe grants, and the enabled audit trigger. The synthetic list/delete workflow, broader role tests, backup restoration and production checks remain pending. The earlier Phase 12.2 acceptance run `7013b8a5-083b-4eae-a607-82c74a563e07` failed booking acceptance because `CURRENT_TIME` is `timetz`, while the RPC accepts `time`; forward repair 025 remains prepared locally and Phase 5 stays disabled.

## Phase tracker

| Phase | Status | Progress | Tests | Remaining Work |
|---|---|---:|---|---|
| 0 | COMPLETED | 100% | Revalidated 26-12-2026: frozen install, lint, typecheck, 7 unit tests, production build and production audit passed. Chromium public-route E2E passed 3/3 with local placeholders; Firefox unavailable and no hosted credentials used. | None for Phase 0. |
| 1 | COMPLETED | 100% | Lint, typecheck, 7 unit tests, 9 Chromium E2E tests, 7 viewport widths in both themes, screenshot capture and production build passed. Integration suite has no cases yet. | Owner review; Phase 2 has not started. |
| 1.10 | COMPLETED | 100% | Full E2E: 157 passed, 1 screenshot-only skip in Firefox; actual Chromium 200% zoom test passed separately. 11 sizes × 2 themes × 6 routes in both browsers. Lint, typecheck, 7 unit tests and production build passed. | Assistive-technology review remains a release check. |
| 2 | IN_PROGRESS | 65% implementation; hosted verification pending | Locally prepared. Operator reports SQL install ran; migration history and owner bootstrap are unverified. Latest read-only Auth settings report signup enabled. Hosted tests skipped. | Verify installed versions and hosted policies; verify owner profile/MFA; disable signup; complete recovery, backup, alert and restore checks. |
| 3 | IN_PROGRESS | Phase 3.13 locally implemented; hosted acceptance pending | TypeScript, ESLint, 27 unit tests, production build and six public Chromium/Firefox E2E cases pass. Twenty-one hosted RLS/payment tests are skipped. | Inspect hosted migration history and preflight; install only after schema review/authorization; verify owner policy/RLS/accounts/payments and capture owner screenshots. Keep session allocation gate. |
| 4 | BLOCKED | Local routes/schema/RPCs implemented; owner reports hosted marker 014 and core objects present; latest Phase 5 verifier summary reports the Phase 4 gate row true | Prior local checks passed; hosted RLS and owner acceptance evidence remain pending | Confirm Phase 3.14 booking acceptance and Phase 4 owner evidence; review full hosted verifier outputs and RLS/grants. |
| 5 | BLOCKED | Owner reports Phase 4 gate true and Phase 5 false; migration-024 acceptance ran, passing structural/rollback checks but failing the booking call's time type. | Owner run 7013b8a5-083b-4eae-a607-82c74a563e07; new local regression suite: 112 passed, 31 hosted skipped. | Review/apply forward repair 025, rerun owner/AAL2 acceptance, then approve/activate only after passing results. |
| 6 | BLOCKED | Local audit fixes and read-only diagnostic scripts prepared; hosted workflows and recovery not verified | See `docs/release-v1.0.md`; hosted tests and restoration blocked | Run read-only SQL checks, then isolated synthetic owner/non-owner workflows and full DB/object restore rehearsal. |
| 7 | IN_PROGRESS | Local implementation and checks complete; hosted and authenticated UI acceptance pending | Lint, TypeScript, 67 unit tests, 8 public Chromium/Firefox E2E tests, and production build pass. 21 hosted integration tests skipped. Synthetic quotation, confirmation and receipt PDFs rendered and visually reviewed. | Review/apply migration 016 with owner authorization; verify hosted owner/RLS/storage workflows, report reconciliation and owner-authenticated responsive screenshots. |
| 8 | IN_PROGRESS | Owner now reports markers 017–020/RLS and Cron schedule; budget summary RPC previously failed with SQLSTATE 42702 and successful later execution is unreported; Edge endpoint returned 404 | The owner supplied marker 020, but no successful budget-summary call has been reported. | Verify the corrected RPC with an owner session; deploy/redeploy worker and confirm 2xx calls; then verify owner budgets, schedule suppression, push, responsive matrix, and remaining refund/backup-monitor gaps. |
| 9 | IN_PROGRESS | Local identity, invitation, role registry, overrides, staff links, user-management routes, and scoped dashboard foundations prepared; owner supplied marker 018, policy, and RPC results; full role acceptance remains pending | Lint, TypeScript, production build, 90 unit tests, and 14 public Chromium/Firefox E2E tests pass. 31 hosted integration tests are skipped. Owner-reported SQL output shows marker 018, expected Admin/Accountant read policies, and all 11 corrected owner-checked financial RPCs; controlled role identities have not been tested. | Review the complete verifier output; test invitations and each role/RLS denial; migrate legacy mutations, exports, notifications and session controls to effective permissions; complete authenticated responsive and regression matrices. See `docs/phase-9-acceptance.md`. |
| 10 | IN_PROGRESS | Owner reports marker 021 present. An earlier verifier said core objects were absent; the latest diagnostic resolves all expected public table/RPC names. Full RLS/grant/policy/trigger verification remains pending. | Final local run: lint/typecheck/build passed; 93 unit tests passed; 31 hosted integration tests skipped; 14/14 public Chromium/Firefox E2E passed. | Resolve conflicting hosted outputs with a same-session full verifier; complete imports, allocation report integration, hosted role/finance acceptance, backup restoration and full responsive matrix. |
| 11 | IN_PROGRESS | Runtime instrumentation, Carbon/Turbopack compatibility, bounded finance list reads and a 12-month report-series loader are implemented locally. Owner-supplied hosted output verifies markers 022/023, summary RPC grants/MFA guard, and all three indexes valid/ready. | Lint, typecheck and production build passed; 107 unit tests passed and 31 hosted tests skipped; 14 public Chromium/Firefox tests passed with 2 owner-only skips. Seven production samples per route were recorded; all protected routes redirected to login. | Verify authenticated financial list/report behavior and RPC parity with an isolated MFA owner fixture; capture authenticated database timings, full query plans and region data. |
| 12 | IN_PROGRESS | UI architecture and Phase 12.4 record controls implemented locally; hosted and protected acceptance pending. | TypeScript, ESLint, production build passed; 116 unit tests passed, 31 hosted cases skipped; public Playwright 158 passed/6 owner-only skipped; responsive UI audit 238 full-suite plus 4 targeted record-action checks passed. | Owner review and apply migration 026; verify isolated lifecycle, MFA, RLS, financial parity, storage, role visibility and protected viewport/theme workflows. |
| 13 | IN_PROGRESS | Inventory, fail-closed workspace authorization, nonce CSP, request-origin/body limits, generic push copy and all-private-bucket backup coverage implemented locally. Owner-supplied structural output confirms markers 026–028, repaired function sources/grants, and immutable audit trigger. | Latest local: TypeScript, ESLint, 128 unit tests passed/31 hosted skipped, 160 public E2E passed/6 owner-only skipped, production build and dependency audit passed. Pre/post local production profile recorded separately. | Verify synthetic Recycle Bin list/delete behavior; role/session isolation, external secret scan, backup alert and database-plus-private-object restore remain unverified. |

## Phase 12.2 acceptance dependency repair

| Item | Status | Evidence / remaining work |
|---|---|---|
| Migration 024 rollback runner and status records | IMPLEMENTED | Owner supplied hosted run evidence with structural/rollback checks passed. Forward repair 025 is prepared for the time type defect; no hosted SQL was executed here. |
| Booking and wage synthetic workflow | BLOCKED | Booking failed on timetz versus time; wages were not run. Repair 025 uses a typed IST clock throughout; a new hosted run is required. |
| Finance synthetic workflow | IMPLEMENTED LOCALLY | Tests expense, supplier credit and settlement, idempotency, owner movements, transfer, reconciliation and reversal inside rollback. Hosted execution pending. |
| Owner approval and activation | IMPLEMENTED LOCALLY | Separate AAL2 owner RPCs, explicit UI acknowledgements and audit entries. No hosted gate was changed. |
| Post-activation expense form | IN_PROGRESS | UI shows hosted readiness and verification controls. Requires successful hosted test, owner approval, activation, then manual form check. |

## Phase 12.4 Super Admin record management

| Area | Status | Local implementation and verification |
|---|---|---|
| Owner-only permissions and audit | IMPLEMENTED | Nine Phase 12.4 permission codes are owner-only; role override tests deny grants to Admin, Accountant and Staff. Migration protects audit history from update/delete and guards both booking and finance reversal RPCs. |
| Record lifecycle and Recycle Bin | IMPLEMENTED | Migration 026 adds owner-only lifecycle preview, single/bulk actions, dependency checks, restore, and draft-only permanent deletion. Customer archive columns stay synchronized with legacy recovery. UI integration covers customers, bookings/Outside Vanta, sessions, staff assignments, suppliers, expenses/bills, documents and budget drafts. |
| Attachment and financial handling | IMPLEMENTED LOCALLY | Attachment history and storage objects are retained; replacement is permission checked and audited. Removal marks missing-bill state when the last active bill is hidden. Both financial reversal RPCs retain linked/idempotent behavior and require `financial.reverse`. |
| Hosted database and real record workflows | BLOCKED | Migration and read-only preflight/verification are prepared locally. They have not been applied or run against Supabase Cloud. Owner MFA and isolated synthetic data are unavailable, so archive/restore/delete, RLS, concurrent posting, financial report parity and storage cleanup are unverified. |
| Automated local checks | VERIFIED | TypeScript and ESLint passed; 116 unit tests passed with 31 hosted cases skipped; public Playwright 158 passed with 6 owner-only skips; 238 responsive component checks and 4 targeted record-action checks passed; production build passed. |

See `docs/phase-12.4-acceptance.md` for the module inventory, retained data rules, verification boundary, and owner test sequence.

## Phase 10 subphase tracker

| Subphase | Status | Evidence / remaining work |
|---|---|---|
| 10.1 Monthly financial closing | PARTIAL | Month close RPC/UI and zero-difference account reconciliation guard prepared locally; hosted migration and synthetic close not run. |
| 10.2 Period locking and reopening | PARTIAL | Append-only close/reopen events, MFA checks and date-based database write guards prepared; no hosted mutation test. |
| 10.3 Multi-booking expense allocation | PARTIAL | Exact-sum owner UI, action and append-only schema/RPC prepared. Hosted use and financial report attribution remain unverified. |
| 10.4 Quotation revisions | PARTIAL | Migration changes quotation revision sequence and locks the booking row; hosted quote revision/PDF verification pending. |
| 10.5 Advanced document management | PARTIAL | Phase 7 immutable PDFs/private bucket exist; advanced office-file validation, uploads and lifecycle acceptance remain. |
| 10.6 Professional Excel exports | IMPLEMENTED LOCALLY | Owner-only XLSX download route, styled workbook, freeze header, autofilter, formula-safe text cells and exact INR text values. Build and public E2E pass; authenticated download and Excel app-open checks are pending. |
| 10.7 Controlled CSV/XLSX imports | NOT_STARTED | No validated preview, duplicate review, staging or permission-specific import workflow. |
| 10.8 Recycle bin and recovery | PARTIAL | Owner recycle-bin listing and restore action prepared; restore RPC waits for migration 021. Existing archived records remain intact. |
| 10.9 Advanced financial analytics | PARTIAL | Reports and charts exist; results remain provisional and shared-cost financial parity is not accepted. |
| 10.10 Owner movement analytics | PARTIAL | Owner-only date-range and monthly contribution/withdrawal analytics with exact text totals are implemented behind a Phase 10 RPC. Hosted parity and MFA denial checks are pending. |
| 10.11 Business administration/system information | PARTIAL | Owner-only runtime/readiness page added; hosted migration/backup information remains external or unavailable. |
| 10.12 Backup and recovery verification | BLOCKED | Existing encrypted archive verification is not a database/object restoration drill; no isolated target or restore evidence. |
| 10.13 Complete application audit | IN_PROGRESS | Route/feature audit has identified gaps; full control/permission and console-error matrix is not complete. |
| 10.14 Performance optimization | NOT_VERIFIED | Historical read-model scaling is known; no representative production data or benchmark evidence. |
| 10.15 Responsive UI refinement | PARTIAL | Existing Phase 1 matrix and new responsive Carbon patterns; new Phase 10 screens require a complete viewport/theme review. |
| 10.16 End-to-end acceptance | IN_PROGRESS | Latest public regression passes 14/14 across Chromium and Firefox, including new anonymous route guards. Finance/role/authenticated tests remain blocked by unavailable hosted fixtures. |
| 10.17 Final quality verification | IN_PROGRESS | Lint, typecheck and production build pass; 93 unit tests pass, all 31 hosted integration tests skip, and 14 public browser tests pass. Full authenticated and hosted acceptance remains. |
| 10.18 Complete documentation | IMPLEMENTED | Final project, database installation, financial verification, security audit, testing, deployment, user and administrator documents are present. Add hosted outputs and restoration evidence after owner review. |

## Phase 11 subphase tracker

| Subphase | Status | Evidence / remaining work |
|---|---|---|
| 11.1 Baseline profiling | PARTIAL | Local production profile recorded 2026-12-28 with seven samples for 18 routes, including transactions and accounts. `docs/performance-baseline.md` records timings and all protected redirects. Carbon CSS remains 14.6% below the earliest baseline; authenticated page/data timing is unavailable. |
| 11.2 Authentication | IMPLEMENTED LOCALLY | The proxy uses signature-verified `getClaims()` for cookie refresh. Protected server and sensitive upload checks retain fresh `getUser()` calls for Auth-side revocation; React `cache()` deduplicates matching checks within one request. Hosted comparison and revocation tests remain. |
| 11.3 Database request optimization | PARTIAL | Owner supplied hosted status confirms migration 023 and the owner/AAL2 RPC structure. The installed path is source-estimated at 6 requests versus the former 13 minimum; authenticated runtime count and financial parity remain unmeasured. |
| 11.4 PostgreSQL optimization | PARTIAL | Owner supplied catalog output shows all three migration 022 indexes valid and ready. One plan selected a sequential scan for the 290-row attachment table, which can be appropriate; usage and broader plans remain unverified. |
| 11.5 Dashboard | PARTIAL | Owner supplied status confirms the compact RPC exists with authenticated grant, anon denial, explicit MFA check and SECURITY DEFINER. Synthetic owner parity and app-level runtime remain outstanding. |
| 11.6 Next.js architecture | IMPLEMENTED LOCALLY | Protected shell remains shared; navigation links opt out of eager protected-route prefetch. No route data is made static. |
| 11.7 Caching | IMPLEMENTED LOCALLY | Request-scoped identity/permission reuse only. No sensitive cross-request cache or service-worker data changes. |
| 11.8 React rendering | NOT_VERIFIED | No authenticated React Profiler or large-data render sample is available; memoization was not added without measurements. |
| 11.9 Carbon bundles | PARTIAL | Carbon Charts CSS moved out of the root layout. Local login CSS transfer fell 14.9%; JavaScript transfer was effectively unchanged. Authenticated route chunk contribution remains unmeasured. |
| 11.10 Dynamic imports | PARTIAL | Existing Carbon chart and server-only PDF/XLSX boundaries were retained. Import wizard is not implemented and heavier route chunks need hosted/authenticated measurement. |
| 11.11 Tables and search | PARTIAL | Expense and transaction lists now use 25-row server pagination and SQL filters/search; account reconciliation history is capped to a 25-row server page. The monthly report chart reads a bounded 12-month period using exact Decimal totals. Other report datasets still read history; authenticated runtime/parity remains unverified. |
| 11.12 Regions and Vercel | BLOCKED | No Vercel deployment or Supabase project Dashboard region data is connected to this workspace. |
| 11.13 Assets and network | PARTIAL | No new image conversions or original bill-file changes. Browser static transfer measurements are local only. |
| 11.14 PWA | NOT_VERIFIED | Existing worker policy was not changed; installed/offline checks require a protected session and device/browser verification. |
| 11.15 Financial mutations | IMPLEMENTED LOCALLY | Financial writes and their transaction semantics were not modified. The read-only dashboard RPC leaves posting gates and mutation RPCs untouched. |
| 11.16 Targets | NOT_VERIFIED | Local unauthenticated route timings do not verify warm hosted module, financial submission, or Core Web Vitals targets. |
| 11.17 Regression | PARTIAL | Lint, typecheck and production build passed; 107 unit tests passed, 31 hosted-only tests skipped, and 14 public E2E tests passed with 2 owner-only skips. Authenticated financial acceptance remains blocked. |
| 11.18 Documentation | IMPLEMENTED LOCALLY | Baseline/final profiles now include the 18-route seven-sample run, finance pagination and monthly report changes, the development bundler comparison, and explicit auth limits. Hosted evidence and owner acceptance remain outstanding. |

## Completed tasks

- Read the source instructions and full Development Plan revision 1.2. Inspected the Phase 0 repository and retained its working implementation.
- Verified the pinned Next.js 16.5.3, React 19.3.1, pnpm 10.31.0 and Carbon stack compatibility. Checks use Node 24 LTS. The existing ESLint peer metadata warnings are tracked in the known issues register.
- Implemented Carbon Sass, Carbon 2x Grid, IBM Plex configuration, token-based styling and Gray 10, Gray 100 and system theme selection with pre-hydration initialization.
- Implemented the nested workspace routes, responsive Carbon application shell, active side navigation, keyboard-operable mobile drawer, breadcrumbs, shared page primitives, tables, search, notifications, confirmation modal, network state and loading/empty/error states.
- Implemented a synthetic dashboard with the requested summary and overview sections. Data is identified as demonstration data; the screen does not calculate or post financial values.
- Implemented the UI-only multi-session booking prototype with independent session fields, RHF/Zod validation, add/remove menu rows and confirmed session removal. No customer or booking writes occur.
- Implemented opt-in, development-only IndexedDB recovery for the synthetic identity. The exact allowlist contains meal type, date, start/end time and expected/billable plate counts, with debounce, 24-hour expiry, version validation, restore/discard, malformed-data handling and storage error feedback. Production persistence is disabled until authenticated identity isolation exists.
- Added Phase 1 unit and Chromium E2E coverage. Browser checks cover navigation, themes, booking interactions, draft behavior and no-overflow behavior at 360, 390, 768, 1024, 1366, 1440 and 1920 pixels in both themes.
- Updated architecture, decisions, design system, component library, draft recovery, testing, known issues and this progress tracker.
- Phase 1.10: separated desktop rail and compact drawer states, fixed content offsets and grid gutters, normalized Carbon token spacing, redesigned the synthetic dashboard and summary cards, improved responsive tables and booking form, and retained safe draft recovery.
- Phase 1.10: verified all six implemented routes at 11 requested sizes in both themes using Chromium and Firefox, including navigation, focus, filtering, mobile record details and 200% effective desktop reflow. A separate real Chromium 200% page-zoom test passed. Captured and visually inspected ten screenshots under `docs/screenshots/phase-1.10/`. Full E2E run passed 157 cases with one intentional Firefox screenshot skip.
- Phase 2: added official Supabase SSR/JS packages, owner Auth/MFA/recovery routes, active owner/AAL2 guard, identity-scoped safe drafts, and a guarded business settings update. Local typecheck, lint, 7 unit tests, 6 public browser tests, production build and high-severity audit pass. Hosted integration cases remain skipped until installation.
- Phase 2: prepared ten SQL migrations, consolidated installer, owner bootstrap, policy assertions, encrypted DB/object backup tooling, and a disabled GitHub Actions schedule with failure issue alert. No hosted change or backup was executed.
- Phase 3: implemented customer directory/forms/details, mobile normalization and suggestions, draft booking create/edit/detail/list, multi-session/menu management, overlap warnings, owner-only RPCs, numeric database snapshots, exact-decimal calculation fixtures and real authorized dashboard queries. No Phase 3 SQL or business records were applied to hosted Supabase.
- Phase 3: prepared migration 011, staged SQL Editor installers and read-only RLS assertions. The old 30.9 KB query ended at the Dashboard's reported ~28 KB EOF; the generator now emits two complete transactions under 20 KB and 12 KB, with the migration version recorded only by stage 2. PostgreSQL recomputes booking pre-tax totals; client-calculated totals are ignored.
- Booking customer lookup uses an owner-checked server action for name, mobile and customer-code search; customer-linked booking routes preserve the selected record beyond the initial search page.
- Phase 3.12: added immutable versioned business policy settings/history, Carbon confirmation UI, exact live booking totals, optional atomic advances, payments, customer credit, cancellation/refund, linked reversal and session completion RPCs. Confirmed percentage discounts apply to the full subtotal, including vehicle and additional charges, with half-up paise rounding.
- Phase 3.12: updated the dashboard to calculate collections, outstanding and customer credit from posted movement history. Earned revenue remains unavailable until the owner approves allocation of booking-level charges and discounts across completed sessions. Cancellation with a completed session and shared charge/discount is rejected until that allocation is known.
- Phase 3.12: prepared migration 012, read-only preflight/policy assertions and six SQL Editor installer parts. Migration stages have not been applied or executed against hosted Supabase.
- Phase 3.13: traced the immediate UI gate to `get_business_policy_status()`: confirmation and payment methods remain disabled unless a valid status reports `verified`; each method must also be permitted by the active policy. Anonymous hosted probes returned `PGRST202` for `get_business_policy_status`, `get_payment_accounts` and `confirm_booking_with_payment_details`, plus `PGRST205` for `business_policy_versions`. SQL Editor screenshots show no `business_policy_versions` policy and no `payment-artifacts` bucket. This confirms missing/unexposed Phase 3.13 and absent/incomplete Phase 3.12; marker and table-existence rows remain necessary before selecting installer stages.
- Phase 3.13: prepared migration 013 for policy status/initial installation, payment account management, protected bank details, one-time opening balances, UPI-to-Bank metadata, private artifact policies and atomic detail-aware confirmation/payment RPCs. No hosted SQL was run.
- Phase 3.13: implemented `/settings/payment-accounts`, active/default controls, masked bank list data, owner-only bank edit details, UPI configurations, and form-local errors. Booking form now has method-specific payment fields and quick account setup; proof and QR uploads use an owner/AAL2 route.
- Phase 3.13: added the one-ledger opening/UPI/bank reconciliation fixture; local exact-decimal test expects one Bank balance of 18,000. Added a seven-day orphan cleanup Edge Function, not deployed or scheduled.
- Phase 3.13: generated SQL Editor parts 7–9, bringing the Phase 3 staged installer to nine scripts. Added a read-only Phase 3.13 hosted preflight and updated architecture, database, security, payment, testing and completion documentation.
- Phase 3.13 checks: TypeScript and ESLint passed, 27 unit tests passed, 21 hosted tests skipped, six public Chromium/Firefox E2E cases passed and the Next.js production build passed. No authenticated owner flow, hosted posting test or requested payment-screen screenshot was completed.
- Phase 3.14: prepared `supabase/manual/repair_phase_3_14.sql`, eight SQL Editor sized parts, and read-only `supabase/manual/verify_phase_3_14.sql`. The repair is additive, preserves business records, validates the approved policy, restores missing RPCs/RLS/storage, requests a PostgREST schema reload, and does not change migration markers. Fixed the Phase 3.12 incomplete-draft PL/pgSQL validation guard after hosted parsing reported EOF, then regenerated the staged installer and repair parts. Added the missing revoke for the append-only trigger function after final permission checks detected inherited `PUBLIC EXECUTE`. No hosted SQL was run. Booking confirmation and Phase 4 remain blocked pending owner-authenticated hosted tests.
- Phase 4: prepared migration `20261226001400_014_phase4_outside_vanta_staff_wages.sql`, shared booking/staff RPCs, worker-day expense recognition, salary movement/payment metadata, idempotency, account-method checks, duplicate-reference protection, audit history, RLS, and a private posting gate initialized false. Generated three sequential SQL Editor parts plus read-only verification and a separate gated enable script. No hosted SQL was run and no migration marker is claimed installed.
- Hosted Phase 3.14 diagnostics reported section 7 requirements present for 011 (13/13), 012 (9/9), and 013 (11/11), with all three app markers absent. The owner ran the guarded reconciliation script, which recorded markers 011–013 at 2026-12-27 01:32:07 UTC after rechecking objects and direct access. Rerun the full verifier and complete authenticated owner policy and booking acceptance; Phase 4 posting remains blocked.
- The owner reports hosted Phase 4 marker 014, staff/expense/payment-detail tables, readiness/draft/confirmation/salary RPCs, and a disabled private posting gate. Focused privilege checks passed and all five staff/wage tables have authenticated SELECT-only `owner_read_*` policies using `private.active_owner()`. Runtime RLS denial tests and owner-authenticated Phase 3.14 booking tests remain pending.
- Phase 4: added Outside Vanta directory/new/edit/detail/staff-payment routes, sidebar navigation, Carbon event and staff summaries, search/date/status/payment filters, mobile-responsive table/card behavior, and internal versus customer financial separation. Regular booking forms and details now support daily workers; saved assignments are loaded before draft editing.
- Phase 4: added exact-decimal wage summaries, audited salary adjustment UI, incurred-work confirmation, full/partial payment dialog, private proof upload, ledger reversal and payment history. Draft assignments do not create expenses; wage and payment actions remain guarded by the database and app gate.
- Phase 4: local unit tests now include the 21,000 per-plate scenario, worker-day multi-session and multi-date totals, partial wage due, reversal, account balance, separate customer outstanding, and provisional contribution arithmetic. Full local test suite and SQL execution remain pending.
- Phase 4 local checks: ESLint, TypeScript, all 41 unit tests, the six public Chromium/Firefox E2E cases, and production build pass. The 21 hosted integration cases are skipped because no authenticated owner database session is available. The E2E run covers public routes and theme/form responsiveness, not authenticated Phase 4 screens.
- Booking confirmation follow-up: focused booking schema tests passed 7/7, TypeScript passed, and a public Chromium Playwright run passed 2/3. Its remaining failure is the existing theme assertion expecting `cds--g10` on `<html>`; this suite has no authenticated booking confirmation. No hosted booking was created. Added `supabase/tests/booking-confirmation-preflight.sql` for read-only migration, policy, RPC grant, RLS and account diagnostics.

## Phase 5 implementation record

- Implemented Finance dashboard/monthly summary, quick and detailed expense/item entry, optional initial payments, supplier directory/credit, private bill routes, session allocation, owner transactions, paired account transfers/reconciliation, outstanding balances, filtered transaction history, transaction details and linked reversals. The data model reuses `expenses` and `money_movements`.
- Added migration 015 with marker-last object/permission checks, a four-part SQL Editor installer, read-only `verify_phase5.sql`, and a gated enable script. Migration 015 reuses the Phase 4 `private.feature_gates` table and leaves `phase5_financial_posting` false. Owner-reported first attempts found a duplicate gate-table creation in part 01 and a PL/pgSQL parser error in part 02; both scripts were corrected and regenerated. The owner now reports marker 015, all required public RPCs and the private bill bucket present. The owner supplied full verifier outputs 1–8; Phase 6 read-only scripts have not been run, and owner posting tests remain pending.
- Added exact-decimal synthetic fixtures, no-silent-rounding RPC validation, and Phase 5 documentation. Final local checks: TypeScript, ESLint and production build passed; 56 unit tests passed; 21 hosted tests were skipped; six public Chromium/Firefox E2E cases passed. Authenticated owner screenshots remain unavailable.

## Phase 10 implementation record

- Added migration 021 plus read-only preflight and post-install verification scripts. The installer is byte-identical to the migration and gates on Phase 5/7/8/9 plus repair markers and actual object shapes. The owner reports marker 021 present; an earlier output said core objects were absent, while the latest diagnostic resolves expected public tables/RPC signatures. Same-session RLS/grant/policy/trigger output is still needed. The workspace has not independently parsed or run the migration.
- The owner-supplied marker query reports migrations 015–021 present on 2026-12-27, with marker 021 recorded at 17:46:11 UTC. This is migration-history evidence only; RLS, function ACL, trigger and behavior verification remain outstanding.
- Prepared owner/AAL2 period close/reopen with database-authoritative active-account month-end reconciliation snapshots, shared advisory locks for reconciliation and close, append-only history, audit entries and closed-period guards. Added exact-sum multi-booking expense allocation UI and RPC design, quotation revision sequencing, and owner contribution/withdrawal analytics.
- Added private owner XLSX export, archived-customer recovery, and system readiness page. Allocation details remain absent from event-profitability reports; controlled imports and advanced office-file validation are not implemented.
- Latest local checks after code changes: lint/typecheck/build pass; 93 unit tests pass and 31 hosted integration tests skip; Playwright public suite passes 14/14 in Chromium and Firefox, including anonymous access checks for the new Phase 10 routes. No authenticated finance or role fixture ran.
- Completed final project, database, financial, security, test, deployment, user and administrator documentation. Production readiness remains blocked by hosted migrations/role acceptance, Phase 8 budget/notification verification, disabled Phase 5 posting and missing restore rehearsal.

## Pending tasks

- Run `supabase/manual/verify_phase5.sql` read-only and record outputs 1–7. The latest owner-provided summary reports marker 015, RPCs and bucket present; do not rerun any installer stage or edit markers.
- After Phase 3.14 booking acceptance, Phase 4 owner acceptance and full hosted RLS/grant review pass, complete the synthetic Phase 5 owner workflows. Keep Phase 5 posting disabled until its reviewed enable process.
- Capture authenticated screenshots for major Finance pages across required viewports and Carbon themes. No MFA-complete owner browser state is available in this workspace.
- Run `supabase/manual/verify_phase_3_14.sql` read-only first and inspect marker/object status. Review the repair SQL, then run its eight parts in order in Supabase SQL Editor. Afterward rerun verification and use the MFA owner app to confirm zero-advance and payment-enabled synthetic bookings persist after refresh. Do not mark Phase 3 or Phase 4 complete before both flows pass.
- Verify owner policy status, account/payment behavior, RLS, Storage, responsive themes and requested screenshots using approved synthetic records and an MFA-complete owner session.
- Run the Phase 4 local typecheck, lint, unit, integration, E2E and production build commands. Resolve any regressions before handing over SQL scripts.
- Complete hosted Phase 3.14 acceptance first. Then inspect Phase 4 marker/object state, review migration scripts, install only missing stages in order, and run the Phase 4 verification SQL. Never turn on the private gate before owner-reviewed synthetic booking/payment and security checks pass.
- Review, deploy and schedule the payment-artifact cleanup Edge Function only after hosted migration and private-Storage policy verification.

- Verify the Dashboard Auth user and owner bootstrap. A prior read-only check reported public signup enabled; current Dashboard state is unknown and must be checked before use. Configure TOTP, recovery SMTP, redirect URLs and rate limits.
- Verify anonymous/non-owner RLS and Storage denial, owner AAL2 access, password recovery and session revocation in the hosted project.
- Provision independent encrypted database and private-object backup credentials, destination, schedule and failure alert; complete a sample isolated restore.
- Hosted marker values are still unknown to this workspace. The repair scripts do not alter markers; any `OBJECTS_PRESENT_MARKER_ABSENT` or `MARKED_BUT_OBJECTS_MISSING` result requires review rather than manual marker edits.
- Verify owner profile/MFA, disabled public signup, RLS, hosted financial workflows and backups/restoration after authorized migrations. Generate Supabase TypeScript types after authenticated schema review.
- Obtain the owner's remaining decision for allocating booking-level charges and discounts across meal sessions. Until then, earned revenue and affected completed-session cancellations stay restricted. Whole-function fixed contracts remain unsupported.

## Known issues

- Owner-provided later SQL results report the repaired Phase 3 policy/RPC objects, markers 011–015, object counts, grants, RLS/policies, private buckets and constraints present. These outputs are structural evidence only; no current Phase 6 SQL query was run by this workspace.
- Public signup was last reported enabled in Supabase Auth settings. Owner Dashboard review and read-back are required before release.
- Migration 011–015 structures are reported present. Do not rerun install stages; use read-only verification only unless a specific missing object is confirmed and a reviewed repair is prepared.
- Phase 3.14 booking confirmation, zero-advance and payment-enabled persistence, Phase 4 worker/wage owner flows and Phase 5 posting workflows remain unverified in an authenticated isolated environment.
- The raw Phase 4 gate row was later reported true and the Phase 5 gate false. A raw gate value does not prove workflow acceptance. Do not change either gate based on structural markers alone.
- Earned revenue remains provisional until session allocation for booking-level charges/discounts is approved. Shared expense allocation across unrelated bookings is not implemented.
- Full WCAG 2.2 AA, assistive technology, current authenticated responsive screenshots, hosted RLS isolation and backup restoration remain unverified.
## Phase 5 and Release 1.0 known issues

- Owner-supplied Phase 5 outputs 1–8 report migration markers 011–015 and counted required objects, public RPC grants, RLS/policies, private storage and constraints present. They have not been freshly queried by this workspace.
- The latest owner-supplied raw gate values were Phase 4 enabled and Phase 5 disabled. Keep Phase 5 posting blocked until Phase 3.14/4 acceptance and controlled synthetic finance workflows pass.
- Finance output remains provisional because approved session allocation of booking-level charges/discounts is unresolved. Shared costs across unrelated bookings are not allocated.
- Authenticated workflows, non-owner row isolation, upload/download/replacement behavior, historical reporting, duplicate/concurrent settlement, payment reversal and current authenticated screenshots remain unverified.
- Expense-bill orphan cleanup code exists but has not been deployed or scheduled.
- Release 1.0 is blocked by missing isolated hosted owner tests and a successful database-plus-private-object restore rehearsal. Review `docs/phase-6-audit.md` and `docs/release-v1.0.md`.
## Technical decisions

- Direct dependencies stay pinned; the pnpm lockfile is present. ESLint 10.17.0 runs successfully with Next.js 16.5.3; some bundled plugin peer ranges still report ESLint 9 as their maximum.
- Git is initialized on `main` and tracks `origin/main`; Phase 0/1 files are committed and pushed.
- Carbon theme preference uses `system`, `g10`, or `g100`; a pre-hydration script applies the root theme class.
- Playwright runs against Next.js development server because the safe-draft feature is intentionally disabled in production. The production build is verified separately.
- Phase 2 overrides the local setup: use only the existing Supabase Cloud project, official SSR/JS clients and a SQL Editor installation path when CLI authentication is absent. Docker and local PostgreSQL are not required.
- Phase 1.10 uses Carbon SideNav rail/overlay behavior with a 1056px shell breakpoint and container-based financial tile columns. Playwright now checks Chromium and Firefox; CI installs both browsers.
- See `docs/decisions.md` for recorded technical choices and open business gates.

## Business decisions

- Confirmed Phase 3.12 business policies are recorded in `docs/decisions.md`. The shared charge/discount allocation for session-earned revenue and whole-function fixed contract allocation remain open.

## Database migration history

- The owner reports migrations 011–015 and their expected high-level objects present, including owner-only RPC grants and private storage. Both Phase 6 gate queries supplied by the owner agree: Phase 4 `true` (updated 2026-12-27 02:19:06.24945+00); Phase 5 `false` (updated 2026-12-27 04:08:56.161774+00). These are raw owner-provided SQL Editor rows, not workflow acceptance evidence or a live connection from this workspace.
- Migration markers 001–010 and Phase 2 bootstrap/Auth settings have not been independently inspected in this session. `supabase/manual/phase_6_database_audit.sql` and `phase_6_database_verify.sql` provide read-only current checks. Do not rerun installed migrations or edit markers.
- No Phase 6 SQL script was executed and no hosted data, gate, marker or storage setting was changed.
- Migration 026 (`20261229002600`) is prepared locally and present in owner-supplied hosted verifier output. All 17 read-only checks passed; these provide structural/schema evidence, not synthetic workflow acceptance. The matching SQL Editor copy, preflight, and verifier remain in the repository.
- The owner later reported HTTP 400 from `get_record_lifecycle` on `/settings/recycle-bin`. The source UNION sorted by `removed_at`, which was not an output column name for its first SELECT. Prepared forward migration 027 with a qualified sort over the wrapped UNION and a safe inline UI retry state. Owner-supplied output now confirms marker 027 and the wrapped `lifecycle_rows.removed_at` ordering; current page runtime is not yet reported.
- A subsequent attempt to rerun the Phase 12.4 installer stopped at its existing-object P0001 guard before executing DDL. Do not rerun it. Owner-supplied output confirms marker 028 and the helper checks active owner, AAL2, recent TOTP `amr` timestamp, denies anon and grants authenticated. The owner also supplied `audit_logs_immutable` trigger output with `tgenabled = O`. Synthetic deletion remains pending.
- A later owner screenshot showed a generic permanent-delete denial. Updated error mapping to surface safe database eligibility reasons, distinguish recent-MFA/authorization and stale-state failures, and refresh the dependency preview after a failed delete. The browser MFA flow refreshes its session, confirms AAL2, then invokes the protected RPC with that same session; PostgreSQL remains the authorization boundary. The screenshot did not include a PostgreSQL error code, so hosted deletion success remains unverified.
## Security concerns

- Safe drafts use verified Auth identity scoping and serialize only the approved non-sensitive session fields. Logout clears the active user's draft on a best-effort basis.
- Compact navigation contains keyboard focus and restores focus on close.
- Owner/AAL2 authentication, RLS, audit, RPC grants and private Storage policies are implemented in source/migrations. Owner-provided structure reports pass; non-owner runtime denial and file access tests remain blocked.
- Phase 12.4 makes record-management and all discovered reversal RPCs Super Admin-only. Owner-supplied hosted structural checks pass, but do not infer runtime authorization, lifecycle behavior, or financial parity before isolated workflow tests.
- Phase 5 direct table writes are reported revoked; posting is gated off. Orphan cleanup is not deployed or scheduled.
- No `.env.local` file is tracked. No customer or production finance data was added by this Phase 6 work.
## Phase 1 acceptance traceability

| Scope | Verification | Status |
|---|---|---|
| Carbon shell, shared components and nested routes | Build plus navigation/dashboard E2E | VERIFIED |
| Themes, persistence and system preference | Theme E2E and responsive theme matrix | VERIFIED |
| Synthetic dashboard and overview sections | Dashboard E2E and source review | VERIFIED |
| Booking sessions, menus and validation | Booking interaction and validation E2E | VERIFIED |
| Safe drafts and sensitive-data exclusion | Unit tests plus save/restore/denial E2E | VERIFIED |
| Required viewport widths and screenshots | 7-width, 2-theme E2E; screenshot artifacts | VERIFIED |
| Complete WCAG 2.2 AA conformance | No full assistive-technology audit performed | NOT_VERIFIED |

## Next development step

### Finance period panel screenshot repair (28-12-2026)

- The owner supplied a Finance overview screenshot with labels separated from controls, touching month links and a selected-month label vertically centered beside the whole filter.
- Root causes: direct label/control siblings in a two-column form grid; the heading and all controls shared one flex row; application spacing variables were not defined at the document root by the precompiled Carbon CSS. That stylesheet exposes the spacing map only inside a specific component.
- Added `FinancePeriodFilter` for Finance and Monthly Summary using Carbon Select, TextInput and Button with labels grouped by their native Carbon components. The heading/month navigation sits above a four/two/one-column responsive form. GET names, custom date submission and month rollover destinations are preserved.
- Exported the official Carbon Sass spacing map to root CSS variables in `src/styles/app.scss`. This restores shared spacing rules instead of maintaining duplicate hardcoded spacing values.
- Verification: TypeScript and targeted ESLint pass; 18 Chromium/Firefox tests pass (four isolated component/browser checks plus 14 existing public tests). The component checks cover both themes at 360, 390, 768, 1366 and 1920px, labels above fields, link gaps, overflow, GET submission and December-to-January links. Isolated component screenshots are in the ignored Playwright output directory.
- These tests render the real component and actual Carbon/global/application CSS without credentials or business records. They do not verify the authenticated full Finance page; the protected owner visual matrix remains pending. No hosted gate, database record or financial policy was changed by this layout repair.
- Final production build passed after the last responsive CSS change. The four-case component rerun passed in both browsers; the isolated desktop and mobile dark screenshots were visually reviewed.

Continue Phase 10 after running the read-only marker-mismatch diagnostic. Keep Phase 9 IN_PROGRESS until synthetic invitations, role isolation, RLS, mutation denials, notification checks, session behavior and responsive regressions pass. Phase 7 and Phase 8 remain independently in progress.

## Phase 9 work record

- Added migration `20261227001800_018_multi_user_access.sql`, SQL Editor copy `supabase/manual/install_phase9.sql`, read-only preflight and verifier. The migration preserves the existing Super Admin UUID, seeds the four role templates, adds profile metadata, individual overrides, invitation lifecycle and explicit worker links, and adds live permission and scoped dashboard RPCs.
- Added server-side permission guards and a server-only Supabase Auth Admin client using `SUPABASE_SECRET_KEY`. `.env.local` currently has no such variable name; no key was requested or added. No invite email was sent and no hosted migration was run.
- Added Carbon user directory, invitation, profile, role and activity screens; password setup; owner-only profile changes; effective permission preview and manual Staff identity linking. Admin/Staff dashboards use scoped RPCs; Accountant reads use new RLS rules with unavailable owner-only aggregates kept unavailable.
- Existing booking, wage, finance, settings, document and report mutations remain owner/AAL2-only. Notification recipient checks and cross-user session revocation are incomplete. This is a partial Phase 9 implementation, not production role rollout.
- Actual checks for this Phase 9 change are recorded after execution below; hosted integration and full responsive acceptance remain pending.


## Phase 7 work record

- Implemented locally: session calendar, overlap acknowledgement flow, PDF document issue/streaming, WhatsApp composer, reports, Carbon chart alternatives, guarded CSV and PDF export routes.
- Prepared only: migration `20261227001600_016_calendar_and_documents.sql` and `supabase/manual/verify_phase7.sql`; neither has been run on the hosted database.
- Local results: lint and TypeScript pass; `pnpm test` reports 67 passed and 21 skipped; `pnpm test:integration` reports 21 skipped; `pnpm test:e2e` reports 8 passed; production build succeeds. The skipped integration tests need the hosted synthetic owner/test profile.
- Synthetic quotation (3 pages), booking confirmation (1 page) and payment receipt (1 page) were rendered and visually inspected for pagination, logo, Telugu glyphs, INR, and page numbers. PDFs and page images are in `artifacts/phase-7/`.
- Owner-authenticated responsive screenshots and all hosted behavior remain unverified. Do not infer hosted storage/RLS acceptance from local tests.
- See `docs/phase-7-acceptance.md` for the exact remaining owner checks.

## Phase 8 work record

- Added the branded installable manifest, generated official-logo icon set, static service worker, generic offline fallback, update prompt with dirty-form protection, network/reconnection notice and browser-specific install guide. The cache allowlist contains only the public offline page and icons.
- Added owner-only notification centre, unread header count/drawer, preferences, device management, Web Push subscription actions and a protected Edge notification worker. The owner reports Cron schedule ID 1, but recent `net._http_response` entries are 404; successful hosted function deployment is not verified and no external push is reported.
- Added budget summary, editor, approval/revision workflow, history, analysis chart, dashboard integration and exact-decimal calculation helpers. Budget operations are owner/AAL2 RPCs, create drafts first and do not post ledger transactions.
- Prepared migration 017, read-only preflight/verification SQL, a consolidated installer, five ordered transactional SQL Editor stages, and a Cron template using a Vault secret. The owner reports Phase 7/8 markers and Cron job ID 1 present. No hosted SQL was run by this workspace.
- The owner-reported dashboard RPC failures identified invalid interval syntax and an ambiguous category aggregation. Prepared guarded migrations 019 and 020 plus their repair scripts, corrected the generated Phase 8 installers, and added read-only verification assertions. The owner later supplied marker 020, but a successful dashboard summary call remains unreported.
- SQL review fixed a duplicate-revision collision and validates original budget amount text before numeric(16,2) casting. The generator was rerun after changes.
- Local checks: TypeScript, ESLint and production build pass; 86 unit tests pass; 31 hosted integration tests are skipped; public E2E is 14/14 across Chromium and Firefox. A targeted Phase 8 E2E rerun passed 6/6 and captured offline screenshots in `artifacts/phase-8/`. Local production smoke returned HTTP 200 for the manifest, service worker, offline page and icon.
- Owner-hosted migration/RLS, authenticated budget acceptance, real push/device install, the requested responsive/theme matrix, pending-refund state and independent backup-failure notification remain unverified or blocked. See `docs/phase-8-acceptance.md`.

## Phase 2 acceptance traceability

| Scope | Evidence | Status |
|---|---|---|
| Existing Cloud-only project and SSR setup | `src/lib/supabase`, `src/proxy.ts`, `.env.example` | IMPLEMENTED locally |
| Owner Auth, MFA, recovery and protected routes | Auth pages/actions, owner guard, public browser suite | IMPLEMENTED locally; hosted flow NOT_VERIFIED |
| Default-deny RLS and private Storage | Migrations 001–010, policy assertions | PREPARED; hosted isolation NOT_VERIFIED |
| Audit and idempotency foundations | SQL functions and business-settings action | PREPARED; hosted execution NOT_VERIFIED |
| Independent encrypted database/object backups | Backup/verification scripts and runbook | PREPARED; schedule, alert and restore BLOCKED |

## Phase 1.10 acceptance traceability

| Scope | Verification | Status |
|---|---|---|
| Shell breakpoints and drawer/rail behavior | Chromium and Firefox geometry, focus and interaction tests | VERIFIED |
| Spacing, dashboard, tiles and tables | 11-size, 2-theme, 6-route matrix in both browsers; screenshot review | VERIFIED |
| Booking form and safe draft preservation | Responsive matrix plus prior Phase 1 draft E2E cases in both browsers | VERIFIED |
| Large INR and 200% desktop reflow | Automated amount, 2× DPR viewport and real Chromium page-zoom assertions | VERIFIED |
| Ten screenshot evidence files | Visual inspection and file check | VERIFIED |
| Real browser 200% page zoom | Disposable Chromium profile; reported viewport and dashboard/form bounds | VERIFIED |

## Phase 6 audit record

- Added read-only hosted migration/object inventory and parity scripts at `supabase/manual/phase_6_database_audit.sql` and `phase_6_database_verify.sql`. They have not been run against Supabase in this workspace.
- Removed dead demo dashboard/workspace modules, fixed MFA and reviewed finance/account/policy action network failures, eliminated dashboard row caps and quadratic matching, added response headers and private-bill no-cache controls, and replaced the real owner UUID in anonymous test routes.
- Added the Phase 6 exact-decimal integrated scenario fixture. Latest local checks: ESLint pass; TypeScript pass; 57 unit tests pass and 21 skip; 21 integration tests skip; eight public Chromium/Firefox E2E tests pass with placeholder Supabase variables; production build pass; dependency audit reports zero advisories across 661 dependencies.
- A local production-build smoke request to `/login` returned HTTP 200 and exposed the expected security headers. No authenticated owner workflow, hosted database test, backup restore, or deployment was performed.
- Phase 6 and Release 1.0 remain BLOCKED on isolated hosted owner/non-owner workflows, Phase 3.14 and Phase 4/5 acceptance, Auth Dashboard configuration, and a successful database plus private-object restore rehearsal.

## Phase 12 implementation record

- Added `src/lib/navigation/registry.ts` as the shared route and permission map for exactly eight primary modules, Finance secondary destinations, searchable settings and quick-create actions. The desktop Carbon sidebar, deep-link page context, route search, Finance bar and mobile More menu use that registry.
- Updated the Carbon header with current route context, global route search, authorized Create menu, notification drawer, theme/profile/session controls. Added the five-action mobile bottom bar, safe-area padding, keyboard-open hiding and compact overlay navigation.
- Rebuilt the owner dashboard around earned revenue, incurred expenses, provisional operating result and customer outstanding; a Carbon revenue/expense chart; budget use; today's/upcoming operations; actual outstanding and budget actions; and bounded recent lists. It uses server data and existing exact-decimal helpers; no growth percentage or synthetic business value was introduced.
- Added the searchable permission-filtered Settings directory and active-user profile overview. Existing URLs and guards remain. Unimplemented expense-category, document-preference, import and backup pages are not exposed as nonfunctional controls.
- Fixed a Carbon MenuButton SSR/hydration mismatch found in the app server output by introducing a stable server-rendered trigger and enabling Carbon menus after hydration. Added a server-markup unit test that checks no portal menu or script is emitted.
- Grouped booking form sections; regular-booking worker assignment remains available in an optional accordion, while Outside Vanta assignment stays visible. Reduced competing header actions on Outside Vanta and Reports. No hosted SQL, posting gate, production records or deployment were changed.
- Added navigation registry unit coverage and Phase 12 navigation, visual-audit and acceptance documentation. Full protected visual acceptance is blocked: there is no MFA-complete owner storage state or isolated role test identity in this checkout. The `docs/screenshots/phase-12/{before,after}` folders explicitly document that no screenshots were captured.
- Final local QA on 2026-12-28: lint/typecheck/build passed; 98 unit tests passed and 31 hosted cases were skipped; the integration command skipped all 31 hosted tests; public Chromium/Firefox E2E passed 14 tests and skipped 2 owner-only Phase 12 cases. No public test certifies authenticated workflows, hosted database behavior, the requested viewport/theme screenshot matrix or owner financial acceptance.

## Phase 12.4 local implementation record — 29-12-2026

- Added the centralized lifecycle registry, dependency preview, atomic single/bulk lifecycle RPCs, owner-only permission codes, recent MFA and typed-delete guards, customer compatibility triggers, immutable audit protection, and restricted delete scopes in migration 026.
- Integrated Carbon record menus and scoped multi-select on customer, booking/Outside Vanta, staff, supplier, expense, bill, document, and budget routes; added searchable Recycle Bin filters and restore/permanent-delete eligibility reasons. Archived/removed operational records are hidden from active lists while retained financial/reporting rows remain available.
- Hardened the booking, finance, opening-balance and staff salary reversal RPCs with `financial.reverse`; staff and booking dialogs show original INR amount and reversal effect. Bill replacement is audited, bill removal preserves the expense and marks missing evidence when applicable, and payment proof read policy honors lifecycle state while retaining referenced objects.
- Added SQL Editor install, read-only preflight/verifier and security assertions. Updated `docs/phase-12.4-acceptance.md`, decisions and this tracker. The owner supplied hosted verifier output with migration marker 026 present and all 17 read-only checks passing. Supplied preflight counts were 0 archived customers to backfill, 11 existing audit events, and 0 referenced private bill objects. The assistant did not access Supabase or deploy the cleanup worker.
- Hosted structural/schema checks now have owner-supplied evidence. Synthetic owner/non-owner lifecycle workflows, recent MFA behavior, concurrency, financial report parity, attachment operations, actual Storage cleanup, the standalone security DO-block result, and protected browser screenshots remain unverified.
- Final local checks: TypeScript and ESLint passed; 116 Vitest cases passed and 31 hosted cases skipped; public Playwright passed 158 with 6 owner-only checks skipped; the full synthetic responsive UI audit passed 238 checks and a targeted record-action run passed 4; the production build passed. These local checks do not verify hosted workflows; separate owner-supplied read-only schema/security results are recorded above.

## Phase 12 global layout repair record — IN_PROGRESS

- Root cause: the Finance module navigation was mounted on every workspace route and positioned fixed below the header. Finance-only body padding compensated for that fixed bar, while Staff Payments inherited both the wrong navigation and layout offsets. Shared page columns also capped dashboards and data tables at 72rem/96rem. The connection notice treated the first online state as a reconnect, so it could render on ordinary initial loads.
- Moved route-aware module navigation into the shared workspace body in normal flow. The centralized route registry now selects Staff, Bookings or Finance destinations, including the distinct staff payment and outstanding views. The legacy `/finance/staff-payments` URL redirects to the staff Salary Payments tab.
- Standardized the shared header/sidebar/page geometry and responsive spacing. Dashboards, data-table pages and user-management lists can use available width; form and long-content columns retain a readable width. The shared layout keeps `min-width: 0` and does not use horizontal overflow clipping.
- Updated Staff Payments copy, three separate wage metrics, worker-first table columns, view tabs, search/pagination labels, and the Carbon `UserMultiple` empty state with an Outside Vanta action. Successful reconnect notice now appears only after an observed offline-to-online transition and dismisses after four seconds.
- Follow-up Add Expense screenshot exposed a long supplier-create action trapped in one half of the form grid and a narrow posting warning. The action now spans the form grid and the warning follows the form’s available width; the finance form keeps two columns where space permits and collapses at the mobile breakpoint.
- Added route-to-module unit coverage and owner-authenticated Playwright checks for Staff Payments at 320×480, 360×800, 390×844, 412×915, 768×1024, 1024×768, 1366×768, 1440×900 and 1920×1080, plus expense form alignment at compact, tablet and desktop widths. Both checks cover Gray 10 and Gray 100; the staff checks also cover header/breadcrumb bounds, tile rows and values, overflow, desktop rail and mobile drawer. Playwright can save representative after screenshots when the protected tests run.
- Added `pnpm test:e2e:owner:setup` and `scripts/save-owner-e2e-state.mjs`. With the local app running, the owner signs in and completes MFA in a visible browser; the script saves ignored local browser state only after the protected Staff Payments page is verified.
- Local verification: TypeScript, ESLint, and production build passed; Vitest passed 109 tests with 31 hosted tests skipped. Public Chromium/Firefox E2E passed 14 tests; 6 owner-only checks were skipped. Integration run had 31 hosted tests skipped. The authenticated screenshot matrix did not run because `tests/e2e/.auth/owner.json` is absent. The user supplied an Add Expense screenshot as the current visual baseline; no authenticated after screenshots have been captured.
- This repair remains IN_PROGRESS pending an MFA-complete isolated owner state, an actual authenticated Playwright run, and visual review of its screenshots. No hosted database, production financial data, authentication rules or deployment were changed.
## Application-wide responsive UI and form audit — IN_PROGRESS (29-12-2026)

The current request combines the attached screenshot repair prompt with the mandatory application-wide UI/form audit. The owner explicitly chose public pages and isolated component checks when offered local MFA session setup. No authentication browser, hosted mutation or deployment is performed.

| Phase / repair | Status | Progress | Tests | Remaining Work |
|---|---|---|---|---|
| Application-wide UI/form audit | IN_PROGRESS | Inventory: 70 routes, 63 protected, 14 dynamic, 131 interactive source files; shared repairs and 63 real-component states implemented | UI 238 passed; public E2E 158 passed / six owner-only skipped; lint, typecheck, 115 unit tests, build and dependency audit pass; 31 hosted integration tests skipped | Actual authenticated page composition, isolated live submissions, role/service/device acceptance |

- Repaired shared Carbon form grids, gutters, menu rows, headers, drawers, bottom navigation/action sheets, responsive tables/cards, filter controls, modal bounds, file controls and mobile keyboard space. Added readable user roles/details/actions and responsive report/budget history tables. Defined Carbon v11 spacing custom properties at the document root so application layouts use Carbon spacing without importing the Carbon Sass spacing module.
- Retained failed action-form values, added recoverable network handling, kept failed policy dialogs visible, awaited pending customer operations and guarded overlapping booking submissions. Existing monetary calculations, server validation, request keys and safe-draft allowlist remain.
- Corrected the dashboard completion-count query to embed its filtered bookings resource, and added safe per-request diagnostics and regression coverage. Hosted warning clearance remains unverified.
- Created the TypeScript route/surface inventory, isolated real-component harness, Chromium/Firefox layout and interaction suites, screenshot evidence script and generated verification matrix tooling. Final inventory: 70 page patterns, 63 protected, 14 dynamic, nine API files, 131 interactive source files and 1,131 detected interactive elements. Test doubles exist only in the harness.
- [Audit report](ui-audit/report.md), [verification matrix](ui-audit/verification-matrix.md), [screenshots](screenshots/ui-audit/README.md) and [final validation](ui-audit/validation.json) record exact evidence and limits.
- All 63 protected routes remain unverified as full authenticated pages. Do not mark the complete audit or a protected page COMPLETED based on a public redirect or synthetic component success. The next acceptance step requires an MFA-complete owner session and authorized isolated records; the owner selected public/isolated checks for this work.
