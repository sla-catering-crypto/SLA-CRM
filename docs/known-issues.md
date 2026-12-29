# Known Issues and Risk Register

## Phase 5 acceptance time mismatch — repair prepared

- Owner-reported acceptance run `7013b8a5-083b-4eae-a607-82c74a563e07` passed structure/rollback but failed booking RPC resolution: the runner passed `CURRENT_TIME` (time with time zone) to a time-without-time-zone input. Wages and finance were not reached.
- Forward migration 025 and `supabase/manual/repair_phase5_acceptance_time.sql` correct the runner's date/time inputs using one IST instant. They are prepared, not applied to Supabase by this workspace. Keep posting disabled pending repair, verification and a new passing owner acceptance run. See `docs/phase-5-acceptance.md`.

## Initial risk register

| ID | Risk | Likelihood / impact | Owner | Mitigation / trigger | Status |
|---|---|---|---|---|---|
| K01 | A future GST activation without accountant-reviewed configuration could cause incorrect tax postings. | Medium / Critical | G. Harsha and accountant | Keep GST collection and invoices disabled; require validated tax configuration and a separately reviewed migration. | OPEN â€” GST remains off |
| K02 | Allocation of booking-level charges/discounts across meal sessions is not confirmed. | Medium / High | G. Harsha | Keep session earned-revenue reporting and whole-function contracts blocked until owner confirms allocation. | OPEN |
| K03 | Machine default runtime is Node 26 Current while CI/deployment target is Node 24 LTS. | Low / Low | Engineering | Node 24.24.0 was provisioned and all Phase 0 checks passed under it. | MITIGATED |
| K04 | The supplied workspace initially had no Git repository metadata. | Certain / Low | Workspace owner | Initialized repository on `main`, committed Phase 0/1 files and pushed to `origin/main`. | RESOLVED |
| K05 | Browser requires Carbon IBM Plex font delivery from IBM's documented Akamai CDN configuration. | Low / Medium | Engineering | Production CSS uses Carbon's official CDN mode; verify network/font policy in deployment environment before release. | TRACKED |
| K06 | Launch without verified backups or role isolation could lose or expose business records. | Low / Critical | Engineering and owner | P2 establishes recovery/security; P6 blocks launch until restore and isolation tests pass. | OPEN — planned gate |
| K07 | Next's ESLint 10 supported configuration includes plugins whose package peer ranges still end at ESLint 9. | Low / Low | Engineering | Next.js documents ESLint 10 compatibility from 16.4 and this peer-warning condition; lint and build are verified directly. Revisit when plugin peer metadata catches up. | TRACKED |

## Current known issues

- Phase 3.13 customer, draft, policy, payment-account and booking/payment functionality is implemented locally. Migrations 011–013 and nine SQL Editor stages are prepared, but hosted installation and migration history remain unverified. Phase 2 history, owner bootstrap and RLS remain unverified.
- Public signup was reported enabled by the latest read-only Auth settings response. Disable it in Supabase Dashboard before accepting owner account flows.
- Owner-protected confirmation, advances, payment account management, payment details, refunds, reversals, cancellation and session completion have local RPC/UI implementations. The user-provided hosted inventory confirms `business_policy_versions`, business-policy RLS, policy/booking/payment RPCs and `payment-artifacts` are missing; the missing status RPC leaves the Confirm booking button disabled. The read-only repair and verification scripts are prepared but not run. They do not alter migration markers. Do not mark confirmation fixed until an authenticated owner verifies the policy and synthetic zero-advance and payment-enabled bookings persist after refresh. Zero advance does not require a receiving account in local validation or the confirmation RPC. Session-earned revenue remains blocked by the allocation decision. GST remains disabled.
- Customer/booking data is protected by code and prepared SQL but has not been verified against hosted RLS. Anonymous integration tests are skipped unless explicitly enabled and hosted migrations have been verified.
- Generated database TypeScript types are pending because authenticated Supabase CLI/schema introspection is unavailable.
- Authenticated owner E2E, hosted payment concurrency/rollback, required Phase 3.13 screenshots and hosted owner/non-owner isolation remain unverified. Payment artifact cleanup code exists but has not been deployed or scheduled.
- Full WCAG 2.2 AA audit and assistive-technology testing remain unverified; Phase 1 has automated semantic, keyboard and responsive checks.
- Browser font loading depends on the Carbon documented CDN configuration and must be checked against deployment network policy.

## Phase 1.10 visual review

No layout defect remains in the ten inspected screenshots or the Chromium and Firefox viewport matrix. Real-device assistive-technology review remains covered by the WCAG audit item above.

## Phase 2 operational blockers

- Initial owner Auth user, disabled public signup, recovery SMTP, TOTP settings and verified owner bootstrap require Supabase Dashboard access.
- Hosted RLS/Storage isolation, owner recovery, audit and idempotency cannot be claimed verified before migrations are installed and synthetic test identities are available.
- The encrypted backup workflow is disabled pending protected credentials, approved independent artifact retention/destination, failure-alert drill and an isolated sample restore. Database backups do not include private object contents.
- Existing Phase 1 authenticated UI regression suites require an ignored MFA-complete storage-state fixture. The anonymous Phase 2 suite runs in CI without one.

## Phase 5 finance implementation limits

- The owner supplied Phase 5 SQL outputs for sections 1–8, reporting markers 011–015, required object counts, RPC grants, RLS/policies, private storage and constraints present. These are owner-provided structural results and have not been freshly queried in this workspace.
- The latest summary reports the raw Phase 4 gate row true and the Phase 5 gate false. This does not establish Phase 3.14/Phase 4 owner workflow acceptance. Phase 5 write controls remain disabled and RPCs independently reject writes while its gate is false.
- Finance reports remain provisional because approved allocation of booking-level charges/discounts across completed meal sessions is unresolved. Shared expenses across unrelated bookings are also not allocated.
- Authenticated synthetic owner E2E, upload/download/replacement behavior, historical report accuracy, duplicate/concurrent settlement, payment reversal, and current release screenshots remain unverified. Phase 6 cannot pass until an isolated hosted environment and restore rehearsal are available.
- Expense-bill orphan cleanup exists as an Edge Function but has not been deployed or scheduled.

## Phase 3 implementation limits

- Draft writes, booking confirmation, payments, refunds/reversals, cancellation and session completion use atomic, owner-only, idempotent and revision-checked database RPCs. These are local implementations until hosted migrations and RLS are verified.
- The read-only Phase 3 SQL assertions and local unit tests do not prove the actual hosted schema, policy behavior, owner profile or backup recovery.
- Policy history and confirmed-booking snapshots are implemented. Percentage discount basis is confirmed as the full pre-discount subtotal, including vehicle and additional charges. Whole-function fixed contracts and session revenue allocation remain unresolved. Cancellation after completed sessions is blocked when shared charges or discounts need that unresolved allocation.
- User-reported Phase 2 table installation and prior SQL Editor attempts do not prove migration 011/012/013 state; run `supabase/tests/phase3.12-preflight.sql` and `supabase/tests/phase3.13-preflight.sql` before selecting a stage. Do not rerun any committed stage.

## Phase 6 release blockers

- No isolated hosted owner/non-owner test environment or MFA-complete synthetic owner fixture is available. Workflows A�G, zero-advance/payment booking persistence, posting idempotency and file authorization remain unverified.
- Encrypted backup tooling exists, but no scheduled backup evidence, failure alert drill or database-plus-private-object restore rehearsal has passed. RPO/RTO targets are unmeasured.
- Finance snapshots still read complete historical relations for some totals; query scalability is not measured. Current responsive accessibility and Lighthouse/Web Vitals evidence is unavailable.
- Run the Phase 6 read-only SQL diagnostics in Supabase before release; do not change migration markers or posting gates from diagnostic results.
# Phase 7 open verification

- Migration 016 has not been applied to hosted Supabase. Calendar session access, conflict acknowledgement, document RPCs, RLS policies and private bucket behavior need owner-authorized verification.
- Event profitability and operating result remain provisional because booking-wide charges and discounts are not allocated to completed sessions. Report screens label this explicitly.
- The Phase 5 finance read model does not expose pending refund requests, so the Phase 7 outstanding report identifies that measure as unavailable instead of estimating it.
- Owner-authenticated responsive screenshots remain pending. Synthetic PDFs were generated and visually inspected locally only; device-specific 200% zoom review remains an owner check.
- Phase 6 live acceptance and recovery remain blocked independently; Phase 7 work does not change its status or financial posting gates.

## Phase 8 open verification

- The owner reports Phase 8 marker 017, Phase 9 marker 018, repair markers 019 and 020, and the invalid interval removed. The budget RPC was reported failing with SQLSTATE 42702 because the category aggregation left `allocated`/`paid` unqualified against PL/pgSQL variables; successful runtime execution has not been supplied. Edge delivery still has separate 404 reports.
- Owner-authenticated budget create/revise/approve, live SQL RPC execution, migration/RLS parity and budget alert dedup have not been verified against Supabase.
- Pending refunds cannot be scheduled because the current cancellation RPC posts any due refund atomically and has no pending-refund record. Backup failure notification remains blocked on the independent Phase 2 backup monitor. Do not infer either from Phase 8 job health.
- Physical-device installation, real Web Push, owner-authenticated responsive/theme coverage, and full requested viewport matrix remain pending.

## Phase 9 open issues

- Migration 018 and its SQL Editor scripts are prepared locally only. Hosted preflight, application and verification are pending; do not change hosted migration markers manually.
- `SUPABASE_SECRET_KEY` is not in the current `.env.local` variable-name inventory. Auth Admin invitation and Auth ban operations cannot be verified until it is configured in a server-only environment. No invitations were sent.
- Admin/Accountant/Staff read dashboards are partially wired, but existing booking, wage, finance, document, export and settings mutations are still owner/AAL2-only. Permission-specific database functions and route/action guards remain.
- Cross-user Auth session revocation is unavailable without the target user's JWT. Deactivation denies live app/RLS requests; an Auth ban does not invalidate already-issued stateless access JWTs.
- Phase 8 notifications remain owner-only and do not yet use Phase 9 effective permission or recipient checks at delivery time.
- Hosted public-signup configuration, controlled invitations, all-role RLS, suspension, financial privacy, responsive screenshots, and Phase 1–8 regression matrix remain unverified. See `docs/phase-9-acceptance.md`.

## Phase 10 open issues

- The owner reports markers 015–020 and 021. An earlier Phase 10 result said expected objects were absent; the latest diagnostic result set resolves all expected public table/RPC names. The remaining diagnostic/verifier result sets are needed to confirm shape, RLS, grants, policies and triggers. Do not rerun the installer or edit markers. A successful Phase 8 budget RPC call is still unreported.
- The public E2E recovery-heading test failed in the first run but passed in the isolated full rerun: 14/14 public Chromium/Firefox cases pass.
- Period-close and cross-booking allocation SQL has not been run through a PostgreSQL parser or hosted SQL Editor. Do not use the RPCs until migration 021 is reviewed and verified.
- Cross-booking allocation now has a local exact-sum Carbon editor and append-only RPC design, but its amounts do not yet feed event-profitability report attribution. Treat the feature as incomplete for financial analysis.
- Controlled CSV/XLSX imports are not implemented. Do not treat export support as import support.
- Backup archive integrity tooling does not perform a database/private-object restore. No recovery rehearsal is verified.
- Phase 10 authenticated role, financial, upload, export, navigation, responsive and accessibility matrices remain incomplete. Phase 9 role acceptance and Phase 8 Edge delivery are independent blockers.

## Phase 12 open issues

- The eight-module navigation, dashboard, settings directory, compact header/mobile bar, quick-create menu and form grouping are implemented locally. Phase 12 remains incomplete until protected owner and role workflows are verified in an authenticated browser.
- No MFA-complete Playwright owner storage state or isolated Admin/Accountant/Staff test identities are available in this checkout. Authenticated screenshots and role-specific control checks were not captured.
- The requested nine viewport sizes, both Carbon themes, keyboard flow, long customer/financial values, 200% browser zoom and standalone PWA layout have not been visually inspected for the changed protected pages. The Phase 12 screenshot directories contain explanatory README files, not screenshots.
- Phase 11 has comparable local production-build profiles and regression results. Login LCP measured 84 ms locally, but there is no comparable pre-optimization LCP or production Web Vitals series. The available browser state is unauthenticated, so protected-route timings are login redirects, not module performance.
- `loadFinanceSnapshot` still pages complete history for full reports and remains the dashboard fallback if the new RPC fails. The 12-month dashboard chart has its own bounded read path, but authenticated parity and application-level RPC timing remain unverified. The owner supplied Phase 11 SQL verification showing markers 022/023, the summary RPC grants/MFA guard, and all three indexes valid/ready.
- Vercel and Supabase regions, function cold starts, hosted query counts and index usage remain unknown. The owner supplied one attachment-list plan that chose a sequential scan over 290 rows; this is not evidence of a missing index. Do not infer regional latency from the `supabase.co` hostname.
- The Settings directory intentionally includes existing functional destinations only. Expense-category settings, document preferences, data imports and backup-management UI are still missing; no nonfunctional links were added.
- Existing server-side authorization, hosted database/RLS behavior, posting gates, and financial acceptance are unchanged by the UI work and retain their prior unverified status.

## Phase 12.4 open issues

- Owner-supplied hosted verifier output reports migration marker `20261229002600` and 17 of 17 read-only schema/security checks passing. This does not establish runtime role behavior, synthetic record lifecycle, concurrency, financial report parity or object access. The assistant did not independently connect to Supabase.
- The owner later reported HTTP 400 from `get_record_lifecycle` on `/settings/recycle-bin`. Owner-supplied output now confirms marker 027 and the repaired wrapped `lifecycle_rows.removed_at` ordering. Current page/list runtime remains unverified.
- The owner supplied a screenshot of a permanent-delete denial. Owner-supplied output confirms marker 028 and a helper requiring active owner, AAL2, and a recent TOTP `amr` timestamp, with anon denied and authenticated granted. Verify the protected RPC using a fresh TOTP and an isolated synthetic eligible record; the hosted deletion outcome remains unverified.
- Physical deletion is deliberately restricted to dependency-free unposted drafts. Bills, posted transactions, issued documents, payment proofs, inactive profiles and audits remain retained; duplicate-customer merging is not implemented.
- The existing seven-day unreferenced-object cleanup function has not been deployed or scheduled. It does not purge any object still referenced by an attachment, payment proof or QR record.
- An isolated MFA-complete owner state and synthetic hosted records are unavailable. Protected Phase 12.4 acceptance flows, the standalone security script's DO-block result and current responsive/theme screenshots remain pending.

## Phase 13 security audit — 29 December 2026

- Owner-supplied output confirms migration markers 027 and 028 and their relevant function definitions/grants. Do not rerun the Phase 12.4 installer or repair 027. Synthetic Recycle Bin listing/deletion still needs owner testing.
- Hosted Auth configuration, database grants/RLS, private Storage policies, role revocation, cross-user session behavior, and Super Admin lifecycle acceptance remain unverified in this workspace. Use isolated synthetic identities and run the read-only verifier before any repair.
- The backup workflow remains disabled. The revised script enumerates every private bucket, but no scheduled backup, failure alert or full database-plus-object restore has run.
- A repository-wide Gitleaks/TruffleHog scan could not run because neither scanner is installed. The `.env.example` token-shaped stray line was removed; `.env.local` remains ignored and its values were not recorded.
- Owner supplied the enabled `audit_logs_immutable` trigger definition (`tgenabled = O`). CSP and request-boundary checks pass locally. Production CDN/header behavior, authenticated same-origin PDF previews, provider-wide rate limits, and production performance remain staging/owner checks.
