# Phase 11 Performance Regression Checks

## Local checks before optimization

Pre-change source checks completed on 2026-12-28 local time:

| Check | Result |
|---|---|
| `pnpm lint` | Passed |
| `pnpm typecheck` | Passed |
| `pnpm test` | 98 passed, 31 skipped |
| `pnpm test:integration` | 31 hosted cases skipped |
| `pnpm build` | Passed; 65 static pages generated |

The existing E2E suite's last verified result in `docs/progress.md` is 14 public tests passed and 2 owner-only tests skipped. No pre-change authenticated production browser run was possible because the ignored owner storage state is absent.

## After-optimization checks

The Phase 11.1 follow-up passed ESLint, TypeScript, Vitest and the production build. Vitest reported 107 passed and 31 hosted-only skipped; integration reported all 31 hosted cases skipped. Playwright reported 14 passed and 2 owner-only skipped across Chromium and Firefox. The local production profiler ran seven samples across 18 routes, including transactions and accounts. Results and boundaries are in `docs/phase-11.1-performance-report.md` and `docs/performance-baseline.md`.

Hosted RLS, Auth, RPC parity, financial acceptance, service-worker behavior with an owner session, and role navigation remain separate hosted checks; public-route tests do not substitute for them.

## Browser profiler

`scripts/profile-performance.mjs` runs against the production server, keeps no response bodies, does not print URLs with query parameters, and reports only module labels, timings, status, request counts and transfer totals. Protected route reachability is recorded so a redirect to `/login` cannot be mislabeled as a module performance result. `SLA_PROFILE_STORAGE_STATE` must reference an ignored isolated test state, never a tracked file.
