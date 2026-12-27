# Phase 2 — Completion Report

## Status

**Partial.** Local application and SQL foundations are prepared. Hosted installation, owner creation, security verification, automatic backup activation and a sample restore remain blocked by missing hosted administrative access and backup infrastructure. Phase 3 has not started.

## Implemented

- Supabase Cloud-only SSR/browser clients and cookie refresh proxy.
- Owner login/logout, password recovery/reset, TOTP MFA enrollment and verification, active-profile and AAL2 workspace authorization.
- Owner identity-scoped safe draft recovery and best-effort active draft deletion at workspace logout.
- Audited business-name update function and settings UI.
- Ten timestamped SQL migrations, consolidated SQL Editor installer, guarded owner bootstrap, RLS assertion SQL, and anonymous integration test foundation.
- Encrypted database and private-object backup and verification scripts, a disabled GitHub Actions schedule/failure issue workflow, and hosted setup and recovery runbooks.

## Files Created

`src/lib/auth/`, `src/lib/supabase/`, `src/features/auth/`, `src/app/login/`, `src/app/mfa/`, `src/app/auth/callback/`, `src/proxy.ts`, `supabase/migrations/`, `supabase/install_phase2.sql`, `supabase/owner-bootstrap.sql`, `scripts/backup-cloud.mjs`, `scripts/verify-cloud-backup.mjs`, `.github/workflows/cloud-backup.yml`, `docs/supabase-cloud-setup.md`, `docs/backup-recovery.md`, and Phase 2 tests.

## Files Modified

`AGENTS.md`, `.env.example`, `package.json`, `pnpm-lock.yaml`, workspace layout/header, booking safe draft integration, settings page, architecture, decisions, requirements, progress and browser configuration. Pre-existing Phase 1.10 work was preserved.

## Database Changes

**Prepared only; none applied.** Migrations define schema foundation, role catalog, profiles, business settings, preferences, append-only audit table, mutation request keys, owner/AAL2 RLS, a private bill bucket with no object access policy, and guarded database functions. The owner bootstrap remains separate and requires the verified Auth UUID matching the authorized owner address.

## Security Changes

The browser uses only the publishable key. Server and SQL authorization recheck active owner status and MFA assurance. Signup is absent from the UI; disabling it in Supabase Dashboard remains mandatory. Direct profile, audit, business-settings and bill-object mutation is denied by the prepared grants/policies. Public errors avoid account enumeration. No credential was committed. A password shared through chat was not used or stored and should be replaced with a generated Dashboard password.

## Test Results

| Check | Result |
|---|---|
| TypeScript | Passed locally after Phase 2 code changes. |
| ESLint | Passed locally after Phase 2 code changes. |
| Unit tests | 7 passed; 5 hosted integration cases skipped. |
| Integration tests | 5 hosted anonymous RLS cases skipped because migrations are not installed. |
| E2E tests | 6 passed in Chromium and Firefox: public pages, anonymous redirects, 5 widths × 2 themes. Authenticated owner flows unavailable. |
| Production build | Passed locally after Phase 2 application changes. |
| Dependency audit | No known vulnerabilities after Vitest 4.1.12 update. |
| SQL policy tests | Prepared, not run against hosted project. |
| Backup/restore | Backup scripts prepared; no backup or sample restore executed. |

## Acceptance Criteria

| Criterion | Result |
|---|---|
| One verified Super Admin and public signup disabled | BLOCKED on Dashboard configuration and bootstrap. |
| MFA, session protection and owner recovery | IMPLEMENTED locally; hosted end-to-end verification pending. |
| Anonymous/non-owner records and files denied | SQL prepared; hosted test pending. |
| Audit/idempotency foundations | SQL prepared; hosted test pending. |
| Independent encrypted backups, failure monitoring and sample restore | Scripts and disabled workflow prepared; operational activation, alert drill and restore pending. |

## Remaining Issues

Hosted schema/migration history is not yet inspected. No authenticated CLI or Dashboard session is available in this workspace. No owner Auth UUID is available. Hosted Auth settings, synthetic non-owner identity, backup secrets/destination, alert channel and isolated restore environment are absent. Existing Phase 1 workspace E2E tests require an owner storage-state fixture after MFA and are excluded from anonymous runs.

## Manual Verification

Follow `docs/supabase-cloud-setup.md`: review hosted objects/history, configure Auth, install approved SQL, create a verified Dashboard owner user with a new generated password, run the guarded bootstrap, then test login/MFA/recovery, RLS and private files with synthetic users. Follow `docs/backup-recovery.md` for independent backup, failure alert and isolated restore verification.

## Next Phase

Finish and verify Phase 2. Do not begin Phase 3 until all Phase 2 acceptance criteria pass.

## Overall Progress

Phase 0, 1 and 1.10 are recorded complete. Phase 2 is in progress and cannot be declared complete from local-only checks.

## Revalidation on 26-12-2026

- The three required environment variable names are present in ignored `.env.local`; the configured project URL matches the approved project. A read-only request to the hosted Auth settings endpoint returned HTTP 401 `Invalid API key`. The key value was not recorded. Correct it from Supabase Dashboard before attempting owner login or hosted Auth verification.
- `pnpm lint`, `pnpm typecheck`, 7 unit tests, all 6 public E2E tests (Chromium and Firefox), `pnpm build`, and `pnpm audit --prod` passed using Node 24.24.0 and pnpm 10.31.0. Five hosted RLS integration tests remain skipped.
- The consolidated install script regenerated with no content diff. No hosted schema/history query or database mutation was made because Supabase CLI is unavailable and no authenticated Dashboard session is connected. Migrations remain prepared and unapplied.

## Follow-up after operator installation

The owner reports running `install_phase2.sql` and seeing tables created; this has not yet been verified against `app_schema_versions`. The `.env.local` publishable key was corrected, and a read-only request to the approved project's Auth settings endpoint now returns HTTP 200. That response reports `disable_signup=false`, so public signup remains a required Dashboard change. Owner login and profile bootstrap are still unverified.
