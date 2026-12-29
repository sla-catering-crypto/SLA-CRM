-- Read-only Phase 11 preflight. Run in the Supabase SQL Editor before reviewing
-- or running performance_indexes.sql. No records or schema objects are changed.

select version, installed_at
from public.app_schema_versions
where version in ('20261228002200','20261228002300')
order by version;

select to_regprocedure('public.get_dashboard_finance_summary(date,date)') is not null as dashboard_summary_rpc_present,
       case when to_regprocedure('public.get_dashboard_finance_summary(date,date)') is null then false
         else has_function_privilege('anon','public.get_dashboard_finance_summary(date,date)','execute') end as anon_can_execute_dashboard_summary,
       case when to_regprocedure('public.get_dashboard_finance_summary(date,date)') is null then false
         else has_function_privilege('authenticated','public.get_dashboard_finance_summary(date,date)','execute') end as authenticated_can_execute_dashboard_summary;

select to_regprocedure('private.active_owner(boolean)') is not null as active_owner_boolean_function_present,
       case when to_regprocedure('private.active_owner(boolean)') is null then false
         else has_function_privilege('authenticated','private.active_owner(boolean)','execute') end as authenticated_can_execute_active_owner;

select relation_name, relation_present
from (values
  ('public.bookings'),
  ('public.money_movements'),
  ('public.expense_attachments')
) as required(relation_name)
cross join lateral (select to_regclass(required.relation_name) is not null as relation_present) checked;

select n.nspname as schema_name, c.relname as table_name,
       pg_size_pretty(pg_total_relation_size(c.oid)) as total_size,
       s.n_live_tup as estimated_live_rows
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_stat_user_tables s on s.relid = c.oid
where n.nspname = 'public'
  and c.relname in ('customers','bookings','booking_sessions','booking_menu_items','booking_staff',
    'accounts','money_movements','expenses','expense_allocations','suppliers','notifications',
    'financial_period_closures','monthly_budgets','expense_attachments')
  and c.relkind = 'r'
order by c.relname;

select table_name, column_name, data_type, udt_name, is_nullable
from information_schema.columns
where table_schema = 'public'
  and (table_name, column_name) in (
    ('bookings','created_at'),('bookings','id'),
    ('bookings','booking_status'),('bookings','pricing_snapshot'),
    ('booking_sessions','id'),('booking_sessions','booking_id'),('booking_sessions','starts_at'),('booking_sessions','session_status'),('booking_sessions','pricing_mode'),
    ('booking_sessions','plate_rate'),('booking_sessions','billable_plates'),('booking_sessions','fixed_fee'),
    ('money_movements','transaction_date'),('money_movements','id'),('money_movements','booking_id'),
    ('money_movements','expense_id'),('money_movements','movement_type'),('money_movements','original_transaction_id'),
    ('money_movements','transaction_code'),('money_movements','amount'),
    ('money_movements','counterparty_name'),
    ('expenses','id'),('expenses','status'),('expenses','incurred_date'),('expenses','amount'),('expenses','source_type'),('expenses','expense_classification'),
    ('expense_allocations','booking_session_id'),('expense_allocations','amount'),
    ('expense_attachments','uploaded_at'),('expense_attachments','id')
  )
order by table_name, column_name;

select table_name, index_name, index_valid, index_ready, index_definition,
       pg_size_pretty(index_size) as index_size
from (
  select t.relname as table_name, i.relname as index_name, x.indisvalid as index_valid,
         x.indisready as index_ready, pg_get_indexdef(x.indexrelid) as index_definition,
         pg_relation_size(x.indexrelid) as index_size
  from pg_index x
  join pg_class t on t.oid = x.indrelid
  join pg_class i on i.oid = x.indexrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public'
    and t.relname in ('bookings','money_movements','expense_attachments','booking_sessions','expenses','notifications')
) indexes
order by table_name, index_name;

select 'pg_stat_statements_available' as check_name,
       coalesce(to_regclass('extensions.pg_stat_statements'), to_regclass('public.pg_stat_statements')) is not null as result;

-- Safe estimates only. EXPLAIN does not execute these SELECT statements.
explain (costs, format text)
select id, booking_code, created_at
from public.bookings
order by created_at desc, id desc
limit 5;

explain (costs, format text)
select id, transaction_code, transaction_date
from public.money_movements
where transaction_date between date '2026-01-01' and date '2026-01-31'
order by transaction_date desc, id desc
limit 50;

explain (costs, format text)
select id, expense_id, uploaded_at
from public.expense_attachments
order by uploaded_at desc, id desc
limit 50;

-- Preserve the full output for owner review. The expected migration index targets
-- are the created_at/id, transaction_date/id, and uploaded_at/id ordered scans above.
