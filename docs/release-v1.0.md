# SLA_CRM Release 1.0 Readiness

## Overall status

**BLOCKED**

Critical hosted owner workflows, isolated database/object restoration, Dashboard configuration, and current production-like browser evidence have not passed. Do not deploy or open finance posting.

## Automated checks

Record actual results from this workspace's latest run below. Direct Node entry points are used if the declared package manager is unavailable; this is not reported as a `pnpm` execution.

| Check | Result | Notes |
|---|---|---|
| TypeScript | PASS | `node node_modules/typescript/bin/tsc --noEmit` |
| ESLint | PASS | `node node_modules/eslint/bin/eslint.js . --max-warnings=0` |
| Unit tests | PASS — 57 passed, 21 skipped | 11 files passed; 2 hosted test files skipped |
| Integration tests | BLOCKED/SKIPPED — 21 skipped | No authorized isolated hosted owner identity was available |
| E2E | PASS — 8 public tests | Chromium and Firefox; placeholder Supabase URL points to localhost; public routes, 404, responsive login and headers only; no authenticated workflows |
| Production build | PASS | `node node_modules/next/dist/bin/next build --webpack` |
| Dependency audit | PASS — 0 advisories | `npx pnpm@10.31.0 audit --json`; 661 lockfile dependencies |
| Production-build smoke | PASS — `GET /login` returned 200 | Local `next start`; verified nosniff, frame denial, referrer policy and production HSTS headers |
| Hosted database scripts | Not run in this workspace | Owner must execute read-only scripts in Supabase SQL Editor |
| Backup/restore rehearsal | BLOCKED | No isolated authorized restore target/evidence |

## Database verification

Owner-provided earlier SQL outputs report Phase 3–5 markers 011–015 and their counted objects, selected RPC grants, RLS/policies, storage and constraints present. The owner supplied gate outputs from both Phase 6 scripts, which agree: Phase 4 `true`, updated at `2026-12-27 02:19:06.24945+00`; Phase 5 `false`, updated at `2026-12-27 04:08:56.161774+00`. These are owner-provided raw values, not evidence of successful owner workflows. Other Phase 6 catalog results have not been supplied yet; no fresh database connection was used by this workspace.

## Business workflows and finance

Authenticated synthetic workflows A–G were not run. The Phase 6 local arithmetic fixture expects collections ₹110,000.00, customer outstanding ₹10,000.00, supplier due ₹10,000.00, staff due ₹5,000.00, operating result ₹65,000.00, and closing funds of cash ₹20,000.00 plus bank ₹105,000.00. This is unit-test evidence only, not a posted ledger result.

## Security, UI and performance

Local auth guards, private file routes, RLS migrations, limited-access RPC patterns, and response headers were inspected; non-owner hosted isolation is not proved. Current authenticated responsive and accessibility matrices are unavailable. No LCP/CLS/INP/Lighthouse values were collected. Supabase Auth setting, production callbacks, rate limits, monitoring, and spend alerts need Dashboard/hosting review.

## Backup restoration

Encrypted backup and checksum tools exist, but there is no successful scheduled run, failure alert drill, or isolated database-plus-file restore result. RPO 24 hours and RTO 4 hours are unverified targets.

## Defects fixed

- Removed unreferenced demo/placeholder modules and unused synthetic identity.
- Replaced an owner UUID in anonymous test routes with synthetic UUIDs.
- Improved MFA and reviewed financial/account/policy action failure recovery.
- Removed dashboard wage data truncation caps and quadratic movement matching.
- Added response security headers and private-bill no-cache/referrer controls.
- Added the integrated finance arithmetic fixture and CI integration command.
- Added explicit isolated-environment opt-in before authenticated E2E suites.
- Added root/workspace/global error boundaries and a custom not-found page.

## Remaining manual configuration and risks

1. Run the read-only SQL audit/verify scripts and preserve results.
2. Disable and verify public signup; verify owner MFA, Auth callbacks and rate limits.
3. Provide an isolated hosted project and synthetic owner/non-owner accounts.
4. Pass Phase 3.14 zero-advance/payment booking persistence and Phase 4 acceptance before any finance gate change.
5. Perform complete workflows A–G, exact ledger comparisons, and permission/file isolation tests.
6. Perform an actual encrypted DB and private-object restore rehearsal and failure notification drill.
7. Resolve finance allocation and tax decisions, measure performance/accessibility, and verify monitoring/spend alerts.
8. Obtain owner approval before any production deployment or DNS change.

## Recommended next action

Run `supabase/manual/phase_6_database_audit.sql` and `phase_6_database_verify.sql` in Supabase SQL Editor, then set up an isolated non-production environment for the blocked owner acceptance and restore rehearsal. Keep the live posting gates unchanged until that evidence passes.
