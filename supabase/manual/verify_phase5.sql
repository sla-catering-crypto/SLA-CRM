-- Read-only verification for Phase 5 migration 015.
-- Execute in Supabase SQL Editor with the project selected. This script never writes rows.

-- 1. Compare each installed app marker with repository migration-owned objects.
with checks(migration,requirement,installed) as (
  values
    ('011','table public.customers',to_regclass('public.customers') is not null),
    ('011','table public.bookings',to_regclass('public.bookings') is not null),
    ('011','table public.booking_sessions',to_regclass('public.booking_sessions') is not null),
    ('011','table public.booking_menu_items',to_regclass('public.booking_menu_items') is not null),
    ('011','table public.accounts',to_regclass('public.accounts') is not null),
    ('011','table public.money_movements',to_regclass('public.money_movements') is not null),
    ('011','table public.booking_status_history',to_regclass('public.booking_status_history') is not null),
    ('011','table public.booking_adjustments',to_regclass('public.booking_adjustments') is not null),
    ('011','function private.normalize_indian_mobile(text)',to_regprocedure('private.normalize_indian_mobile(text)') is not null),
    ('011','function public.search_customers(text,integer,integer,text)',to_regprocedure('public.search_customers(text,integer,integer,text)') is not null),
    ('011','function public.save_customer(uuid,integer,text,text,text,text,text,uuid,text)',to_regprocedure('public.save_customer(uuid,integer,text,text,text,text,text,uuid,text)') is not null),
    ('011','function public.save_booking_draft(jsonb,uuid,text)',to_regprocedure('public.save_booking_draft(jsonb,uuid,text)') is not null),
    ('011','policy owner_read_bookings',exists(select 1 from pg_policies where schemaname='public' and tablename='bookings' and policyname='owner_read_bookings' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')),
    ('012','table public.business_policy_versions',to_regclass('public.business_policy_versions') is not null),
    ('012','column bookings.discount_type',exists(select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='discount_type')),
    ('012','column bookings.policy_snapshot',exists(select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='policy_snapshot')),
    ('012','policy owner_read_business_policy_versions',exists(select 1 from pg_policies where schemaname='public' and tablename='business_policy_versions' and policyname='owner_read_business_policy_versions' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')),
    ('012','function public.get_business_policy()',to_regprocedure('public.get_business_policy()') is not null),
    ('012','function public.set_business_policy(jsonb,uuid,text)',to_regprocedure('public.set_business_policy(jsonb,uuid,text)') is not null),
    ('012','function public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)',to_regprocedure('public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)') is not null),
    ('012','function public.record_booking_payment(uuid,numeric,text,uuid,date,text,text,uuid,text)',to_regprocedure('public.record_booking_payment(uuid,numeric,text,uuid,date,text,text,uuid,text)') is not null),
    ('012','function public.cancel_booking(uuid,integer,numeric,date,text,text,uuid,date,text,text,uuid,text)',to_regprocedure('public.cancel_booking(uuid,integer,numeric,date,text,text,uuid,date,text,text,uuid,text)') is not null),
    ('013','table public.bank_account_details',to_regclass('public.bank_account_details') is not null),
    ('013','table public.upi_payment_accounts',to_regclass('public.upi_payment_accounts') is not null),
    ('013','table public.money_movement_payment_details',to_regclass('public.money_movement_payment_details') is not null),
    ('013','private payment-artifacts bucket',exists(select 1 from storage.buckets where id='payment-artifacts' and not public)),
    ('013','storage payment_artifacts_owner_read',exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_read' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')),
    ('013','storage payment_artifacts_owner_insert',exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_insert' and cmd='INSERT' and coalesce(with_check,'') ilike '%active_owner%')),
    ('013','storage payment_artifacts_owner_delete',exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_delete' and cmd='DELETE' and coalesce(qual,'') ilike '%active_owner%')),
    ('013','function public.get_business_policy_status()',to_regprocedure('public.get_business_policy_status()') is not null),
    ('013','function public.get_payment_accounts()',to_regprocedure('public.get_payment_accounts()') is not null),
    ('013','private payment submission validator',to_regprocedure('private.validate_payment_submission(text,uuid,text,time,text,text,uuid,text)') is not null),
    ('013','function public.confirm_booking_with_payment_details',to_regprocedure('public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') is not null),
    ('013','function public.record_booking_payment_with_details',to_regprocedure('public.record_booking_payment_with_details(uuid,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') is not null),
    ('014','table public.booking_staff',to_regclass('public.booking_staff') is not null),
    ('014','table public.booking_staff_sessions',to_regclass('public.booking_staff_sessions') is not null),
    ('014','table public.expenses',to_regclass('public.expenses') is not null),
    ('014','table public.expense_adjustments',to_regclass('public.expense_adjustments') is not null),
    ('014','table public.staff_salary_payment_details',to_regclass('public.staff_salary_payment_details') is not null),
    ('014','private.feature_gates',to_regclass('private.feature_gates') is not null),
    ('014','function public.save_booking_with_staff_draft',to_regprocedure('public.save_booking_with_staff_draft(jsonb,jsonb,uuid,text)') is not null),
    ('014','function public.confirm_booking_with_staff_and_payment_details',to_regprocedure('public.confirm_booking_with_staff_and_payment_details(jsonb,jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') is not null),
    ('014','function public.get_phase4_readiness()',to_regprocedure('public.get_phase4_readiness()') is not null),
    ('014','function public.confirm_staff_wage_incurred',to_regprocedure('public.confirm_staff_wage_incurred(uuid,boolean,text,uuid,text)') is not null),
    ('014','function public.record_staff_salary_payment',to_regprocedure('public.record_staff_salary_payment(uuid,numeric,text,uuid,date,time,text,text,text,text,text,text,uuid,text)') is not null),
    ('014','function public.reverse_staff_salary_payment',to_regprocedure('public.reverse_staff_salary_payment(uuid,text,uuid,text)') is not null),
    ('014','function public.adjust_staff_wage',to_regprocedure('public.adjust_staff_wage(uuid,numeric,text,uuid,text)') is not null),
    ('014','policy owner_read_booking_staff',exists(select 1 from pg_policies where schemaname='public' and tablename='booking_staff' and policyname='owner_read_booking_staff' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')),
    ('014','policy owner_read_booking_staff_sessions',exists(select 1 from pg_policies where schemaname='public' and tablename='booking_staff_sessions' and policyname='owner_read_booking_staff_sessions' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')),
    ('015','table public.suppliers',to_regclass('public.suppliers') is not null),
    ('015','table public.expense_categories',to_regclass('public.expense_categories') is not null),
    ('015','table public.expense_items',to_regclass('public.expense_items') is not null),
    ('015','table public.expense_attachments',to_regclass('public.expense_attachments') is not null),
    ('015','table public.expense_allocations',to_regclass('public.expense_allocations') is not null),
    ('015','table public.account_reconciliations',to_regclass('public.account_reconciliations') is not null),
    ('015','table public.account_reconciliation_revisions',to_regclass('public.account_reconciliation_revisions') is not null),
    ('015','private.phase5_transactions_enabled()',to_regprocedure('private.phase5_transactions_enabled()') is not null),
    ('015','private.payment_account_balance_as_of(uuid,date)',to_regprocedure('private.payment_account_balance_as_of(uuid,date)') is not null),
    ('015','public.save_finance_expense',to_regprocedure('public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)') is not null),
    ('015','public.save_supplier',to_regprocedure('public.save_supplier(jsonb,uuid,text)') is not null),
    ('015','public.set_supplier_active',to_regprocedure('public.set_supplier_active(uuid,boolean,text,uuid,text)') is not null),
    ('015','public.record_supplier_payment',to_regprocedure('public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)') is not null),
    ('015','public.adjust_supplier_expense_amount',to_regprocedure('public.adjust_supplier_expense_amount(uuid,numeric,text,uuid,text)') is not null),
    ('015','public.register_expense_attachment',to_regprocedure('public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text)') is not null),
    ('015','public.record_owner_transaction',to_regprocedure('public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text)') is not null),
    ('015','public.transfer_funds',to_regprocedure('public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text)') is not null),
    ('015','public.save_account_reconciliation',to_regprocedure('public.save_account_reconciliation(uuid,date,numeric,text,uuid,text)') is not null),
    ('015','public.reverse_finance_movement',to_regprocedure('public.reverse_finance_movement(uuid,date,text,uuid,text)') is not null),
    ('015','public.get_finance_readiness()',to_regprocedure('public.get_finance_readiness()') is not null),
    ('015','private sla-private-bills bucket',exists(select 1 from storage.buckets where id='sla-private-bills' and not public)),
    ('015','storage sla_private_bills_owner_read',exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='sla_private_bills_owner_read' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')),
    ('015','storage sla_private_bills_owner_insert',exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='sla_private_bills_owner_insert' and cmd='INSERT' and coalesce(with_check,'') ilike '%active_owner%')),
    ('015','storage sla_private_bills_owner_delete_unreferenced',exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='sla_private_bills_owner_delete_unreferenced' and cmd='DELETE' and coalesce(qual,'') ilike '%active_owner%'))
), markers(migration,version) as (
  values ('011','20261226001100'),('012','20261226001200'),('013','20261226001300'),('014','20261226001400'),('015','20261227001500')
), marker_state as (
  select m.migration,exists(select 1 from public.app_schema_versions v where v.version=m.version) as marker_present,
    count(c.requirement) as required_count,count(*) filter(where c.installed) as installed_count,
    array_agg(c.requirement order by c.requirement) filter(where not c.installed) as missing_requirements
  from markers m join checks c using(migration) group by m.migration,m.version
)
select migration,marker_present,installed_count,required_count,missing_requirements,
  case when cardinality(coalesce(missing_requirements,array[]::text[]))>0 and marker_present then 'MARKED_BUT_OBJECTS_MISSING'
       when cardinality(coalesce(missing_requirements,array[]::text[]))>0 then 'INCOMPLETE_OR_NOT_INSTALLED'
       when not marker_present then 'OBJECTS_PRESENT_MARKER_ABSENT' else 'MARKER_AND_OBJECTS_PRESENT' end as migration_object_status
from marker_state order by migration;

-- 2. Missing and installed Phase 5 database objects.
with required_objects(name, present) as (
  values
    ('suppliers', to_regclass('public.suppliers') is not null),
    ('expense_categories', to_regclass('public.expense_categories') is not null),
    ('expense_items', to_regclass('public.expense_items') is not null),
    ('expense_attachments', to_regclass('public.expense_attachments') is not null),
    ('expense_allocations', to_regclass('public.expense_allocations') is not null),
    ('account_reconciliations', to_regclass('public.account_reconciliations') is not null),
    ('account_reconciliation_revisions', to_regclass('public.account_reconciliation_revisions') is not null),
    ('private.phase5_transactions_enabled()', to_regprocedure('private.phase5_transactions_enabled()') is not null),
    ('private.payment_account_balance_as_of(uuid,date)', to_regprocedure('private.payment_account_balance_as_of(uuid,date)') is not null),
    ('public.save_finance_expense', to_regprocedure('public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)') is not null),
    ('public.save_supplier', to_regprocedure('public.save_supplier(jsonb,uuid,text)') is not null),
    ('public.set_supplier_active', to_regprocedure('public.set_supplier_active(uuid,boolean,text,uuid,text)') is not null),
    ('public.record_supplier_payment', to_regprocedure('public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)') is not null),
    ('public.adjust_supplier_expense_amount', to_regprocedure('public.adjust_supplier_expense_amount(uuid,numeric,text,uuid,text)') is not null),
    ('public.register_expense_attachment', to_regprocedure('public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text)') is not null),
    ('public.record_owner_transaction', to_regprocedure('public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text)') is not null),
    ('public.transfer_funds', to_regprocedure('public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text)') is not null),
    ('public.save_account_reconciliation', to_regprocedure('public.save_account_reconciliation(uuid,date,numeric,text,uuid,text)') is not null),
    ('public.reverse_finance_movement', to_regprocedure('public.reverse_finance_movement(uuid,date,text,uuid,text)') is not null),
    ('public.get_finance_readiness', to_regprocedure('public.get_finance_readiness()') is not null)
)
select name,present from required_objects order by name;

-- 3. Required RPC execution rights. Private helpers must not be callable by API roles.
with rpc(name, signature, is_private) as (
  values
    ('save_finance_expense','public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)',false),
    ('save_supplier','public.save_supplier(jsonb,uuid,text)',false),
    ('set_supplier_active','public.set_supplier_active(uuid,boolean,text,uuid,text)',false),
    ('record_supplier_payment','public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)',false),
    ('adjust_supplier_expense_amount','public.adjust_supplier_expense_amount(uuid,numeric,text,uuid,text)',false),
    ('register_expense_attachment','public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text)',false),
    ('record_owner_transaction','public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text)',false),
    ('transfer_funds','public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text)',false),
    ('save_account_reconciliation','public.save_account_reconciliation(uuid,date,numeric,text,uuid,text)',false),
    ('reverse_finance_movement','public.reverse_finance_movement(uuid,date,text,uuid,text)',false),
    ('get_finance_readiness','public.get_finance_readiness()',false),
    ('phase5_transactions_enabled','private.phase5_transactions_enabled()',true),
    ('payment_account_balance_as_of','private.payment_account_balance_as_of(uuid,date)',true)
)
select name,to_regprocedure(signature::text) is not null as exists,
  case when to_regprocedure(signature) is null then false else has_function_privilege('authenticated',to_regprocedure(signature),'EXECUTE') end as authenticated_execute,
  case when to_regprocedure(signature) is null then false else has_function_privilege('anon',to_regprocedure(signature),'EXECUTE') end as anon_execute,
  coalesce((select bool_or(a.privilege_type='EXECUTE') from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    where p.oid=to_regprocedure(signature) and a.grantee=0),false) as public_execute,
  is_private
from rpc order by name;

-- 4. Table RLS and direct table privileges.
select c.relname,c.relrowsecurity as rls_enabled,c.relforcerowsecurity as rls_forced,
  has_table_privilege('anon',c.oid,'SELECT') as anon_select,
  has_table_privilege('authenticated',c.oid,'SELECT') as authenticated_select,
  has_table_privilege('authenticated',c.oid,'INSERT') as authenticated_insert,
  has_table_privilege('authenticated',c.oid,'UPDATE') as authenticated_update,
  has_table_privilege('authenticated',c.oid,'DELETE') as authenticated_delete
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('suppliers','expense_categories','expense_items','expense_attachments','expense_allocations','account_reconciliations','account_reconciliation_revisions','expenses','money_movements')
order by c.relname;

-- Review every Storage policy because a broad permissive policy can expand access to this private bucket.
select policyname,roles,cmd,qual,with_check from pg_policies
where schemaname='storage' and tablename='objects' order by policyname;

-- 5. Phase 5 RLS policies.
select schemaname,tablename,policyname,roles,cmd,qual,with_check
from pg_policies where schemaname='public'
  and tablename in ('suppliers','expense_categories','expense_items','expense_attachments','expense_allocations','account_reconciliations','account_reconciliation_revisions')
order by tablename,policyname;

-- 6. Private bill bucket and storage policies.
select id,name,public,file_size_limit,allowed_mime_types from storage.buckets where id='sla-private-bills';
select policyname,roles,cmd,qual,with_check from pg_policies where schemaname='storage' and tablename='objects' and policyname like 'sla_private_bills_%' order by policyname;

-- 7. Posting gates and core constraints. A false Phase 4 or Phase 5 gate is expected until owner tests pass.
select gate_name,enabled,updated_at from private.feature_gates where gate_name in ('phase4_financial_posting','phase5_financial_posting') order by gate_name;
select format('%I.%I',namespace_row.nspname,relation_row.relname) as table_name,conname,pg_get_constraintdef(constraint_row.oid) as definition
from pg_constraint constraint_row
join pg_class relation_row on relation_row.oid=constraint_row.conrelid
join pg_namespace namespace_row on namespace_row.oid=relation_row.relnamespace
where namespace_row.nspname='public'
  and relation_row.relname in ('expenses','expense_items','expense_allocations','money_movements')
order by table_name,conname;

-- 8. Exact Phase 5 object and version summary. No marker is written or repaired here.
select exists(select 1 from public.app_schema_versions where version='20261227001500') as phase5_marker_present,
  (select count(*)=11 from (values
    (to_regprocedure('public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)')),
    (to_regprocedure('public.save_supplier(jsonb,uuid,text)')),
    (to_regprocedure('public.set_supplier_active(uuid,boolean,text,uuid,text)')),
    (to_regprocedure('public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)')),
    (to_regprocedure('public.adjust_supplier_expense_amount(uuid,numeric,text,uuid,text)')),
    (to_regprocedure('public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text)')),
    (to_regprocedure('public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text)')),
    (to_regprocedure('public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text)')),
    (to_regprocedure('public.save_account_reconciliation(uuid,date,numeric,text,uuid,text)')),
    (to_regprocedure('public.reverse_finance_movement(uuid,date,text,uuid,text)')),
    (to_regprocedure('public.get_finance_readiness()'))
  ) as required(oid) where oid is not null) as all_required_public_rpcs_present,
  exists(select 1 from storage.buckets where id='sla-private-bills' and public=false and file_size_limit=10485760) as private_bill_bucket_ready,
  coalesce((select enabled from private.feature_gates where gate_name='phase4_financial_posting'),false) as phase4_gate_enabled,
  coalesce((select enabled from private.feature_gates where gate_name='phase5_financial_posting'),false) as phase5_gate_enabled;
