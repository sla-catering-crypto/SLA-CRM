# Testing Foundation

## Finance reporting-period layout repair (28-12-2026)

- The isolated Playwright fixture renders `FinancePeriodFilter` with the real precompiled Carbon CSS and compiled global/app Sass, without authentication or private data. Geometry assertions run at 360, 390, 768, 1366 and 1920px in Gray 10 and Gray 100 on Chromium and Firefox. It checks root spacing tokens, labels above fields, readable field widths, separated navigation links and no horizontal overflow. A second case tests GET range submission and year-boundary navigation URLs.
- The fixture and existing public authentication/PWA suites passed 18 tests. This is component-layout and public-route evidence, not authenticated financial acceptance.
- TypeScript, targeted ESLint and the final production build passed. A final component rerun with the full global stylesheet passed all four browser cases; desktop/mobile dark screenshots were visually reviewed. Full owner-authenticated Finance and Monthly Summary screenshot review remains pending because the local isolated MFA owner state is absent.

## Phase 5 acceptance time repair (28-12-2026)

- `pnpm test`: 112 tests passed, 31 hosted tests skipped. Includes three new regressions checking forward-repair source hashes, the matching SQL Editor copy, unchanged owner/rollback/assertion logic, and all affected payment RPC clock inputs.
- `node --check scripts/generate-phase5-acceptance-time-repair.mjs`: passed.
- ESLint on the new generator and regression test: passed with zero warnings.
- `supabase/tests/phase5_acceptance_time.sql`: prepared but not executed here. Uses read-only type/IST-rollover assertions and PostgreSQL PREPARE to resolve booking, wage, supplier, owner and transfer signatures without executing the business functions.
- No PostgreSQL instance was started and no hosted SQL or authenticated financial acceptance was executed by this workspace. Local source tests do not establish hosted migration or business workflow success.

Run checks under Node 24 LTS with pnpm 10.31.0:

```text
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm test:e2e
pnpm build
```

Playwright starts the development server for E2E. Safe drafts now use the authenticated owner UUID and are available only by explicit opt-in.

## Phase 1 coverage

- Unit: safe draft allowlist, exact shape, identity, malformed values, expiry; Indian INR formatting; approved synthetic two-day fixture calculations.
- Browser: dashboard and navigation, persisted/system themes, mobile drawer and Escape, multi-session and menu editing, removal confirmation, accessible prototype validation, draft save/restore and sensitive-data exclusion, IndexedDB denial, viewport overflow at 360, 390, 768, 1024, 1366, 1440 and 1920 pixels in both themes, screenshot capture.
- Build: App Router production compilation, TypeScript, static route generation and traces.
- Integration: no tests yet. Database integration is deferred until the Supabase foundation in Phase 2.

## Deferred coverage

Authentication, authorization, RLS, database constraints, financial workflows, uploads, backup restoration, role isolation, production screen-reader audits and production theme testing remain later-phase work. Phase 1 browser assertions target accessibility semantics and keyboard behavior, but are not a complete WCAG audit.

## Phase 1.10 responsive verification

`tests/e2e/phase-1.10.spec.ts` covers all six implemented routes at 320×480, 360×800, 375×812, 390×844, 412×915, 480×900, 768×1024, 1024×768, 1366×768, 1440×900 and 1920×1080 in both Carbon themes. Geometry assertions check document and body scroll widths, header and main positions, navigation overlap, heading and control bounds, summary tile bounds, tile overlap and column counts. Interaction checks cover compact drawer, backdrop, Escape, focus return and trap, tablet drawer, desktop rail, filtering, search, mobile record details and large INR values.

The 200% reflow check uses 683px and 960px effective CSS viewports with device pixel ratio 2 to represent 1366px and 1920px desktop widths at 200% scaling. A separate Chromium test sets the browser's own 200% page zoom in a disposable profile, verifies the browser reports half the original CSS viewport and DPR 2, then checks dashboard and booking form geometry at both desktop widths. That profile setting is an internal Chromium preference, so the test asserts the resulting zoom metrics before trusting layout results. Firefox and Chromium use Playwright-managed binaries. Screenshots are saved under `docs/screenshots/phase-1.10/` and were visually inspected after capture.

Phase 1.10 added no database code, so its earlier integration, migration, RLS and financial fixture suites were inapplicable.

## Phase 2 verification

The default E2E run executes public/anonymous checks across Chromium and Firefox, covering sign-in/recovery pages, anonymous workspace redirects, and 360, 390, 768, 1366 and 1920px widths in both themes. Six cases passed. The prior Phase 1 UI suites are excluded unless `tests/e2e/.auth/owner.json` exists as a local, ignored Playwright storage-state fixture captured after owner MFA. Never commit that fixture or use a real owner account in CI.

`pnpm test:integration` recognizes the hosted RLS cases and skips all five unless `RUN_HOSTED_RLS_TESTS=1` and the hosted public URL/key are provided in the environment. After approved migration installation, run them against synthetic data only. Execute `supabase/tests/phase2-policy-checks.sql` in SQL Editor for grant, RLS, private bucket and single-owner assertions. These hosted checks have not run. Authenticated owner/non-owner flows, password recovery mail, audit/idempotency, backup failure alert and isolated restore also require hosted access before Phase 2 can complete.

The pinned Vitest was updated to 4.1.12 after an audit identified a critical advisory in 4.0.16. The subsequent high-severity dependency audit reported no known vulnerabilities. Hosted RLS cases remain gated and must be run only after migration review and with synthetic identities.

## Phase 3 coverage and limits

- Unit tests cover single-meal and two-day wedding arithmetic, proportional deterministic paise allocation, completed-session earned revenue, partial completion, excess collections, invalid plate counts, payment/refund/reversal arithmetic, customer mobile normalization and the approved fixture structure.
- Integration tests assert anonymous denial for Phase 2/3 tables and RPCs only when `RUN_HOSTED_RLS_TESTS=1` plus the public Supabase URL/key are explicitly present in the process environment. They use no Auth credentials and perform no successful writes. Without those conditions, hosted tests skip without constructing a client.
- The Phase 3 SQL policy script checks RLS flags, anonymous grants, direct financial write denial, owner RPC grants and the posting gate. It still needs execution in hosted SQL Editor after migration 011 is reviewed and installed.
- Public E2E covers anonymous redirects and login/recovery responsive behavior. No authenticated owner customer/booking flow has been run. A safe, ignored owner storage-state fixture is required after hosted MFA and migration verification.
- Hosted constraints, rollback/idempotency, simultaneous edits, lifecycle/payment/refund workflows, RLS owner/non-owner isolation, accessibility assistive technology and required Phase 3 screenshots remain unverified or blocked. Do not infer passes from local UI/unit results.

## Phase 3.13 local verification

- TypeScript (`tsc --noEmit`) and ESLint passed after the Phase 3.13 changes. The Next.js production build passed on Next.js 16.5.3; Carbon printed only its two informational v12 feature-flag notices.
- Vitest passed 27 local tests; 21 hosted cases skipped. `vitest run tests/integration --passWithNoTests` passed with all 21 hosted RLS cases skipped because no authorized hosted test configuration was available.
- Playwright passed all 6 public Chromium/Firefox cases. Its web server now invokes the installed Next.js binary directly, so running the suite does not depend on a globally installed pnpm executable.
- Unit cases cover selected payment method with zero amount, method-specific UPI/bank validation, account number leading zeroes, IFSC normalization, opening-date validation, VPA normalization and the 18,000 Bank reconciliation fixture with no additional UPI balance.
- Authenticated account CRUD, policy status, payment posting, duplicate/concurrent submissions, storage policies, transaction rollback, mobile/theme screenshots and live booking confirmation were not run. They require reviewed hosted migrations plus an MFA-complete owner session and synthetic records. No screenshot artifacts are claimed.
- The payment-artifact cleanup Edge Function uses the Deno runtime and was not type-checked or deployed because Deno is not installed in this workspace. It is excluded from the Next.js TypeScript project.

| Scenario | Local evidence | Hosted status |
|---|---|---|
| Zero advance with no accounts; payment method can be selected at zero | Zod and component source review | Not run |
| Cash, UPI and Bank Transfer advances and full/partial payment | Schema/action/RPC implementation review | Not run |
| Create an account during booking and preserve entered form state | Client state and refresh path review | Not run |
| Account activation/defaults and linked-bank restrictions | RPC/schema review | Not run |
| Multiple UPI IDs for one bank; no UPI balance | SQL relation and exact-decimal fixture | Not run |
| Duplicate reference and idempotent retry | Advisory lock and mutation request RPC review | Not run |
| Invalid account, missing policy and unauthorized access | Server/database guards and public route E2E only | Not run against hosted Auth/RLS |
| Screenshot upload failure and staged cleanup | Route and cleanup code review | Not run; Edge Function unscheduled |
| Draft save without posting | Source/RPC review | Not run |
| Method switching and policy reload | Component/source review | Not run in owner browser |

## Phase 5 testing status

Unit fixtures in `tests/unit/finance.test.ts` and `tests/unit/finance-schema.test.ts` use synthetic INR data for cash closing, supplier credit, owner movements, wage settlements/reversals, transfers, cross-month matching, shared allocation, detailed items, large currency values, zero-payment validation and UPI/bank metadata. The final completed local unit run passed 56 tests; 21 hosted cases were skipped. TypeScript and ESLint passed. Playwright passed all 6 public Chromium/Firefox cases, including anonymous route redirects and responsive sign-in/recovery checks in both themes. This E2E suite does not authenticate and does not verify Finance owner workflows. The production build passed.

No hosted Phase 5 SQL/RLS tests or authenticated Finance screenshots have run. Owner acceptance must cover the exact cases in `docs/phase-5-acceptance.md` and use synthetic records only. In particular, prove zero/partial/full supplier settlement, overpayment rejection, idempotent retry, concurrent settlement, paired transfer, historical reconciliation, direct/shared service-date cost, bill access denial and persisted refresh behavior. Do not enable the Phase 5 gate or claim completion from local unit coverage alone.

## Phase 4 verification status

Local checks were run with the installed `npm.cmd` scripts because `pnpm` is not available on the current shell PATH. The full unit suite passed 41 tests. Coverage includes worker assignment validation and duplicate warnings, exact Outside Vanta plate pricing, a worker-day linked to multiple sessions, separate dates for one worker, partial settlement and pending balance, linked reversal, overpayment visibility, bank balance reduction, customer collection separation, and provisional contribution arithmetic. These checks use synthetic values.

Hosted RLS, RPC grants, migration object parity, concurrent salary submissions, duplicate transaction references, wage incurrence, payment/reversal persistence, cancellation preservation, and Cash/UPI/Bank reconciliation have not been verified against Supabase Cloud. Browser checks cannot establish owner/AAL2 hosted behavior without an authenticated owner test session. Do not enable the Phase 4 posting gate until Phase 3.14 acceptance has passed.
# Phase 7 verification plan and current evidence

Unit coverage exercises IST ranges, multi-day sessions, overnight conflicts, exact amount-in-words formatting, PDF rendering with large menus/Telugu and official logo, WhatsApp link encoding, and CSV date/formula handling. The full Phase 7 app checks are listed in `docs/phase-7-acceptance.md`.

Latest Phase 7 local checks: ESLint and TypeScript passed; Vitest reported 67 passed and 21 skipped; the integration command reported all 21 hosted cases skipped; public Chromium/Firefox E2E reported 8 passed; production build passed. Synthetic quotation, confirmation and receipt PDFs were visually inspected after rendering (3, 1 and 1 pages). Hosted Supabase migration/RLS, private storage denial, owner-authenticated export, posting and report reconciliation are not run from this workspace. Do not interpret skipped hosted integration cases as passing. Owner-authenticated responsive screenshots remain pending.

## Phase 8 current verification

Phase 8 was checked with npx pnpm@10.31.0: TypeScript and ESLint passed, 86 unit tests passed, and 31 hosted integration tests were skipped because RUN_HOSTED_RLS_TESTS=1 and isolated hosted credentials were not enabled. Public E2E passed 14/14 across Chromium and Firefox, including PWA manifest/icon and offline/cache checks. The production build passed and the local production server returned HTTP 200 for the manifest, service worker, offline page and icon. These checks do not verify live Supabase SQL, owner MFA, Cron, Edge delivery, physical-device install, VAPID push or budget posting. Do not treat skipped integration cases as passing.

## Phase 9 test plan and current boundary

`tests/unit/permissions.test.ts` covers inactive-profile deny, default-deny, explicit denial precedence, eligible individual grant, owner-only non-owner denial and permission-registry consistency. It does not establish hosted database behavior.

Migration 018 has read-only `supabase/manual/preflight_phase9.sql` and `verify_phase9.sql`. Hosted tests still need isolated synthetic Super Admin, Admin, Accountant, Staff A, Staff B, inactive and pending-invitation identities. Test public signup denial, role reads/writes, owner-only actions, invitation expiry/revoke/accept, permission revisions, last-owner protection, cross-role data isolation, Staff A/B link scope, suspension with an existing session, PDFs/exports, P8 notification delivery, account privacy and Phase 1–8 regressions. No such identities or hosted tests were run in this local change.

Responsive acceptance for Phase 9 still needs 320, 360, 390, 768, 1024, 1366 and 1920 CSS pixel layouts in Gray 10 and Gray 100, with screenshots and keyboard/accessibility review. Do not infer those results from the earlier workspace matrix.

Latest local Phase 9 checks: ESLint and TypeScript passed; Vitest reported 90 passed and 31 skipped; integration reported all 31 hosted cases skipped; public Chromium/Firefox E2E passed 14/14; production build passed on Next.js 16.5.3. One ESLint issue in the activity filter was fixed before the final pass. These checks do not exercise an authenticated Phase 9 identity, hosted invitation, role-specific RLS, or protected financial/action workflows.

On 2026-12-27 the owner supplied hosted SQL Editor output showing migration marker 018 present, the Admin/Accountant read policies, and all 11 owner-only financial RPCs listed by the corrected verifier. Each RPC row shows execution denied to `anon`, granted to `authenticated`, and the `private.active_owner` text check present. This is structural owner-reported evidence only; it does not prove runtime rejection for a non-owner or verify every migration object.

## Phase 12 local regression run (28-12-2026)

Commands ran with pnpm 10.31.0 through the available Node `npx` shim because pnpm is not on the shell PATH.

| Command | Result | Scope / limit |
|---|---|---|
| `pnpm lint` | PASS | ESLint completed with zero warnings. |
| `pnpm typecheck` | PASS | `tsc --noEmit` completed. |
| `pnpm test` | PASS: 98 passed, 31 skipped | 21 files passed; 3 hosted integration files skipped. Includes SSR markup regression coverage for Carbon MenuButton. |
| `pnpm test:integration` | SKIPPED: 31 tests | Hosted Supabase identities and an isolated owner test context are unavailable. |
| `pnpm test:e2e` | PASS: 14; 2 owner checks skipped | Public Chromium and Firefox authentication, anonymous workspace redirect, manifest, offline fallback and service worker checks. The new Phase 12 owner test covers the eight modules, Create, route search, mobile More and hydration warnings when enabled; both browser cases skipped because the local owner state is absent. |
| `pnpm build` | PASS | Next.js 16.5.3 webpack production build compiled; TypeScript passed during build; all 65 static pages generated. Carbon v12 feature-flag notices are informational. |

The 14 public browser tests do not cover the protected Phase 12 redesign. The requested nine viewport sizes, both themes, authorized roles, long business data, keyboard workflows, real browser 200% zoom and standalone-mode visual review were not run for the authenticated workspace because `tests/e2e/.auth/owner.json` is absent. No screenshot artifact is claimed. See `docs/phase-12-acceptance.md` and `docs/ui-ux-audit.md`.
# Application-wide UI audit — 29 December 2026

`npm run audit:ui:inventory` discovers routes and interactive source surfaces using TypeScript syntax trees and follows page imports. See [the UI audit report](ui-audit/report.md) and [the route/form verification matrix](ui-audit/verification-matrix.md).

`npm run test:ui` compiles actual UI components into an isolated local harness at port 4175. Its Supabase client, server actions and navigation are test doubles; it cannot submit hosted financial records. Chromium and Firefox exercise 63 component states across ten widths (320, 360, 375, 390, 412, 480, 768, 1024, 1366, 1920px) in both Carbon themes. Protected components use the actual AppShell. Interaction cases exercise rejection, interrupted transport, synthetic success, dynamic rows, filters, account editors and navigation. UI results/artifacts live under ignored `.ui-audit/`; this output directory is separate from ordinary Playwright `test-results`.

`node scripts/capture-ui-evidence.mjs` captures representative current isolated/shell views with the fixture server running. It copies the initial baseline files if they exist. These images contain synthetic data and do not prove authenticated full-page rendering. The generated layout checks wait for finite transitions and reset scroll before screenshots.

`npm run test:e2e` also discovers and visits every page pattern anonymously in both browsers, themes and the same width matrix. These checks verify public rendering and guards only. Owner tests require ignored `tests/e2e/.auth/owner.json`; older write-oriented suites additionally require the explicitly authorized isolated-environment flag. Do not interpret redirects, excluded suites, skipped hosted integration tests or mocked successful responses as protected-page or database acceptance.

The keyboard check contracts an emulated VisualViewport. Physical mobile keyboards, standalone PWA use, screen readers, real uploads/downloads and live submissions remain owner/environment verification items. Final local results are recorded in [validation.json](ui-audit/validation.json).
