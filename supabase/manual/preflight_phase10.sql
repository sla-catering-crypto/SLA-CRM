-- Read-only Phase 10 preflight. Run in the existing Supabase Cloud SQL Editor.
with expected(version, phase) as (values
  ('20261227001500','Phase 5'),('20261227001600','Phase 7'),('20261227001700','Phase 8'),
  ('20261227001800','Phase 9'),('20261227001900','Phase 8 budget repair 019'),
  ('20261227002000','Phase 8 budget repair 020'),('20261227002100','Phase 10')
)
select expected.phase, expected.version, exists(select 1 from public.app_schema_versions marker where marker.version=expected.version) as marker_present
from expected order by expected.version;

select object_name, object_present from (values
  ('expenses',to_regclass('public.expenses') is not null),
  ('expense_allocations',to_regclass('public.expense_allocations') is not null),
  ('customer_documents',to_regclass('public.customer_documents') is not null),
  ('mutation_requests',to_regclass('public.mutation_requests') is not null),
  ('audit_logs',to_regclass('public.audit_logs') is not null),
  ('private.active_owner(boolean)',to_regprocedure('private.active_owner(boolean)') is not null),
  ('private.phase5_transactions_enabled()',to_regprocedure('private.phase5_transactions_enabled()') is not null),
  ('public.close_financial_period(date,jsonb,jsonb,uuid,text)',to_regprocedure('public.close_financial_period(date,jsonb,jsonb,uuid,text)') is not null)
) as objects(object_name,object_present);

select
  to_regclass('public.financial_period_closures') is not null as period_closure_table_present,
  to_regclass('public.expense_booking_allocation_sets') is not null as allocation_sets_present,
  to_regclass('public.expense_booking_allocations') is not null as allocation_rows_present,
  to_regprocedure('public.restore_archived_customer(uuid,integer,uuid,text)') is not null as restore_rpc_present,
  to_regprocedure('public.allocate_expense_across_bookings(uuid,jsonb,text,uuid,text)') is not null as allocation_rpc_present,
  to_regprocedure('public.get_owner_movement_summary(date,date)') is not null as owner_analytics_rpc_present,
  to_regprocedure('public.close_financial_period(date,jsonb,jsonb,uuid,text)') is not null as close_rpc_present,
  to_regprocedure('public.reopen_financial_period(date,text,uuid,text)') is not null as reopen_rpc_present;

-- Do not run install_phase10.sql if prerequisites are absent, marker 021 exists,
-- or any Phase 10 object exists without marker 021. Review the actual schema first.
