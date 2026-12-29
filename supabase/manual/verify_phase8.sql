-- Read-only Phase 8 hosted verification. Does not write migration markers or business rows.
select version, installed_at
from public.app_schema_versions
where version between '20261227001600' and '20261227001700'
order by version;

select required.table_name,
  to_regclass('public.' || required.table_name) is not null as present,
  coalesce((select c.relrowsecurity from pg_class c where c.oid=to_regclass('public.' || required.table_name)),false) as rls_enabled,
  case when to_regclass('public.' || required.table_name) is null then null else has_table_privilege('anon','public.'||required.table_name,'select') end as anon_select,
  case when to_regclass('public.' || required.table_name) is null then null else has_table_privilege('authenticated','public.'||required.table_name,'insert') end as authenticated_insert,
  case when to_regclass('public.' || required.table_name) is null then null else has_table_privilege('authenticated','public.'||required.table_name,'update') end as authenticated_update,
  case when to_regclass('public.' || required.table_name) is null then null else has_table_privilege('authenticated','public.'||required.table_name,'delete') end as authenticated_delete
from (values ('notifications'),('notification_preferences'),('push_subscriptions'),('notification_jobs'),('notification_deliveries'),
  ('monthly_budgets'),('budget_allocations'),('budget_revisions'),('budget_alerts')) as required(table_name)
order by required.table_name;

select schemaname,tablename,policyname,roles,cmd,qual,with_check
from pg_policies
where schemaname='public' and tablename in ('notifications','notification_preferences','monthly_budgets','budget_allocations','budget_revisions','budget_alerts')
order by tablename,policyname;

select required.signature,
  to_regprocedure(required.signature) is not null as present,
  case when to_regprocedure(required.signature) is null then null else has_function_privilege('anon',required.signature,'execute') end as anon_execute,
  case when to_regprocedure(required.signature) is null then null else has_function_privilege('authenticated',required.signature,'execute') end as authenticated_execute,
  case when to_regprocedure(required.signature) is null then null else has_function_privilege('service_role',required.signature,'execute') end as service_role_execute
from (values
  ('public.get_monthly_budget_summary(integer,integer)'),('public.save_monthly_budget(jsonb,uuid,text)'),
  ('public.approve_monthly_budget(uuid,integer,uuid,text)'),('public.notification_preferences_save(jsonb)'),
  ('public.register_push_subscription(jsonb,text)'),('public.list_push_devices()'),('public.deactivate_push_subscription(uuid)'),
  ('public.mark_notification(uuid,text)'),('public.mark_all_notifications_read()'),('public.queue_test_push()'),
  ('public.claim_notification_jobs(integer)'),('public.complete_notification_job(uuid,text)'),('public.notification_job_is_current(uuid)'),
  ('public.schedule_phase8_notifications()'),('public.process_budget_alerts()'),('public.cleanup_phase8_stale_jobs()')) as required(signature)
order by required.signature;

-- The Phase 8 budget summary hotfix records marker 019 and removes the invalid interval literal.
select
  exists(select 1 from public.app_schema_versions where version='20261227001900') as budget_summary_fix_marker_present,
  to_regprocedure('public.get_monthly_budget_summary(integer,integer)') is not null as budget_summary_rpc_present,
  case when to_regprocedure('public.get_monthly_budget_summary(integer,integer)') is null then false
    else position('interval ''1 month-1 day''' in pg_get_functiondef('public.get_monthly_budget_summary(integer,integer)'::regprocedure))=0 end as invalid_interval_removed,
  case when to_regprocedure('public.get_monthly_budget_summary(integer,integer)') is null then false
    else has_function_privilege('authenticated','public.get_monthly_budget_summary(integer,integer)','execute') end as authenticated_can_execute_budget_summary,
  case when to_regprocedure('public.get_monthly_budget_summary(integer,integer)') is null then false
    else not has_function_privilege('anon','public.get_monthly_budget_summary(integer,integer)','execute') end as anon_budget_summary_denied;

-- Marker 020 qualifies category rows that otherwise collide with PL/pgSQL variables.
select
  exists(select 1 from public.app_schema_versions where version='20261227002000') as budget_summary_aggregation_fix_marker_present,
  to_regprocedure('public.get_monthly_budget_summary(integer,integer)') is not null as budget_summary_rpc_present,
  case when to_regprocedure('public.get_monthly_budget_summary(integer,integer)') is null then false
    else position('from categories category_row;' in pg_get_functiondef('public.get_monthly_budget_summary(integer,integer)'::regprocedure))>0 end as category_columns_qualified,
  case when to_regprocedure('public.get_monthly_budget_summary(integer,integer)') is null then false
    else position('from categories;' in pg_get_functiondef('public.get_monthly_budget_summary(integer,integer)'::regprocedure))=0 end as unqualified_category_source_removed,
  case when to_regprocedure('public.get_monthly_budget_summary(integer,integer)') is null then false
    else has_function_privilege('authenticated','public.get_monthly_budget_summary(integer,integer)','execute') end as authenticated_can_execute_budget_summary,
  case when to_regprocedure('public.get_monthly_budget_summary(integer,integer)') is null then false
    else not has_function_privilege('anon','public.get_monthly_budget_summary(integer,integer)','execute') end as anon_budget_summary_denied;

select
  exists(select 1 from public.app_schema_versions where version='20261227001700') as phase8_marker_present,
  (select count(*)=9 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public'
    and c.relname in ('notifications','notification_preferences','push_subscriptions','notification_jobs','notification_deliveries',
      'monthly_budgets','budget_allocations','budget_revisions','budget_alerts') and c.relrowsecurity) as all_tables_rls_enabled,
  case when to_regclass('public.notifications') is null then false else not has_table_privilege('anon','public.notifications','select') end as anon_notification_read_denied,
  case when to_regclass('public.monthly_budgets') is null then false else not has_table_privilege('authenticated','public.monthly_budgets','insert') end as direct_budget_insert_denied,
  case when to_regclass('public.budget_allocations') is null then false else not has_table_privilege('authenticated','public.budget_allocations','update') end as direct_allocation_update_denied,
  case when to_regprocedure('public.get_monthly_budget_summary(integer,integer)') is null then false else not has_function_privilege('anon','public.get_monthly_budget_summary(integer,integer)','execute') end as anon_budget_rpc_denied,
  case when to_regprocedure('public.claim_notification_jobs(integer)') is null then false else not has_function_privilege('authenticated','public.claim_notification_jobs(integer)','execute') end as client_job_claim_denied,
  exists(select 1 from pg_extension where extname='pg_cron') as pg_cron_available,
  exists(select 1 from pg_extension where extname='pg_net') as pg_net_available,
  exists(select 1 from pg_namespace where nspname='vault') as vault_available;
