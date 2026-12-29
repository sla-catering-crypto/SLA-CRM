# Deployment Preparation — Vercel and Supabase Cloud

This is a preparation guide. It does not authorize deployment or DNS changes.

## 1. Repository and CI

Review the release commit and lockfile. CI must run frozen pnpm install, lint, typecheck, unit tests, integration tests, build, and public E2E. Hosted integration credentials must target an isolated non-production project only.

## 2. Vercel

Create or review the SLA CRM Vercel project, select Node 24 LTS, pnpm 10.31.0, and the reviewed production branch. Configure the three application variables for Development, Preview, and Production with the correct values for each environment. Keep credentials in Vercel's encrypted environment settings. Do not expose service-role or database owner credentials to Next.js browser variables.

## 3. Supabase

Use the existing Supabase Cloud project. Confirm Auth site URL/callback and recovery redirect configuration for the intended origin. Disable public signup. Review the migration history and run the read-only Phase 6 audit/verify scripts. Apply only an individually reviewed, authorized migration after checking its dependencies; do not use Docker, reset, or edit migration markers manually.

## 4. Domain and HTTPS

The intended CRM URL is `https://crm.srilakshmicatering.com`; the existing public site is `https://srilakshmicatering.com`. A domain owner must approve any DNS work. After approval, verify TLS, canonical host redirects, Supabase callback allowlist, cookie security, and production security headers. Do not change the public catering website.

## 5. Smoke tests

Use synthetic or explicitly approved owner records in the controlled environment. Check sign-in, MFA, recovery, customer search, draft save/reload, booking confirmation with zero advance, booking with payment, finance gate behavior, private bill upload/download, owner/non-owner denial, and the latest backup/restore evidence. Do not use production financial writes as a smoke test.

## 6. Monitoring and backups

Verify error monitoring, Vercel usage/spend alerts, Supabase usage limits, backup schedule, independent encrypted object retention, and alert delivery before release. Database backup coverage does not include Storage file contents. See `backup-recovery-test.md`.

## 7. Release and rollback

Deployment requires separate owner approval after the production checklist passes. Roll back application code through the hosting release control only when compatible with the current forward database schema. Preserve all posted ledger records; never reverse a migration by dropping tables or deleting financial rows. See `rollback.md`.

## Phase 8 preparation

Do not deploy the Phase 8 Edge Function or schedule Cron until hosted migration 016 is verified, the owner reviews migration 017, the SQL stages and verify_phase8.sql pass, and VAPID/worker secrets are provisioned in protected stores. No Phase 8 production deployment was performed. Follow docs/background-jobs.md and docs/phase-8-acceptance.md.
