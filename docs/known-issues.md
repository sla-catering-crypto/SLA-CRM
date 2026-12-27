# Known Issues and Risk Register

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
