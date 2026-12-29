# Phase 8 acceptance record

**Status: IN_PROGRESS; worker and owner acceptance BLOCKED.** The owner reports Phase 8 marker/RLS checks passing, Cron schedule ID 1 created, and repair marker 019 present with the invalid interval removed. A subsequent dashboard call exposed SQLSTATE `42702` because the category aggregation references ambiguous `allocated` and `paid` names. Guarded follow-up migration 020 is prepared but not run. Recent HTTP responses are also 404, so scheduled invocation has not reached a working Edge Function. Budget owner acceptance, push and physical installation remain pending.

## Local evidence

- Manifest and public generated icons are present. The public service worker has a narrow offline/icon allowlist and network-only handling for app and API traffic.
- `/settings/install`, `/notifications`, `/settings/notifications`, `/settings/devices`, `/budgets`, `/budgets/new`, `/budgets/[id]`, `/budgets/history`, and `/budgets/analysis` are implemented.
- Migration 017 and five ordered transactional SQL Editor stages are prepared. Migration 016 is a required hosted prerequisite and is not verified here.
- Budget math tests cover thresholds, overspending, zero/missing budgets, credit settlements, wages, reversals, owner movements, purchase/work/incurred dates, and reminder deduplication.
- Public E2E: Chromium and Firefox manifest, offline fallback and service worker cache allowlist checks. No authenticated hosted test or real push was performed.
- Production build passed. A local production-server smoke request returned HTTP 200 for the manifest, service worker, offline page and 192px icon; the service worker response included JavaScript content type and root scope.
- Offline fallback screenshots: [Chromium](../artifacts/phase-8/offline-fallback-chromium.png) and [Firefox](../artifacts/phase-8/offline-fallback-firefox.png). These show the generic public offline state only; authenticated owner screens still need owner-session evidence.
- Owner-reported hosted checks: Phase 7/8 markers present, all Phase 8 tables have RLS enabled, direct client access checks denied, Vault token present, and Cron schedule ID 1 created. `pg_cron` and `pg_net` were enabled after the initial preflight. Two recent `net._http_response` rows returned 404, so the worker must be deployed/redeployed to the exact project and function name.
- Owner-reported dashboard errors: marker 019 removed the invalid interval, and the RPC advanced to `42702: column reference "allocated" is ambiguous`. Migration 020 qualifies the category rows and is prepared but not yet applied.

## Manual hosted and owner acceptance

1. The owner reports markers 017, 018, and 019 present. Do not rerun Phase 8 install stages or repair 019. Review and run `supabase/manual/repair_phase8_budget_summary_aggregation.sql` once, then run `verify_phase8.sql` and require marker 020, qualified category columns, and privilege checks to pass.
2. Refresh the owner dashboard and confirm the RPC returns a summary (configured or unconfigured). If it fails, capture the new server-side RPC error.
3. Configure VAPID and worker secrets in approved secret stores. Deploy the Edge Function using the command in `docs/background-jobs.md`. The Cron schedule already exists; do not recreate it. Check Supabase Function and Cron logs and confirm the HTTP response changes from 404 to 2xx.
4. With an authorized synthetic owner/AAL2 session, create an INR 1,00,000 draft with allocations, approve it, and verify the calculation fixtures in `budget-calculations.md`. Revise it and verify the prior snapshot/reason. Repeatedly process alerts and confirm one notification per threshold scope.
5. Subscribe a test device only with explicit owner permission; queue a test push, verify the generic text, then disable the device. Verify denied permissions retain in-app behavior. Do not send to a real device without authorization.
6. On supported physical devices, verify install/standalone mode, offline fallback, reconnection, update with a dirty form, and logout draft cleanup. Test the eight requested viewport sizes and both Carbon themes.
7. Verify schedule generation and stale reminder suppression after rescheduling, cancellation, session completion and payment settlement. Review delivery retry and expiry handling.

Pending refunds have no persisted pending state because cancellation/refund currently posts atomically. Backup failure notifications are still blocked on the independent Phase 2 backup monitor. These are explicit acceptance gaps, not successful checks.
