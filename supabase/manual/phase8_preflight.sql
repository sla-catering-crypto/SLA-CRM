-- Read-only Phase 8 preflight. Run after Phase 7 marker 016 has been reviewed.
select version, installed_at
from public.app_schema_versions
where version in ('20261227001600','20261227001700')
order by version;

select required.table_name,
  to_regclass('public.' || required.table_name) is not null as present,
  coalesce((select c.relrowsecurity from pg_class c where c.oid=to_regclass('public.' || required.table_name)),false) as rls_enabled
from (values ('notifications'),('notification_preferences'),('push_subscriptions'),('notification_jobs'),('notification_deliveries'),
  ('monthly_budgets'),('budget_allocations'),('budget_revisions'),('budget_alerts')) as required(table_name)
order by required.table_name;

select required.signature, to_regprocedure(required.signature) is not null as present
from (values ('public.get_monthly_budget_summary(integer,integer)'),('public.save_monthly_budget(jsonb,uuid,text)'),
  ('public.approve_monthly_budget(uuid,integer,uuid,text)'),('public.notification_preferences_save(jsonb)'),
  ('public.register_push_subscription(jsonb,text)'),('public.claim_notification_jobs(integer)'),('public.schedule_phase8_notifications()'),
  ('public.process_budget_alerts()')) as required(signature)
order by required.signature;

select
  exists(select 1 from public.app_schema_versions where version='20261227001600') as phase7_marker_present,
  exists(select 1 from public.app_schema_versions where version='20261227001700') as phase8_marker_present,
  exists(select 1 from pg_extension where extname='pg_cron') as pg_cron_available,
  exists(select 1 from pg_extension where extname='pg_net') as pg_net_available,
  exists(select 1 from pg_namespace where nspname='vault') as vault_available;
