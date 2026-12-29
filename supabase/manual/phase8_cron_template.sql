-- Phase 8 Cron template. Do not execute until migration 017 is verified,
-- the worker is deployed, and pg_cron, pg_net and Supabase Vault are enabled.
-- The worker token is read from Vault; no secret is stored in this file.
do $$
begin
  if not exists(select 1 from pg_extension where extname='pg_cron')
     or not exists(select 1 from pg_extension where extname='pg_net')
     or to_regclass('vault.decrypted_secrets') is null then
    raise exception 'Enable and verify pg_cron, pg_net and Supabase Vault before scheduling Phase 8';
  end if;
  if not exists(select 1 from public.app_schema_versions where version='20261227001700') then
    raise exception 'Install and verify Phase 8 migration 017 before scheduling';
  end if;
  if not exists(select 1 from vault.decrypted_secrets where name='sla_notification_worker_token' and length(decrypted_secret)>=32) then
    raise exception 'Add the worker token to Supabase Vault under sla_notification_worker_token before scheduling';
  end if;
end;
$$;

select cron.unschedule(jobid)
from cron.job
where jobname='sla-crm-phase8-notification-worker';

select cron.schedule(
  'sla-crm-phase8-notification-worker',
  '* * * * *',
  $job$
    select net.http_post(
      url := 'https://rjjhcmoquthgzwxlmmlq.supabase.co/functions/v1/phase8-notification-worker',
      headers := jsonb_build_object(
        'Content-Type','application/json',
        'x-worker-token',(select decrypted_secret from vault.decrypted_secrets where name='sla_notification_worker_token')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 10000
    );
  $job$
);
