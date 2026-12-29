# Phase 8 background jobs

The worker is `supabase/functions/phase8-notification-worker`. It cleans stale claims, materializes current reminder jobs, evaluates budget thresholds, claims up to 40 due jobs atomically, validates each job against current records, creates the private in-app notification, attempts privacy-generic push for active devices, records channel delivery status and retries transient errors within the database maximum.

## Safe hosted order

1. Confirm Phase 7 migration marker `20261227001600` and run `supabase/manual/verify_phase7.sql`. Resolve any mismatch before proceeding.
2. Run the read-only `supabase/manual/phase8_preflight.sql`. Review the existing marker and objects.
3. After owner approval, execute `install_phase8_part01_tables.sql` through `install_phase8_part05_alerts_and_marker.sql` in order in Supabase SQL Editor. Each stage is transactional. Do not rerun a successful stage; inspect state and use `verify_phase8.sql` when anything is uncertain.
4. Configure Web Push and worker secrets from `docs/push-notifications.md`, then deploy only this function from the repository root with an authenticated Supabase CLI: `supabase functions deploy phase8-notification-worker --project-ref rjjhcmoquthgzwxlmmlq --use-api --no-verify-jwt`. API bundling avoids Docker. JWT verification is disabled in `supabase/config.toml`; the worker checks its separate `x-worker-token` header.
5. The owner reports Cron schedule ID 1. Do not run the Cron template again. Recent `net._http_response` rows returned HTTP 404, so the Edge Function endpoint is not resolving to a deployed worker/bundle. After deploying, monitor the existing schedule and confirm successful HTTP responses and Edge Function logs.
6. Run `verify_phase8.sql`, then verify a synthetic notification, a reschedule/cancellation suppression case and budget approval/alert behavior before considering the jobs operational.

The SQL template references the project's public function endpoint and a Vault secret name, not the secret itself. `pg_net` queues an HTTP request and its headers for delivery; protect database logs/queue access and rotate the worker token if exposed. The database marker and Cron schedule are owner-reported; the Edge deployment and successful invocation remain unverified. Backup monitoring must stay independent from this worker.
