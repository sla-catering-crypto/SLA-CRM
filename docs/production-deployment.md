# Production deployment runbook

## Current recommendation

Do not deploy the Phase 10 work yet. Phase 8 repair marker 020 and a successful budget RPC have not been verified together, Phase 9 role acceptance remains incomplete, Phase 10 migration 021 has not been installed or tested, financial posting acceptance and backup restoration are incomplete, and authenticated finance/role E2E is unavailable. The public E2E suite passes 14/14; that does not clear these blockers.

## Before a deployment review

1. Complete the hosted preflight and RLS/role tests for Phases 2–9 using isolated synthetic identities.
2. Apply the Phase 8 repair and verify budget summary execution and worker endpoint delivery.
3. Review/authorize migration 021, back up the hosted database and private objects, run preflight/install/verify in order and execute synthetic period/allocation/quotation/recovery tests.
4. Complete all required financial fixtures and independently reconcile their exact-decimal expected results.
5. Perform an isolated database-plus-private-object restore, count/hash checks and backup failure alert drill.
6. Run the full quality commands on Node.js 24 LTS; complete Playwright role, viewport, theme and accessibility review.
7. Configure Vercel environment variables from the deployment secret manager. Never expose a Supabase server secret to browser code. Keep public sign-up disabled and verify MFA, redirects, rate limits, email delivery, worker URL and secret settings in Dashboard.
8. Take a pre-deploy backup, review domain/DNS/TLS, security headers, monitoring, billing alerts, rollback build and the owner-approved release checklist.

Deployment requires explicit owner authorization. This runbook does not deploy or change hosted settings.
