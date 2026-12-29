# SLA_CRM Phase 11 Performance Optimizations

## Implemented locally

- Changed the cookie-refresh proxy to Supabase's signature-verified `auth.getClaims()` path. Protected server work retains `auth.getUser()` so Auth can enforce session revocation; `React.cache()` removes duplicate calls inside one render.
- Wrapped the request auth context and permission evaluation in React `cache()`. This deduplicates matching work inside one React request only; it is not a cross-user or persistent authorization cache.
- Kept fresh Auth-server checks in the two sensitive image/bill upload handlers, followed by the existing active Super Admin profile and MFA checks. File validation, private Storage policies, and database permission checks remain in force.
- Added opt-in server-side Supabase timing. Set `SLA_PERF_LOG=1` locally or in a reviewed deployment environment to log schema-level operation labels, method, status and duration. It never logs request bodies, query parameters, JWTs, customer values, financial values, or private object paths.
- Added a dashboard finance-summary RPC and matching read model. It uses PostgreSQL `numeric` aggregation, preserves the existing provisional formulas, calls `private.active_owner(true)` to recheck active Super Admin plus AAL2 in the database, and returns only summary values and five recent movement rows. The owner supplied a hosted status row confirming migration 023 and its security/index checks. The app retains the original exact read model as a fallback if the RPC fails.
- Moved Carbon Charts CSS out of the root layout and into chart components. Login and non-chart pages no longer need the chart stylesheet in their initial CSS set.
- Disabled automatic prefetch on the module, mobile, settings, and finance navigation links. This prevents the visible shell from eagerly requesting multiple protected data pages at once.
- Added a local production browser profiler (`pnpm perf:profile`) with cold-context and warm document-reload timings, request counts, JS/CSS transfer sizes, route reachability, LCP when available, and error counts.

## Root causes found

`src/features/finance/read-model.ts` loads eight independent datasets in parallel, but seven datasets use a loop that pages through all matching historical rows in serial batches of 1,000. The default owner dashboard calls this full report read model even though it renders a small number of summary figures and five recent transactions. Its minimum is eight finance requests; each additional 1,000 rows in any paged dataset adds another sequential request. The dashboard also starts four operational reads and the budget RPC. This is a clear data-volume scaling risk in source, but hosted latency and actual batch counts have not been measured.

The module sidebar renders many protected links. Default Next.js Link prefetch can start data requests for more than one destination when links enter the viewport. Navigation now opts out of that eager behavior. No public or cross-user response cache was added.

## Authenticated parity boundary

Migration 023 uses exact numeric aggregation and the same session service date (`Asia/Kolkata`), customer balance, reversal, expense and allocation formulas used by the current JavaScript read model. It remains unverified against hosted financial fixtures. The frontend retains the prior read model as a fallback and does not enable posting, modify RLS, or change business rules. Hosted SQL Editor review and a controlled owner-only synthetic parity test are still required before claiming the dashboard RPC is production-verified.

## Phase 11.1 follow-up

- The expense and transaction routes now issue server-side filtered, exact-count queries for 25 rows at a time. Page-specific reference lookups are limited to the visible movements. Account reconciliation history also uses a 25-row server range.
- Reports now load the dashboard chart's last 12 months once. Completed session revenue, date-scoped movements and incurred expenses are queried in parallel; matching session allocations and reversal originals are fetched in bounded ID chunks. Aggregation uses `Decimal`. The complete report dataset still has a separate historical read model and is not claimed to be bounded by this change.
- `scripts/profile-performance.mjs` now includes transactions and accounts as individual routes. A seven-sample local production run is recorded in `performance-baseline.md`; without owner storage state, all protected page values remain redirect timings.
- Turbopack is the default development server after verifying Carbon React, Charts, PDF/XLSX server boundaries, PWA assets and custom Next config. Carbon's official precompiled `@carbon/styles/css/styles.css` resolves the Sass forwarding issue. Webpack remains available through `dev:webpack` and is still used for production builds.
- Exact production and development measurements, the non-comparable before/after explanation, tests and remaining authenticated acceptance are in [phase-11.1-performance-report.md](phase-11.1-performance-report.md).
