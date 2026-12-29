-- Read-only one-row Phase 11 status. Run this file by itself in Supabase SQL Editor.
select
  exists (select 1 from public.app_schema_versions where version = '20261228002200') as phase11_index_marker_present,
  exists (select 1 from public.app_schema_versions where version = '20261228002300') as phase11_dashboard_rpc_marker_present,
  to_regprocedure('public.get_dashboard_finance_summary(date,date)') is not null as dashboard_summary_rpc_present,
  case when to_regprocedure('public.get_dashboard_finance_summary(date,date)') is null then false
    else has_function_privilege('anon','public.get_dashboard_finance_summary(date,date)','execute') end as anon_can_execute_dashboard_summary,
  case when to_regprocedure('public.get_dashboard_finance_summary(date,date)') is null then false
    else has_function_privilege('authenticated','public.get_dashboard_finance_summary(date,date)','execute') end as authenticated_can_execute_dashboard_summary,
  case when to_regprocedure('public.get_dashboard_finance_summary(date,date)') is null then false
    else position('private.active_owner(true)' in pg_get_functiondef(to_regprocedure('public.get_dashboard_finance_summary(date,date)'))) > 0 end as explicit_mfa_required,
  coalesce((select procedure_row.prosecdef from pg_proc procedure_row
    where procedure_row.oid = to_regprocedure('public.get_dashboard_finance_summary(date,date)')), false) as security_definer,
  (select procedure_row.proconfig from pg_proc procedure_row
    where procedure_row.oid = to_regprocedure('public.get_dashboard_finance_summary(date,date)')) as function_configuration,
  exists (select 1 from pg_index index_row join pg_class index_class on index_class.oid = index_row.indexrelid
    join pg_class table_row on table_row.oid = index_row.indrelid join pg_namespace schema_row on schema_row.oid = table_row.relnamespace
    where schema_row.nspname = 'public' and table_row.relname = 'bookings'
      and index_class.relname = 'bookings_created_recent_perf_idx' and index_row.indisvalid and index_row.indisready) as bookings_performance_index_ready,
  exists (select 1 from pg_index index_row join pg_class index_class on index_class.oid = index_row.indexrelid
    join pg_class table_row on table_row.oid = index_row.indrelid join pg_namespace schema_row on schema_row.oid = table_row.relnamespace
    where schema_row.nspname = 'public' and table_row.relname = 'money_movements'
      and index_class.relname = 'money_movements_date_recent_perf_idx' and index_row.indisvalid and index_row.indisready) as movements_performance_index_ready,
  exists (select 1 from pg_index index_row join pg_class index_class on index_class.oid = index_row.indexrelid
    join pg_class table_row on table_row.oid = index_row.indrelid join pg_namespace schema_row on schema_row.oid = table_row.relnamespace
    where schema_row.nspname = 'public' and table_row.relname = 'expense_attachments'
      and index_class.relname = 'expense_attachments_recent_perf_idx' and index_row.indisvalid and index_row.indisready) as attachments_performance_index_ready;
