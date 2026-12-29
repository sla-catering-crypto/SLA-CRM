-- Read-only diagnosis for a Phase 10 marker/object mismatch.
-- This script does not create, alter, delete or repair any database object.

-- 1. Confirm the Phase 10 marker and its recorded installation time.
select version, installed_at
from public.app_schema_versions
where version = '20261227002100';

-- 2. Find the expected Phase 10 relation names in every schema, including
--    unexpected views or partial tables that to_regclass(public.*) misses.
select namespace.nspname as schema_name, relation.relname as object_name,
  case relation.relkind
    when 'r' then 'table'
    when 'p' then 'partitioned table'
    when 'v' then 'view'
    when 'm' then 'materialized view'
    when 'f' then 'foreign table'
    else relation.relkind::text
  end as object_kind,
  relation.relrowsecurity as rls_enabled,
  relation.relforcerowsecurity as rls_forced
from pg_class relation
join pg_namespace namespace on namespace.oid = relation.relnamespace
where relation.relname in (
  'financial_period_closures',
  'expense_booking_allocation_sets',
  'expense_booking_allocations'
)
order by namespace.nspname, relation.relname;

-- 3. Show columns of any objects found above, including unexpected shapes.
select table_schema, table_name, ordinal_position, column_name, data_type,
  udt_name, is_nullable, column_default
from information_schema.columns
where table_name in (
  'financial_period_closures',
  'expense_booking_allocation_sets',
  'expense_booking_allocations'
)
order by table_schema, table_name, ordinal_position;

-- 4. Find the Phase 10 RPC names in every schema and show their exact
--    signatures, security mode and ACLs. This catches overloads/signature drift.
select namespace.nspname as schema_name, routine.proname as routine_name,
  pg_get_function_identity_arguments(routine.oid) as identity_arguments,
  routine.prosecdef as security_definer,
  has_function_privilege('anon', routine.oid, 'execute') as anon_execute,
  has_function_privilege('authenticated', routine.oid, 'execute') as authenticated_execute
from pg_proc routine
join pg_namespace namespace on namespace.oid = routine.pronamespace
where routine.proname in (
  'close_financial_period',
  'reopen_financial_period',
  'allocate_expense_across_bookings',
  'get_owner_movement_summary',
  'restore_archived_customer',
  'financial_period_is_closed',
  'guard_closed_financial_period',
  'guard_closed_reconciliation_period',
  'guard_closed_booking_period',
  'reject_phase10_history_mutation'
)
order by namespace.nspname, routine.proname, identity_arguments;

-- 5. List every Phase 10 trigger name even if it is attached in an unexpected
--    schema or to an unexpected relation.
select namespace.nspname as schema_name, relation.relname as relation_name,
  trigger.tgname as trigger_name, trigger.tgenabled,
  pg_get_triggerdef(trigger.oid) as trigger_definition
from pg_trigger trigger
join pg_class relation on relation.oid = trigger.tgrelid
join pg_namespace namespace on namespace.oid = relation.relnamespace
where not trigger.tgisinternal and trigger.tgname in (
  'expenses_closed_period_guard',
  'money_movements_closed_period_guard',
  'booking_sessions_closed_period_guard',
  'bookings_closed_period_guard',
  'account_reconciliations_closed_period_guard',
  'financial_period_closures_append_only',
  'expense_booking_allocation_sets_append_only',
  'expense_booking_allocations_append_only'
)
order by namespace.nspname, relation.relname, trigger.tgname;

-- 6. Report Phase 10 RLS policies wherever they were created.
select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where tablename in (
  'financial_period_closures',
  'expense_booking_allocation_sets',
  'expense_booking_allocations'
)
order by schemaname, tablename, policyname;

-- 7. Show the document issue function overloads. The Phase 10 migration
--    replaces this existing Phase 7 function to sequence quotation revisions.
select namespace.nspname as schema_name,
  pg_get_function_identity_arguments(routine.oid) as identity_arguments,
  routine.prosecdef as security_definer,
  has_function_privilege('anon', routine.oid, 'execute') as anon_execute,
  has_function_privilege('authenticated', routine.oid, 'execute') as authenticated_execute
from pg_proc routine
join pg_namespace namespace on namespace.oid = routine.pronamespace
where namespace.nspname = 'public' and routine.proname = 'begin_customer_document_issue'
order by identity_arguments;

-- 8. Check the expected public-schema OIDs used by PostgREST.
select
  to_regclass('public.financial_period_closures') is not null as public_period_table_present,
  to_regclass('public.expense_booking_allocation_sets') is not null as public_allocation_sets_present,
  to_regclass('public.expense_booking_allocations') is not null as public_allocation_rows_present,
  to_regprocedure('public.close_financial_period(date,jsonb,jsonb,uuid,text)') is not null as expected_close_rpc_present,
  to_regprocedure('public.reopen_financial_period(date,text,uuid,text)') is not null as expected_reopen_rpc_present,
  to_regprocedure('public.allocate_expense_across_bookings(uuid,jsonb,text,uuid,text)') is not null as expected_allocation_rpc_present,
  to_regprocedure('public.get_owner_movement_summary(date,date)') is not null as expected_owner_analytics_rpc_present,
  to_regprocedure('public.restore_archived_customer(uuid,integer,uuid,text)') is not null as expected_restore_rpc_present;
