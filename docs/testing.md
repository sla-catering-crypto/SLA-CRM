# Testing Foundation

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

The pinned Vitest was updated to 4.1.12 after an audit identified a critical advisory in 4.0.16. The subsequent high-severity dependency audit reported no known vulnerabilities. Local checks after the change: 7 unit tests passed, 5 hosted integration tests skipped, typecheck/lint passed, 6 public E2E tests passed, and production build passed.
