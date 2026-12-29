-- Read-only Phase 10 post-install verification. It does not change markers or records.
select
  exists(select 1 from public.app_schema_versions where version='20261227002100') as phase10_marker_present,
  to_regclass('public.financial_period_closures') is not null as period_closures_present,
  to_regclass('public.expense_booking_allocation_sets') is not null as allocation_sets_present,
  to_regclass('public.expense_booking_allocations') is not null as allocation_rows_present,
  to_regprocedure('public.close_financial_period(date,jsonb,jsonb,uuid,text)') is not null as close_rpc_present,
  to_regprocedure('public.reopen_financial_period(date,text,uuid,text)') is not null as reopen_rpc_present,
  to_regprocedure('public.allocate_expense_across_bookings(uuid,jsonb,text,uuid,text)') is not null as allocation_rpc_present,
  to_regprocedure('public.get_owner_movement_summary(date,date)') is not null as owner_analytics_rpc_present,
  to_regprocedure('public.restore_archived_customer(uuid,integer,uuid,text)') is not null as restore_rpc_present,
  coalesce(position('document_type=p_document_type' in replace(pg_get_functiondef(to_regprocedure('public.begin_customer_document_issue(text,uuid,uuid,uuid,uuid,text,jsonb,jsonb)')),' ',''))>0,false) as quotation_revision_function_present;

select c.relname as table_name,c.relrowsecurity as rls_enabled,
  has_table_privilege('anon',c.oid,'select') as anon_select,
  has_table_privilege('authenticated',c.oid,'select') as authenticated_select,
  has_table_privilege('authenticated',c.oid,'insert') as authenticated_insert,
  has_table_privilege('authenticated',c.oid,'update') as authenticated_update,
  has_table_privilege('authenticated',c.oid,'delete') as authenticated_delete
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('financial_period_closures','expense_booking_allocation_sets','expense_booking_allocations')
order by c.relname;

select p.tablename,p.policyname,p.roles,p.cmd,p.qual,p.with_check
from pg_policies p where p.schemaname='public'
  and p.tablename in ('financial_period_closures','expense_booking_allocation_sets','expense_booking_allocations')
order by p.tablename,p.policyname;

select p.proname as routine_name,has_function_privilege('anon',p.oid,'execute') as anon_execute,
  has_function_privilege('authenticated',p.oid,'execute') as authenticated_execute,p.prosecdef as security_definer
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in
  ('close_financial_period','reopen_financial_period','allocate_expense_across_bookings','get_owner_movement_summary','restore_archived_customer')
order by routine_name;

select tgname,relname,tgenabled
from pg_trigger join pg_class on pg_class.oid=pg_trigger.tgrelid join pg_namespace on pg_namespace.oid=pg_class.relnamespace
where not tgisinternal and nspname='public' and tgname in
  ('expenses_closed_period_guard','money_movements_closed_period_guard','booking_sessions_closed_period_guard',
   'bookings_closed_period_guard','account_reconciliations_closed_period_guard',
   'financial_period_closures_append_only','expense_booking_allocation_sets_append_only','expense_booking_allocations_append_only')
order by tgname;

select version,installed_at from public.app_schema_versions where version in
  ('20261227001500','20261227001600','20261227001700','20261227001800','20261227001900','20261227002000','20261227002100') order by version;
