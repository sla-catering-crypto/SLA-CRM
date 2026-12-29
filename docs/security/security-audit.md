# SLA_CRM Phase 13 Security Audit

## Status

**Implemented locally; hosted validation blocked.** This is a defensive source and local test audit. It does not establish production security, hosted database state, or a successful restore. No hosted SQL, Auth setting, posting gate, user record, object, or deployment was changed.

## Scope and evidence

Reviewed repository instructions and development plan revision 1.2; app routes, server actions, auth clients, Next Proxy/config, PWA storage, upload/download/export handlers, migration source, backup tooling, Edge Functions and CI. Source inventory: 70 page modules, 9 Route Handlers, 16 Server Action modules, 28 migration files, 54 declared tables, 139 declared function names, 3 application private buckets and 2 Edge Functions. The exact hosted function signatures and effective grants are emitted by `supabase/manual/phase13_security_verification.sql`.

Local evidence:

- TypeScript check, ESLint, unit tests, integration tests, Chromium/Firefox public E2E and production build are recorded in `phase-13-acceptance.md`.
- Chromium confirmed a fresh CSP nonce on the response and matching nonce on rendered scripts; public sign-in and recovery remained usable; a cross-origin document POST was denied.
- `pnpm audit --json` through pnpm 10.31.0 reported 722 packages and 0 advisories.
- SQL migrations and verification scripts were reviewed as source only. No local PostgreSQL or hosted SQL test ran.
- An encrypted pre-change source archive is at `artifacts/security-checkpoints/pre-phase-13-20261229.tar.gz`; it excludes `.env.local`, `.git`, dependencies, and build/test caches.

### Performance check

The production profile was run three times per route against the before checkpoint and after build. Both had no authenticated storage state; protected URLs therefore measured login redirects. Login median was 87.8 ms before and 96.4 ms after (+8.6 ms); median LCP was 92 ms and 108 ms (+16 ms); median JavaScript transfer fell by 824 bytes, and CSS transfer was unchanged. The dashboard redirect median was 102.0 ms before and 102.8 ms after. No browser console errors occurred in either run. Warm reload medians were 26.5 ms before and 68.0 ms after, but this is a small, noisy local sample and requires a larger controlled rerun. No p95 is claimed from three samples. The CSP now requires request-time HTML, so some small server/render cost is expected; no authenticated production performance conclusion can be drawn.

## Findings

| ID | Severity | Finding and impact | Remediation | Verification and remaining risk |
|---|---|---|---|---|
| SEC-01 | High | Hosted Auth signup, RLS, role isolation, Storage policies and owner workflows have not been independently verified. A role or policy mismatch could expose business or financial data. | Added a read-only catalog verifier. Kept app-side and SQL-side owner guards. | Local source only. Owner must run diagnostics and isolated synthetic owner/non-owner checks. |
| SEC-02 | High | The scheduled encrypted backup has not run and no database-plus-object restore has passed. | Backup script now inventories and encrypts every private bucket, not only bills; verifier accepts the new manifest and legacy format. | Code and syntax checks only. Workflow remains disabled; credentials, artifact policy, alert test and restore remain open. |
| SEC-03 | Medium | Migration 026's recent-MFA helper compared `auth_time`; a password session timestamp can be older than a subsequently verified TOTP, explaining the Recycle Bin permanent-delete denial. | Forward migration 028 requires a recent `totp` `amr` timestamp, AAL2 and active owner. | Owner-supplied output confirms marker 028, helper source and grants. Synthetic deletion still needs runtime confirmation; do not yet claim the hosted UI is fixed. |
| SEC-04 | Medium | Login and shared workspace access had a Super Admin exception when `has_permission` errored, contrary to default-deny. | Removed the exception and permission-list fallback. Every role now needs an affirmative database permission result. | Unit regression covers true, false and RPC-error outcomes; hosted permission behavior remains unverified. |
| SEC-05 | Medium | No CSP was active, and `X-Frame-Options: DENY` conflicted with same-origin PDF previews. Camera access was globally disabled despite authorized file capture. | Added per-request nonce CSP, `frame-ancestors 'self'`, `SAMEORIGIN`, and first-party-only camera policy. CSP allows app/Supabase connections, Carbon fonts, local/blob/data images, workers and same-origin PDF frames. | Chromium public route and theme checks pass. Production hosting/CDN policy and authenticated PDF preview need staging verification. |
| SEC-06 | Medium | Upload handlers parsed full multipart bodies before checking the declared file size, and cookie-authenticated document issuance had no explicit Origin guard. | Added same-origin checks plus streamed byte caps (5 MiB + 64 KiB for payment images; 10 MiB + 64 KiB for bills; 16 KiB for JSON document requests). Next Server Actions explicitly retain the 1 MiB body cap. | Unit byte-cap tests and public cross-origin E2E pass. Platform-wide rate limiting and deployment body limits remain separate checks. |
| SEC-07 | Low | The service worker accepted title/body fields from any push payload, which could put private text on a lock screen. | Service worker now always displays fixed generic text and tag. | Static unit regression passes; live push delivery was not run. |
| SEC-08 | Informational | `.env.example` contained one unassigned long token-shaped line. `.env.local` also has server-only VAPID variable names but is ignored by Git. | Removed the unassigned line; kept placeholders only. No values were copied into this report. | `.env.local` is ignored. Gitleaks/TruffleHog were not installed, so an independent repository secret scan remains unverified. |
| SEC-09 | Medium | Provider-wide rate limits for Auth, invitations, exports and expensive reports cannot be proven from repository code; process-local limits would not work across serverless instances. | Kept Supabase Auth as the credential boundary; added request size caps and fixed database batch caps where present. No process-local limiter was added. | Owner must review Supabase Auth and deployment-provider limits in staging. Distributed app-level limits remain open. |
| SEC-10 | High | Phase 9 roles are not a complete role-aware workflow: many legacy mutation, finance, document, export and notification paths remain Super Admin-only or incomplete. | Documented actual boundaries and did not grant new roles from the UI. | Owner/Admin/Accountant/Staff isolated workflow and revocation suite remains required before enabling those workflows. |

## Area summary

| Security area | Before | After | Verification |
|---|---|---|---|
| Authentication | Permission RPC errors could admit an active owner into workspace. | Fail-closed for every role; owner-supplied output confirms marker/helper for fresh TOTP. | Unit test; hosted Auth settings and synthetic recent-MFA deletion remain pending. |
| Authorization | Owner guards and database checks present; Phase 9 operation coverage incomplete. | Local permission fallback removed; owner-only legacy boundary retained. | Code and public E2E only; isolated identities pending. |
| Database | Owner-supplied markers 026–028, Recycle Bin RPC and MFA helper definitions/grants. | Added read-only phase13 verifier and forward MFA repair. | Structural checks are owner-reported; synthetic page/delete, broad RLS and role tests remain pending. |
| Financial integrity | Exact-decimal, idempotent RPC patterns exist; gates remain owner-reported, not independently checked. | No posting gate or financial history changed. | Unit fixtures only; hosted synthetic workflows pending. |
| Storage | Private-bucket source policies and signed access exist; non-owner denial and full backup coverage unverified. | Byte caps; backup enumerates every private bucket. | Local checks; hosted RLS/object and restore pending. |
| Browser/PWA | Public-asset-only cache, but payload text was accepted. | Generic lock-screen content and nonce CSP. | Chromium and unit tests; real push pending. |
| Dependencies | Package audit not recorded in Phase 13. | Audit found 0 advisories across 722 dependencies. | Registry audit; no dependency changes. |
| Backup | Bills-only backup code; inactive workflow. | Format 2 backs up all private buckets, retains v1 verification. | No credentials, scheduled run, failure alert or restore evidence. |
| Monitoring | Redacted request timing exists; no external alert integration verified. | No new sensitive logging; audit docs and manual checklist added. | Owner supplied the enabled `audit_logs_immutable` trigger definition (`tgenabled = O`). Production monitoring and backup alert configuration remain pending. |

## Recommendation

**Do not declare production readiness from this audit.** Keep privileged/financial operations behind the current gates until the owner verifies signup settings, migration markers 027/028, RLS and Storage with isolated identities, role behavior, Auth rate limits, backup alerting, and an isolated database-plus-private-object restore. Do not deploy automatically.
