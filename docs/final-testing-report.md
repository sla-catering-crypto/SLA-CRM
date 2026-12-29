# Final testing report

## Environment and commands

The repository-pinned pnpm 10.31.0 was invoked through `npx.cmd` because pnpm is not on this machine's PATH. This did not alter `package.json` or `pnpm-lock.yaml`. The local runtime was Node.js 26.15.0, while the production target in project instructions is Node.js 24 LTS. There was no authenticated hosted Supabase test session.

| Check | Result |
|---|---|
| `pnpm lint` | Passed with `--max-warnings=0` after the Phase 10 allocation UI and tests. |
| `pnpm typecheck` | Passed. |
| `pnpm test` | 93 passed, 31 skipped; 22 test files, of which 3 are skipped. |
| `pnpm test:integration` | Command passed; all 31 hosted integration cases were skipped because the owner/Auth fixture is not configured. |
| `pnpm test:e2e` | 14 passed across Chromium and Firefox. This covers public sign-in/recovery, unknown route handling, anonymous redirects for workspace routes (including Phase 10 routes), target public auth widths/themes and PWA public assets. |
| `pnpm build` | Passed with Next.js 16.5.3 and Webpack; Next completed its static generation and route trace. Carbon v12 feature-flag notices were informational. |

## What these results verify

- The app compiles and all static routes listed by the production build are generated or server-routed.
- The new XLSX conversion unit test checks the ZIP signature and workbook part strings, header styling/filter/frozen pane structure, formula-like text handling and exact INR text preservation.
- Exact multi-booking allocation unit tests cover paise-safe sums, mismatches, zero and over-range values.
- Public Auth and PWA flows passed in two browsers. Workspace routes reject anonymous access, including the Phase 10 allocation, financial-period, owner-transaction, recycle-bin and system pages.

## What remains unverified

- 31 integration tests did not execute. No authenticated Super Admin, Accountant, Staff, or non-owner browser fixture was available.
- No migration or SQL script was parsed/executed against PostgreSQL by this workspace. The owner supplied marker 021 and an earlier absent-object result; the latest diagnostic result set resolves the expected public tables and RPC signatures. Full RLS/grant/policy/trigger parity remains unverified.
- No hosted RLS denial, MFA RPC, period close/reopen, cross-booking allocation, quotation revision, customer restore, export authorization or financial ledger fixture was run.
- No XLSX was opened with Excel or LibreOffice, and no large dataset export was tested.
- No authenticated Phase 10 viewport/theme matrix, full assistive-technology audit, Lighthouse/Web Vitals profile, upload/download matrix or independent financial reconciliation was completed.
- No database plus private-object restoration or backup failure alert drill was performed.
- Phase 8 budget summary and Edge notification delivery remain unresolved hosted checks; owner-provided SQL output earlier showed the budget aggregation RPC failing with SQLSTATE `42702`, and notification requests returned 404 before the worker was deployed.

No database or production data was changed during this test run. A passing local build or browser redirect suite is not a hosted financial or security acceptance result.
