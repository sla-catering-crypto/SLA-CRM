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
