# Phase 11.1 — Critical Runtime Performance Optimization

## Status

**Partial, with the independently implementable local work completed.** Finance list reads, report chart reads, request instrumentation and development bundling were improved and locally verified. Authenticated financial pages, hosted Supabase query timing, owner RPC parity and region alignment could not be measured without an isolated MFA-complete test session and connected hosted diagnostics. No production deployment or hosted database change was performed in this follow-up.

## Measured before and after

The user-provided baseline is from the Next.js development server and reports cold compile, proxy and app time. The after column is a local production build with no authentication state. The after timings are login redirects for protected routes, so the two columns are not a valid apples-to-apples speed comparison and no speedup is claimed for protected CRM screens.

| Route | Before: supplied development request | After: production browser median | Improvement | Browser Supabase requests |
|---|---:|---:|---|---:|
| Dashboard | 11.7 s total; Next 6.4 s, proxy 2.3 s, app 3.1 s | 97.6 ms, redirected to login | Not comparable | 0; authenticated page was not reached |
| Expenses | 4.4 s total; Next 2.5 s, proxy 13 ms, app 1.898 s | 96.1 ms, redirected to login | Not comparable | 0; authenticated page was not reached |
| Transactions | 5.4 s total; Next 2.9 s, proxy 17 ms, app 2.5 s | 90.4 ms, redirected to login | Not comparable | 0; authenticated page was not reached |
| Accounts | 4.2 s total; Next 2.5 s, proxy 16 ms, app 1.685 s | 96.7 ms, redirected to login | Not comparable | 0; authenticated page was not reached |
| Customers | Not supplied | 89.9 ms, redirected to login | No comparable baseline | 0; authenticated page was not reached |
| New booking | Not supplied | 90.8 ms, redirected to login | No comparable baseline | 0; authenticated page was not reached |
| Outside Vanta | Not supplied | 90.3 ms, redirected to login | No comparable baseline | 0; authenticated page was not reached |
| Reports | Not supplied | 89.3 ms, redirected to login | No comparable baseline | 0; authenticated page was not reached |

The production run used seven fresh Chromium browser contexts per route on an already-warm local server. Login median TTFB was 4.8 ms, median DOM ready 85.6 ms, median LCP 100 ms, warm document reload 22.8 ms, 395,152 B JavaScript, 123,704 B CSS and 17 browser requests. Protected requests used 18 browser requests after redirect. No console errors occurred. Seven samples are too few for a useful p95; it is omitted. See `performance-baseline.md` for the full 18-route table.

## Development bundler comparison

With identical source, first-request route compilation was measured using Webpack and Turbopack. These are development cold-compilation measurements, not production runtime timings:

| Route | Webpack first request | Turbopack first request | Observed change |
|---|---:|---:|---:|
| Login | 8,305.2 ms | 1,613.6 ms | 80.6% faster |
| Dashboard | 5,761.5 ms | 506.6 ms | 91.2% faster |
| Customers | 2,650.7 ms | 294.0 ms | 88.9% faster |
| New booking | 1,059.4 ms | 254.0 ms | 76.0% faster |
| Outside Vanta | 2,278.9 ms | 253.0 ms | 88.9% faster |
| Expenses | 1,437.9 ms | 268.0 ms | 81.4% faster |
| Transactions | 1,748.7 ms | 279.0 ms | 84.0% faster |
| Accounts | 2,279.1 ms | 272.0 ms | 88.1% faster |
| Reports | 2,817.7 ms | 285.0 ms | 89.9% faster |

Warm route requests measured 53.9–93.9 ms with Turbopack and 61–111 ms with Webpack. Protected route responses redirected in both runs. Turbopack is the default development command; `dev:webpack` remains available. The production build remains Webpack.

## Changes implemented

- Expense and transaction directories now use database-side filters, search, exact counts and 25-row server pagination. Transaction reference, customer, supplier, account, date, method, amount and movement-type filtering is supported. Linked booking, customer, supplier, profile and reversal lookups are restricted to the visible page. Existing financial amount and reversal calculations still use `Decimal`.
- Account reconciliation history is fetched in 25-row pages rather than loading a large client-paged range.
- The monthly report chart no longer runs the complete financial snapshot 12 times. It loads one bounded 12-month range for service sessions, movements and incurred expenses, then retrieves matching allocations and reversal originals. Monthly totals use `Decimal`; exact formatted strings remain available, and only the chart adapter converts to a number.
- The proxy now avoids a Supabase Auth refresh call for requests without Supabase auth cookies. Requests with cookies still use signature-verified claims refresh, and protected server authorization retains fresh `getUser()` validation and existing active-profile/MFA checks.
- Added correlation IDs and redacted timings for proxy, owner/auth/permission stages, Supabase schema-level requests, workspace bootstrap and selected finance/report routes. Logs exclude credentials, query values, response bodies, customer data, financial values and private object paths.
- Made Carbon work with Turbopack using the package’s precompiled official styles CSS. Production remains on the existing Webpack build path.

## Bottlenecks identified

1. The supplied dashboard development request spent 6.4 s compiling and 2.3 s in proxy work before app execution. A local no-cookie request cannot reproduce the authenticated proxy path.
2. The supplied expenses request spent 1.898 s in application code after a 2.5 s Next.js phase.
3. The supplied transaction request spent 2.5 s in application code after a 2.9 s Next.js phase.
4. The supplied accounts request spent 1.685 s in application code after a 2.5 s Next.js phase.
5. The prior reports chart code called a full historical finance snapshot once per displayed month. It now makes bounded range reads for a single 12-month series.

The same-source development comparison verifies that Turbopack reduces cold route compilation. The production benchmark does not verify the changed authenticated finance/report code because it did not reach those route handlers.

## Database and security

- This follow-up adds no migration and performs no hosted SQL. The earlier Phase 11 migrations 022 and 023 remain as documented; their hosted marker, grant, MFA and index outputs were supplied by the owner and were not independently queried in this session.
- RLS, auth, MFA, role authorization, posting gates, financial writes, audit records and hosted data were not weakened or modified.
- No financial mutation was introduced. Decimal-based formulas were retained and unit tests cover the monthly chart aggregation, including reversal treatment.

## Verification

| Check | Result |
|---|---|
| `npm.cmd run lint` | Passed, zero warnings |
| `npm.cmd run typecheck` | Passed |
| `npm.cmd test` | 107 passed; 31 skipped |
| `npm.cmd run test:integration` | 31 hosted cases skipped because test identities/database execution are unavailable |
| `npm.cmd run test:e2e` | 14 passed; 2 owner-only tests skipped |
| `npm.cmd run build` | Passed on Next.js 16.5.3 with Webpack; 65 static pages generated |
| Production browser profile | Seven samples across 18 routes; no console errors; protected routes redirected |
| Hosted financial page/RPC test | Not run; isolated authenticated owner session unavailable |
| Production Vercel benchmark | Not run; project is not deployed from this workspace |

## Remaining acceptance work

Use an isolated, MFA-complete owner test profile with synthetic records to time expense, transaction, account and report data readiness; record each server query count and duration; compare monthly chart and dashboard RPC results against exact-decimal fixtures; and inspect hosted query plans and region placement. Do not use live customer or financial data for load tests. Keep performance acceptance partial until those authenticated checks pass.
