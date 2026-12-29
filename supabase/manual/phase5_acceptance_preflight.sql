-- Read-only Phase 5 acceptance preflight for Supabase SQL Editor.
-- It never changes feature gates, migration markers, or business data.

with required_objects(name, present) as (
  values
    ('Phase 5 marker 015', exists(select 1 from public.app_schema_versions where version='20261227001500')),
    ('Phase 4 marker 014', exists(select 1 from public.app_schema_versions where version='20261226001400')),
    ('Business policy status RPC', to_regprocedure('public.get_business_policy_status()') is not null),
    ('Finance readiness RPC', to_regprocedure('public.get_finance_readiness()') is not null),
    ('Customer RPC', to_regprocedure('public.save_customer(uuid,integer,text,text,text,text,text,uuid,text)') is not null),
    ('Booking RPC', to_regprocedure('public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') is not null),
    ('Outside Vanta booking RPC', to_regprocedure('public.confirm_booking_with_staff_and_payment_details(jsonb,jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') is not null),
    ('Staff wage RPC', to_regprocedure('public.confirm_staff_wage_incurred(uuid,boolean,text,uuid,text)') is not null),
    ('Staff salary payment RPC', to_regprocedure('public.record_staff_salary_payment(uuid,numeric,text,uuid,date,time,text,text,text,text,text,text,uuid,text)') is not null),
    ('Expense RPC', to_regprocedure('public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)') is not null),
    ('Supplier RPC', to_regprocedure('public.save_supplier(jsonb,uuid,text)') is not null),
    ('Supplier payment RPC', to_regprocedure('public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)') is not null),
    ('Owner transaction RPC', to_regprocedure('public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text)') is not null),
    ('Transfer RPC', to_regprocedure('public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text)') is not null),
    ('Reconciliation RPC', to_regprocedure('public.save_account_reconciliation(uuid,date,numeric,text,uuid,text)') is not null),
    ('Reversal RPC', to_regprocedure('public.reverse_finance_movement(uuid,date,text,uuid,text)') is not null),
    ('Private bill bucket', exists(select 1 from storage.buckets where id='sla-private-bills' and public=false)),
    ('Phase 4 acceptance gate', coalesce((select enabled from private.feature_gates where gate_name='phase4_financial_posting'),false)),
    ('Phase 5 posting gate', coalesce((select enabled from private.feature_gates where gate_name='phase5_financial_posting'),false)),
    ('Phase 4 bookings.cooking_location text', exists(select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='cooking_location' and data_type='text')),
    ('Phase 4 bookings.ingredients_supplied_by text', exists(select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='ingredients_supplied_by' and data_type='text')),
    ('Phase 4 bookings.special_instructions text', exists(select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='special_instructions' and data_type='text')),
    ('Phase 4 expenses.amount NUMERIC(16,2)', exists(select 1 from information_schema.columns where table_schema='public' and table_name='expenses' and column_name='amount' and data_type='numeric' and numeric_precision=16 and numeric_scale=2)),
    ('Phase 4 expenses.incurred_date date', exists(select 1 from information_schema.columns where table_schema='public' and table_name='expenses' and column_name='incurred_date' and data_type='date')),
    ('Phase 4 expenses.source_id uuid', exists(select 1 from information_schema.columns where table_schema='public' and table_name='expenses' and column_name='source_id' and data_type='uuid')),
    ('Phase 4 expenses.source_type text', exists(select 1 from information_schema.columns where table_schema='public' and table_name='expenses' and column_name='source_type' and data_type='text')),
    ('Phase 4 money_movements.expense_id uuid', exists(select 1 from information_schema.columns where table_schema='public' and table_name='money_movements' and column_name='expense_id' and data_type='uuid')),
    ('Phase 12.2 acceptance migration 024', exists(select 1 from public.app_schema_versions where version='20261228002400')),
    ('Acceptance result table', to_regclass('public.phase5_acceptance_runs') is not null),
    ('Owner acceptance runner', to_regprocedure('public.run_phase5_acceptance_tests()') is not null)
)
select name, present, case when present then 'READY' else 'REVIEW' end as status
from required_objects
order by name;

-- API-role privilege checks. Expected: anonymous SELECT and authenticated direct
-- policy/finance writes are false; owner-authorized RPC execute is true.
select
  case when to_regclass('public.customers') is null then false else has_table_privilege('anon',to_regclass('public.customers'),'select') end as anon_customer_read,
  case when to_regclass('public.bookings') is null then false else has_table_privilege('anon',to_regclass('public.bookings'),'select') end as anon_booking_read,
  case when to_regclass('public.business_policy_versions') is null then false else has_table_privilege('authenticated',to_regclass('public.business_policy_versions'),'insert') end as direct_policy_insert,
  case when to_regclass('public.business_policy_versions') is null then false else has_table_privilege('authenticated',to_regclass('public.business_policy_versions'),'update') end as direct_policy_update,
  case when to_regclass('public.money_movements') is null then false else has_table_privilege('authenticated',to_regclass('public.money_movements'),'insert') end as direct_movement_insert,
  case when to_regclass('public.money_movements') is null then false else has_table_privilege('authenticated',to_regclass('public.money_movements'),'update') end as direct_movement_update,
  case when to_regprocedure('public.run_phase5_acceptance_tests()') is null then false
    else has_function_privilege('anon',to_regprocedure('public.run_phase5_acceptance_tests()'),'execute') end as anon_acceptance_test,
  case when to_regprocedure('public.run_phase5_acceptance_tests()') is null then false
    else has_function_privilege('authenticated',to_regprocedure('public.run_phase5_acceptance_tests()'),'execute') end as owner_acceptance_rpc_execute;
