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

Playwright starts the development server for E2E because the Phase 1 safe-draft flow is intentionally available only in development. Production builds disable local draft persistence until Phase 2 supplies authenticated identity isolation.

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

Phase 1.10 adds no database code, so integration, migration, RLS and financial fixture suites remain inapplicable. `pnpm test:integration` currently exits with no tests.
