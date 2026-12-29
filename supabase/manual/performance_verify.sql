-- Read-only Phase 11 verification. Run after performance_indexes.sql.
-- Compact summary: this first result row reports both migration markers, RPC
-- security/grants, and all three valid/ready ordered indexes together.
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
  (
    with expected(table_name, first_column, second_column) as (
      values ('bookings','created_at','id'),
        ('money_movements','transaction_date','id'),
        ('expense_attachments','uploaded_at','id')
    )
    select coalesce(bool_and(exists (
      select 1
      from pg_class table_row
      join pg_namespace schema_row on schema_row.oid = table_row.relnamespace
      join pg_index index_row on index_row.indrelid = table_row.oid
      join pg_class index_class on index_class.oid = index_row.indexrelid
      join pg_am access_method on access_method.oid = index_class.relam
      where schema_row.nspname = 'public' and table_row.relname = expected.table_name
        and index_row.indisvalid and index_row.indisready
        and index_row.indpred is null and index_row.indexprs is null
        and index_row.indnkeyatts >= 2 and access_method.amname = 'btree'
        and index_row.indoption[0] = index_row.indoption[1]
        and index_row.indkey[0] = (select attnum from pg_attribute where attrelid = table_row.oid and attname = expected.first_column and not attisdropped)
        and index_row.indkey[1] = (select attnum from pg_attribute where attrelid = table_row.oid and attname = expected.second_column and not attisdropped)
    )), false)
    from expected
  ) as all_three_performance_indexes_valid_and_ready;

select exists (select 1 from public.app_schema_versions where version = '20261228002200') as phase11_index_marker_present,
       exists (select 1 from public.app_schema_versions where version = '20261228002300') as phase11_dashboard_rpc_marker_present;

select to_regprocedure('public.get_dashboard_finance_summary(date,date)') is not null as dashboard_summary_rpc_present,
       case when to_regprocedure('public.get_dashboard_finance_summary(date,date)') is null then false
         else has_function_privilege('anon','public.get_dashboard_finance_summary(date,date)','execute') end as anon_can_execute_dashboard_summary,
       case when to_regprocedure('public.get_dashboard_finance_summary(date,date)') is null then false
         else has_function_privilege('authenticated','public.get_dashboard_finance_summary(date,date)','execute') end as authenticated_can_execute_dashboard_summary,
       case when to_regprocedure('public.get_dashboard_finance_summary(date,date)') is null then false
         else position('private.active_owner' in pg_get_functiondef(to_regprocedure('public.get_dashboard_finance_summary(date,date)'))) > 0 end as owner_mfa_check_present,
       case when to_regprocedure('public.get_dashboard_finance_summary(date,date)') is null then false
         else position('private.active_owner(true)' in pg_get_functiondef(to_regprocedure('public.get_dashboard_finance_summary(date,date)'))) > 0 end as explicit_mfa_required,
       coalesce((select procedure_row.prosecdef from pg_proc procedure_row where procedure_row.oid = to_regprocedure('public.get_dashboard_finance_summary(date,date)')), false) as security_definer,
       (select procedure_row.proconfig from pg_proc procedure_row where procedure_row.oid = to_regprocedure('public.get_dashboard_finance_summary(date,date)')) as function_configuration;

with expected(table_name, first_column, second_column) as (
  values
    ('bookings','created_at','id'),
    ('money_movements','transaction_date','id'),
    ('expense_attachments','uploaded_at','id')
), found as (
  select e.table_name, e.first_column, e.second_column,
         exists (
           select 1
           from pg_class table_row
           join pg_namespace schema_row on schema_row.oid = table_row.relnamespace
           join pg_index index_row on index_row.indrelid = table_row.oid
           join pg_class index_class on index_class.oid = index_row.indexrelid
           join pg_am access_method on access_method.oid = index_class.relam
           where schema_row.nspname = 'public' and table_row.relname = e.table_name
             and index_row.indisvalid and index_row.indisready
             and index_row.indpred is null and index_row.indexprs is null
             and index_row.indnkeyatts >= 2 and access_method.amname = 'btree'
             and index_row.indoption[0] = index_row.indoption[1]
             and index_row.indkey[0] = (select attnum from pg_attribute where attrelid = table_row.oid and attname = e.first_column and not attisdropped)
             and index_row.indkey[1] = (select attnum from pg_attribute where attrelid = table_row.oid and attname = e.second_column and not attisdropped)
         ) as equivalent_index_present
  from expected e
)
select * from found order by table_name;

select table_name, index_name, index_valid, index_ready, index_definition
from (
  select t.relname as table_name, i.relname as index_name, x.indisvalid as index_valid,
         x.indisready as index_ready, pg_get_indexdef(x.indexrelid) as index_definition
  from pg_index x
  join pg_class t on t.oid = x.indrelid
  join pg_class i on i.oid = x.indexrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public'
    and t.relname in ('bookings','money_movements','expense_attachments')
) indexes
order by table_name, index_name;

-- Confirm query plans again with the same EXPLAIN statements captured in
-- performance_preflight.sql. Compare index choice and estimated cost; do not use
-- EXPLAIN ANALYZE against production unless the owner explicitly approves it.
