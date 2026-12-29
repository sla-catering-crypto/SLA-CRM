# SLA_CRM Phase 11 — Final Performance Report

## Status

**Partial.** Local optimizations and locally runnable regression checks are complete. The owner supplied hosted structural verification for migrations 022/023, grants, MFA guard and indexes. Authenticated financial parity, authenticated page profiling and region analysis remain unverified. This assistant did not access or modify the hosted database, and no production deployment was made.

The later Phase 11.1 follow-up adds server pagination to expense and transaction lists, a bounded monthly chart loader, Turbopack compatibility, correlation-aware timing and an expanded 18-route local profile. See [phase-11.1-performance-report.md](phase-11.1-performance-report.md) for its separate measurements and acceptance limits; it does not supersede the earlier dashboard RPC verification boundary.

## Actual bottlenecks and changes

1. The owner dashboard called `loadFinanceSnapshot`, which paged all matching historic movements, expenses, bookings, sessions, allocations, reconciliations, and bill attachments. Each dataset could add serial 1,000-row pages even though the dashboard shows only a small summary and recent activity. Migration 023 and a read-only owner/AAL2 RPC now provide a bounded summary and five recent movements. The original exact read model remains the fallback until the hosted migration is installed and parity is verified.
2. Repeated Server Component auth-context/profile/permission checks now share a React request-scoped cache. The proxy uses verified `getClaims()` for cookie refresh. Protected page, action, and upload authorization retains fresh `getUser()` verification for Auth-side revocation, followed by active-profile, role, permission and MFA checks where required.
3. Automatic prefetch is disabled on data-bearing navigation links to avoid eager protected route requests.
4. Carbon Charts CSS is imported by chart components instead of the root layout. The local login CSS transfer fell by 14.9%; the measured initial JavaScript transfer was effectively unchanged.
5. Added opt-in, server-only Supabase request timing with schema-level labels. It excludes request/response content, query values, tokens, customer values, financial values and private object paths.
6. Migration 022 conditionally adds only three ordered-list indexes when a valid equivalent index is absent. Migration 023 adds the guarded summary RPC. The owner-supplied verification row reports both markers present, RPC present, anon execution false, authenticated execution true, explicit MFA check true, SECURITY DEFINER true, and all three named indexes ready/valid.
7. The first SQL Editor attempt exposed a guard bug: `to_regprocedure('private.active_owner()')` checks for an exact zero-argument signature, while the existing function is `private.active_owner(boolean)` with a default argument. The migration now checks that exact boolean signature and calls `private.active_owner(true)` explicitly. This retains the MFA guard.

## Before and after measurements

The browser profile used the local optimized Next.js production build at `127.0.0.1:3100`, Chromium headless and seven fresh contexts per route. The before and after runs had no authenticated storage state. The measurements for protected routes are login redirects in both runs, not timings for the named CRM pages. Seven samples support medians and observed maxima, not a useful p95.

| Operation | Before median | After median | Observed change |
|---|---:|---:|---:|
| Login | 84.2 ms | 78.6 ms | -5.6 ms |
| Dashboard request | 96.3 ms | 88.1 ms | -8.2 ms, login redirect |
| Customers request | 93.1 ms | 89.9 ms | -3.2 ms, login redirect |
| New booking request | 112.3 ms | 88.4 ms | -23.9 ms, login redirect |
| Booking details request | 102.0 ms | 87.4 ms | -14.6 ms, login redirect |
| Booking confirmation | Not measured | Not measured | Requires authenticated synthetic owner fixture |
| Outside Vanta request | 107.3 ms | 87.4 ms | -19.9 ms, login redirect |
| Staff request | 103.9 ms | 89.9 ms | -14.0 ms, login redirect |
| Finance request | 96.5 ms | 87.9 ms | -8.6 ms, login redirect |
| Expenses request | 92.7 ms | 86.4 ms | -6.3 ms, login redirect |
| Suppliers request | 92.6 ms | 85.1 ms | -7.5 ms, login redirect |
| Calendar request | 93.4 ms | 87.1 ms | -6.3 ms, login redirect |
| Budgets request | 91.1 ms | 105.6 ms | +14.5 ms, login redirect |
| Reports request | 94.5 ms | 91.6 ms | -2.9 ms, login redirect |
| Documents request | 105.0 ms | 88.9 ms | -16.1 ms, login redirect |
| Notifications request | 99.7 ms | 97.5 ms | -2.2 ms, login redirect |
| Settings request | 113.0 ms | 85.5 ms | -27.5 ms, login redirect |
| Initial login JavaScript transfer | 394,791 B | 394,773 B | -18 B, effectively unchanged |
| Initial login CSS transfer | 144,833 B | 123,303 B | -21,530 B (14.9%) |
| Login browser requests | 18 | 17 | -1 request |
| Login warm full-document reload | 36.0 ms | 17.9 ms | -18.1 ms |
| Login LCP | Not captured | 84 ms | No comparable baseline |

Differences in the protected-route rows are timing observations for the same redirect path. They do not prove an authenticated page speed-up. The budgets route was slower in this small sample. No route p95 is reported. The 84 ms LCP is local only; INP and CLS were not measured. The reported 4–6 second hosted experience has not been reproduced in this environment.

### Database requests

Source inspection counted a minimum of 13 Supabase operations before the optimization for an owner dashboard with empty/small result sets: four operational reads, eight finance snapshot calls, and one budget RPC. The installed RPC path is expected to use six: four operational reads, one summary RPC, and one budget RPC. This expected 13-to-6 reduction is source-derived, not measured. The hosted structural verifier confirms the RPC is installed, but authenticated call timing, response payload size, page-count comparison and financial parity have not been measured.

## Tests and production build

`pnpm` was not on the active shell PATH. The equivalent project-local binaries were run directly from `node_modules/.bin`.

| Check | Result |
|---|---|
| ESLint | Passed, zero warnings |
| TypeScript | Passed |
| Unit tests (latest Phase 11.1 run) | 107 passed, 31 skipped |
| Integration tests | 31 skipped; these need hosted test identities/database access |
| Playwright E2E | 14 passed across Chromium and Firefox; 2 owner-only tests skipped because no isolated MFA owner state exists |
| Production build | Passed on Next.js 16.5.3; 65 static pages generated |
| Local production profile | Latest run: seven samples across 18 routes; zero browser console errors; protected routes redirected to login |
| Hosted SQL structure | Owner-supplied verification: markers 022/023, function/security/grants and all three indexes passed |
| Authenticated RPC/financial parity | Not run; no isolated synthetic owner fixture was available |
| Hosted financial acceptance | Not run; no synthetic authenticated owner fixture was available |

The E2E pass exercised public login/recovery layouts, workspace redirects, both Carbon themes, responsive widths in the existing public tests, and public PWA/offline behavior. It did not verify authenticated booking, payment, account, report, role, upload or database workflows.

## Migration and exact Supabase SQL Editor sequence

The local migration markers are `20261228002200` and `20261228002300`. The owner supplied a one-row hosted status result confirming both markers, the RPC/security checks and all three indexes. This workspace has no direct hosted database connection; treat this as owner-reported structural verification, not independent verification of runtime behavior.

1. The owner-reported status row confirms markers 022/023 and the expected structural objects. Do not rerun either installer.
2. Run [performance_status.sql](../supabase/manual/performance_status.sql) by itself only if you need to reconfirm the status. The full diagnostics remain in [performance_verify.sql](../supabase/manual/performance_verify.sql).
3. With an isolated authorized MFA owner test profile, compare the RPC to the existing read model using synthetic cases for completed sessions, refunds and reversals, direct allocations, incurred expense, and outstanding balances. Verify recent transaction links use the movement UUID. Do not run an owner-guarded RPC from the SQL Editor as proof of an authenticated `auth.uid()` session.

The first 023 attempt stopped in its initial guard before creating the function or writing marker 023. The corrected script was subsequently installed according to the owner-supplied markers and verification output. If future output differs, stop for manual review rather than editing markers to hide drift.

Index rollback is documented at the end of `performance_indexes.sql`; only remove indexes proven to belong to 022 and then remove its marker in the same reviewed transaction. For 023, first return the app to the fallback, then revoke and drop only `public.get_dashboard_finance_summary(date,date)` and remove marker 023 after confirming ownership. No customer or ledger records are changed. The owner reports successful hosted SQL installation and structural verification; authenticated RPC execution and result parity remain manual gates.

## Security and financial integrity

- No RLS, MFA, role, posting gate, mutation RPC, transaction, audit history, or financial record was changed.
- The dashboard RPC is read-only, returns `numeric` values as text, requires `private.active_owner(true)` and does not return customer details. The owner-reported verifier confirms the explicit MFA call, SECURITY DEFINER, anon denial and authenticated grant. The TypeScript parser rejects malformed money strings and requires transaction UUIDs.
- Existing booking, customer, expense, payroll and finance read models retain exact decimal behavior. The dashboard fallback remains available until authenticated hosted parity succeeds.
- The index migration does not touch records and refuses a known installed marker. The RPC migration verifies dependencies and grants before writing its marker.
- No Docker, database reset, dependency install, or production deployment was used.

## Remaining blockers and next actions

1. Run authenticated synthetic owner parity for the hosted RPC against the existing read model, then verify the dashboard consumes it without errors.
2. Keep existing financial posting gates unchanged until their independent Phase 3.14/4/5 owner checks pass.
3. Re-run `pnpm perf:profile` against the deployed host using an isolated MFA-complete test identity, and capture authenticated dashboard, customers, booking, finance and settings data-ready timings. Report cold/warm p50/p95 with enough samples.
4. Obtain Supabase project region and Vercel Function region from their Dashboards. Compare supported regions before proposing a setting; do not assume a Mumbai database or change the region automatically.
5. Capture production Core Web Vitals, server RPC timings, full query plans, index usage, real payload sizes, and React Profiler traces. Then decide whether to optimize historical report read models or table rendering.
6. Run owner MFA, role/RLS, financial fixture, import/export, protected upload, PWA installation/update and backup restoration tests. Existing integration and owner E2E skips remain unresolved.

## Files changed for Phase 11

- Authentication/profiling: `src/lib/auth/owner.ts`, `src/proxy.ts`, `src/lib/supabase/server.ts`, `src/lib/performance/supabase-fetch.ts`.
- Dashboard: `src/features/dashboard/read-model.ts`, `src/features/dashboard/dashboard.tsx`, `src/features/finance/read-model.ts`.
- UI loading: dashboard/budget/report chart components and navigation components with opt-out prefetch.
- Database: migrations 022/023 and the four `supabase/manual/performance_*.sql` scripts.
- Verification/docs: `scripts/profile-performance.mjs`, `tests/unit/performance-instrumentation.test.ts`, baseline/optimization/database/cache/regression/final report docs, progress, architecture, known issues and `.env.example`.

## Rollback

The local working tree contains earlier uncommitted phase work as well as Phase 11. Do not reset the branch or restore all tracked files. Review and revert only Phase 11 hunks/files if a local optimization causes a regression. Database rollback is limited to the exact 022 index set and the 023 summary RPC as described above. No production rollout occurred.
