-- Read-only Phase 4 verification. Run after Phase 4 migration installation.
-- This script does not change migration markers or application data.

select version, installed_at
from public.app_schema_versions
where version in ('20261226001100', '20261226001200', '20261226001300', '20261226001400')
order by version;

select
  to_regclass('public.booking_staff') is not null as booking_staff_exists,
  to_regclass('public.booking_staff_sessions') is not null as booking_staff_sessions_exists,
  to_regclass('public.expenses') is not null as expenses_exists,
  to_regclass('public.expense_adjustments') is not null as expense_adjustments_exists,
  to_regclass('public.staff_salary_payment_details') is not null as staff_payment_details_exists,
  to_regclass('private.feature_gates') is not null as feature_gates_exist,
  to_regprocedure('public.save_booking_with_staff_draft(jsonb,jsonb,uuid,text)') is not null as draft_rpc_exists,
  to_regprocedure('public.confirm_booking_with_staff_and_payment_details(jsonb,jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') is not null as confirmation_rpc_exists,
  to_regprocedure('public.get_phase4_readiness()') is not null as readiness_rpc_exists,
  to_regprocedure('public.confirm_staff_wage_incurred(uuid,boolean,text,uuid,text)') is not null as incur_wage_rpc_exists,
  to_regprocedure('public.record_staff_salary_payment(uuid,numeric,text,uuid,date,time,text,text,text,text,text,text,uuid,text)') is not null as salary_payment_rpc_exists,
  to_regprocedure('public.reverse_staff_salary_payment(uuid,text,uuid,text)') is not null as salary_reversal_rpc_exists,
  to_regprocedure('public.adjust_staff_wage(uuid,numeric,text,uuid,text)') is not null as adjust_wage_rpc_exists;

select
  c.relname as tablename,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('booking_staff', 'booking_staff_sessions', 'expenses', 'expense_adjustments', 'staff_salary_payment_details')
order by c.relname;

select tablename, policyname, roles, cmd, qual, with_check
from pg_catalog.pg_policies
where schemaname = 'public'
  and tablename in ('booking_staff', 'booking_staff_sessions', 'expenses', 'expense_adjustments', 'staff_salary_payment_details')
order by tablename, policyname;

select
  has_table_privilege('anon', 'public.booking_staff', 'select') as anon_staff_read,
  has_table_privilege('authenticated', 'public.booking_staff', 'insert') as authenticated_staff_insert,
  has_table_privilege('authenticated', 'public.booking_staff', 'update') as authenticated_staff_update,
  has_table_privilege('authenticated', 'public.booking_staff_sessions', 'insert') as authenticated_staff_link_insert,
  has_table_privilege('authenticated', 'public.expenses', 'insert') as authenticated_expense_insert,
  has_table_privilege('authenticated', 'public.money_movements', 'insert') as authenticated_movement_insert,
  has_function_privilege('anon', 'public.save_booking_with_staff_draft(jsonb,jsonb,uuid,text)', 'execute') as anon_can_save_staff_booking,
  has_function_privilege('authenticated', 'public.save_booking_with_staff_draft(jsonb,jsonb,uuid,text)', 'execute') as authenticated_can_save_staff_booking,
  has_function_privilege('anon', 'public.confirm_booking_with_staff_and_payment_details(jsonb,jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)', 'execute') as anon_can_confirm_staff_booking,
  has_function_privilege('authenticated', 'public.confirm_booking_with_staff_and_payment_details(jsonb,jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)', 'execute') as authenticated_can_confirm_staff_booking,
  has_function_privilege('anon', 'public.record_staff_salary_payment(uuid,numeric,text,uuid,date,time,text,text,text,text,text,text,uuid,text)', 'execute') as anon_can_pay_wages,
  has_function_privilege('authenticated', 'public.record_staff_salary_payment(uuid,numeric,text,uuid,date,time,text,text,text,text,text,text,uuid,text)', 'execute') as authenticated_can_call_salary_rpc;

select gate_name, enabled, updated_at
from private.feature_gates
where gate_name = 'phase4_financial_posting';

-- SQL Editor has no authenticated owner session. Inspect the active policy row here,
-- then verify the owner-only get_business_policy_status RPC in the application.
select version, effective_at, gst_registration_status, gst_collection_enabled, gst_tax_invoices_enabled,
       per_plate_enabled, fixed_contract_enabled, advance_required, minimum_advance,
       allowed_payment_methods, fixed_discount_enabled, percentage_discount_enabled,
       percentage_discount_basis, currency, currency_precision, timezone, time_format
from public.business_policy_versions
where effective_at <= now()
order by effective_at desc, version desc
limit 1;

select
  conname,
  pg_catalog.pg_get_constraintdef(oid) as definition
from pg_catalog.pg_constraint
where conrelid in ('public.booking_staff_sessions'::regclass, 'public.money_movements'::regclass)
  and conname in (
    'booking_staff_sessions_assignment_booking_fk',
    'booking_staff_sessions_session_booking_fk',
    'money_movements_staff_expense_check'
  )
order by conname;

select indexname, indexdef
from pg_catalog.pg_indexes
where schemaname = 'public'
  and indexname in (
    'booking_staff_sessions_staff_assignment_id_booking_session_id_key',
    'expenses_one_active_staff_wage_uq',
    'booking_sessions_booking_client_reference_uq'
  )
order by indexname;

select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'payment-artifacts';

select
  count(*) filter (where e.status = 'incurred') as incurred_staff_expenses,
  count(*) filter (where e.status = 'incurred' and e.source_type = 'booking_staff') as active_worker_day_expenses,
  count(*) filter (where e.status = 'incurred' and e.source_type = 'booking_staff')
    - count(distinct e.source_id) filter (where e.status = 'incurred' and e.source_type = 'booking_staff') as duplicate_active_worker_day_expenses
from public.expenses e;

select
  c.relname,
  a.attname,
  pg_catalog.format_type(a.atttypid, a.atttypmod) as column_type
from pg_catalog.pg_attribute a
join pg_catalog.pg_class c on c.oid = a.attrelid
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and ((c.relname = 'bookings' and a.attname in ('cooking_location', 'ingredients_supplied_by', 'special_instructions'))
    or (c.relname = 'money_movements' and a.attname = 'expense_id')
    or (c.relname = 'expenses' and a.attname in ('amount', 'incurred_date', 'source_type', 'source_id')))
  and a.attnum > 0 and not a.attisdropped
order by c.relname, a.attname;

-- The gate must remain false until an owner has passed and reviewed the Phase 3.14 synthetic booking and payment checks.
