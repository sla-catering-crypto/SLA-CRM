# Phase 13 Security Acceptance

## Checklist

| Area | Result | Evidence / remaining action |
|---|---|---|
| 13.1 Security inventory | Implemented locally | `security-inventory.md`; source route/action/schema counts. Hosted catalog query remains owner-run. |
| 13.2 Authentication | Partial | Permission-RPC failure now denies. Signup, owner recovery, MFA enrollment and dashboard settings are not independently checked. |
| 13.3 Super Admin | Partial | Owner-supplied output confirms marker 028, active-owner/AAL2/recent-TOTP helper source, and anon-denied/authenticated-granted execution. Synthetic recent-MFA deletion is pending. |
| 13.4 RBAC | Partial | Fail-closed shared access and matrix documented. Phase 9 operation coverage and synthetic role tests remain incomplete. |
| 13.5 Database | Partial | Owner-supplied outputs confirm markers 026–028, repaired Recycle Bin RPC ordering, and recent-MFA helper grants/source. Runtime list/delete, full RLS and role behavior remain pending. |
| 13.6 API/actions | Implemented locally | Server guards reviewed; Origin checks and bounded POST bodies added; Server Action body cap remains 1 MiB. Hosted regression pending. |
| 13.7 Secrets | Partial | `.env.example` cleaned; `.env.local` ignored; service/admin clients server-only. Gitleaks/TruffleHog unavailable; no credential rotation performed. |
| 13.8 Finance | Preserved | No ledger rows, financial calculations or posting gates changed. Hosted concurrency and acceptance pending. |
| 13.9 Storage/docs | Partial | Byte caps, private bucket code review and all-private-bucket backup implementation. Hosted policy/access and restore pending. |
| 13.10 Sessions | Partial | Live `getUser`, active profile and AAL2 paths remain. Inactivity timeout and isolated multi-user session revocation are not proven. |
| 13.11 PWA/storage | Implemented locally | Public-only cache and allowlisted expiring draft; generic push copy enforced. Logout/shared-device tests and live push pending. |
| 13.12 HTTP/browser | Implemented locally | Nonce CSP, frame-safe same-origin PDF, no-store private/HTML responses and relevant response headers. Staging/CDN verification pending. |
| 13.13 Rate limits | Partial | Auth provider settings and app-wide distributed limits not independently verifiable. No process-local limiter added. |
| 13.14 Dependencies | Verified locally | 722 dependencies, 0 audit advisories; production build passes. Full secret scanner unavailable. |
| 13.15 Audit/monitoring | Partial | Immutable audit controls remain; no external monitor or backup alert has been exercised. |
| 13.16 Backup/recovery | Partial | Script covers all private buckets; schedule is disabled; no actual restore rehearsal. |
| 13.17 Regression testing | Local suites | Results are reported below. No hosted test identities or production probing used. |
| 13.18 Final report | Completed | `security-audit.md` and supporting reports provide findings, evidence and open risks. |

## Security regression results

| Check | Result | Scope / limit |
|---|---|---|
| TypeScript | Passed | `tsc --noEmit`. |
| ESLint | Passed | Full repository; `--max-warnings=0`. |
| Unit tests | 128 passed, 31 skipped | 27 test files passed and 3 hosted-only files skipped. |
| Integration tests | 31 skipped | Hosted RLS and finance suites require an isolated hosted database and test identities. |
| Playwright | 160 passed, 6 skipped | Full Chromium and Firefox run. Skips are three owner-only Phase 12 checks per browser because no authenticated MFA storage state is present. Every discovered route was checked for its anonymous boundary; this does not verify protected route composition or mutations. |
| Focused security Playwright | 5/5 passed | CSP nonce delivery, public auth, cross-origin POST denial, public route redirects, responsive/theme auth pages. Included in the full suite. |
| Production build | Passed | `next build --webpack`, Next.js 16.5.3; all 65 generated pages completed. |
| Dependency audit | Passed | pnpm 10.31.0 audit: 722 dependencies, zero advisories. No dependency update was made. |
| Backup scripts | Passed syntax check | `node --check` on backup and verifier scripts. No backup command ran. |
| Secret scanning | Not available | Gitleaks and TruffleHog are not installed. `.env.local` was not printed or copied; `.env.example` was inspected and cleaned. |
| Database/security SQL | Owner-supplied structural checks | Markers 026–028, Recycle Bin RPC source/grants, recent-MFA helper source/grants, and enabled audit trigger were supplied. Runtime deletion and broad RLS/role acceptance remain unverified. |

### Local production performance comparison

Three Chromium samples per route were collected from production builds before and after Phase 13 using the reversible pre-change checkpoint and the current build. Both runs had no authenticated storage state. Thus, protected paths measure redirects to login. Three samples do not support p95 claims.

| Measure | Before | After | Difference |
|---|---:|---:|---:|
| Login navigation median | 87.8 ms | 96.4 ms | +8.6 ms |
| Login warm document reload median | 26.5 ms | 68.0 ms | +41.5 ms |
| Login median TTFB | 6.9 ms | 12.7 ms | +5.8 ms |
| Login median LCP | 92 ms | 108 ms | +16 ms |
| Login JavaScript transfer | 397,096 B | 396,272 B | -824 B |
| Login CSS transfer | 127,989 B | 127,989 B | No change |
| Dashboard route request median | 102.0 ms | 102.8 ms | +0.8 ms; both are login redirects |
| Browser console error samples | 0 | 0 | No errors observed |

The nonce CSP requires request-time HTML and adds a small local login-path cost. Warm reload and LCP differences are noisy in a three-sample local run; they do not establish a production regression. Repeat with more samples and an authenticated isolated profile before making a performance claim. The expanded detail is in `security-audit.md`'s scope/limitations; no authenticated timing was available.

Hosted database verification, authenticated owner flows, Admin/Accountant/Staff tests, backup execution, alert testing, restore, external monitoring and production latency remain explicitly unverified.

## Manual completion required

1. Keep the supplied structural output with the acceptance record. Do not reinstall Phase 12.4 or rerun repair 027.
2. In an isolated hosted environment, test the Recycle Bin page and recent-TOTP permanent deletion against a synthetic dependency-free record; verify anonymous/non-owner denial and audit preservation.
3. Test anonymous, owner, Admin, Accountant, Staff, inactive and pending-invitation behavior for the broader application.
4. Verify Supabase signup/callback/MFA/rate-limit settings and deployment CSP/HTTPS/secret scopes.
5. Approve and enable backups only after destination/retention review; test failure alert and an isolated full database-plus-private-object restore.
