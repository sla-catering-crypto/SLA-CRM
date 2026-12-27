-- Read-only Phase 3.14 repair verification.
-- Run before and after repair in the hosted Supabase SQL Editor.
-- This file does not modify database objects or records.

-- 1. App-managed migration markers (Supabase migration history is not used).
select version
from public.app_schema_versions
where version in ('20261226001100', '20261226001200', '20261226001300')
order by version;

select to_regclass('supabase_migrations.schema_migrations') as standard_supabase_migration_history_table;

-- 2. Phase 3 object presence and RLS state.
select expected.object_name,
       to_regclass(expected.object_name) is not null as object_exists,
       relation.relrowsecurity as rls_enabled,
       relation.relforcerowsecurity as force_rls
from (values
  ('public.customers'), ('public.bookings'), ('public.booking_sessions'),
  ('public.booking_menu_items'), ('public.accounts'), ('public.money_movements'),
  ('public.booking_status_history'), ('public.booking_adjustments'),
  ('public.business_policy_versions'), ('public.bank_account_details'),
  ('public.upi_payment_accounts'), ('public.money_movement_payment_details')
) as expected(object_name)
left join pg_class relation on relation.oid = to_regclass(expected.object_name)
order by expected.object_name;

-- 3. Required function signatures and role permissions.
with expected(signature) as (
  values
    ('private.normalize_indian_mobile(text)'),
    ('private.reject_immutable_financial_change()'),
    ('public.search_customers(text,integer,integer,text)'),
    ('public.save_customer(uuid,integer,text,text,text,text,text,uuid,text)'),
    ('public.archive_customer(uuid,integer,uuid,text)'),
    ('public.save_booking_draft(jsonb,uuid,text)'),
    ('public.save_incomplete_booking_draft(jsonb,uuid,integer,uuid,text)'),
    ('private.reject_immutable_policy_change()'),
    ('public.get_business_policy()'),
    ('public.get_business_policy_history(integer)'),
    ('public.set_business_policy(jsonb,uuid,text)'),
    ('public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)'),
    ('public.record_booking_payment(uuid,numeric,text,uuid,date,text,text,uuid,text)'),
    ('public.reverse_booking_movement(uuid,date,text,uuid,text)'),
    ('public.cancel_booking(uuid,integer,numeric,date,text,text,uuid,date,text,text,uuid,text)'),
    ('public.complete_booking_session(uuid,uuid,integer,uuid,text)'),
    ('public.create_receiving_account(text,text)'),
    ('private.booking_net_collections(uuid)'),
    ('public.get_business_policy_status()'),
    ('public.ensure_initial_business_policy()'),
    ('private.payment_account_balance(uuid)'),
    ('public.get_payment_accounts()'),
    ('public.get_payment_account_for_edit(uuid)'),
    ('public.save_payment_account(uuid,text,text,text,text,text,text,text,text,text,text,text,numeric,date,boolean,uuid,text)'),
    ('public.set_payment_account_active(uuid,boolean)'),
    ('public.set_default_payment_account(uuid,boolean)'),
    ('public.record_account_opening_balance(uuid,numeric,date,uuid,text)'),
    ('public.reverse_account_opening_balance(uuid,date,text,uuid,text)'),
    ('public.save_upi_payment_account(uuid,text,text,text,text,uuid,text,text,boolean,boolean,uuid,text)'),
    ('public.set_upi_payment_account_state(uuid,boolean,boolean)'),
    ('private.validate_payment_submission(text,uuid,text,time,text,text,uuid,text)'),
    ('private.attach_payment_details(uuid,text,time,text,text,uuid,text)'),
    ('public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)'),
    ('public.record_booking_payment_with_details(uuid,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)')
)
select expected.signature,
       proc.oid is not null as installed,
       proc.prosecdef as security_definer,
       case when proc.oid is null then null else has_function_privilege('authenticated', proc.oid, 'EXECUTE') end as authenticated_execute,
       case when proc.oid is null then null else has_function_privilege('anon', proc.oid, 'EXECUTE') end as anon_execute
from expected
left join pg_proc proc on proc.oid = to_regprocedure(expected.signature)
order by expected.signature;

-- 4. Required RLS policies.
select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where (schemaname = 'public' and tablename in (
    'customers', 'bookings', 'booking_sessions', 'booking_menu_items', 'accounts',
    'money_movements', 'booking_status_history', 'booking_adjustments',
    'business_policy_versions', 'bank_account_details', 'upi_payment_accounts',
    'money_movement_payment_details'))
   or (schemaname = 'storage' and tablename = 'objects' and policyname like 'payment_artifacts_owner_%')
order by schemaname, tablename, policyname;

-- Append-only safeguards restored by migrations 011–013.
select table_relation.relname as table_name, trigger_row.tgname as trigger_name,
       trigger_function.oid::regprocedure as trigger_function
from pg_trigger trigger_row
join pg_class table_relation on table_relation.oid=trigger_row.tgrelid
join pg_namespace table_schema on table_schema.oid=table_relation.relnamespace
join pg_proc trigger_function on trigger_function.oid=trigger_row.tgfoid
where not trigger_row.tgisinternal and table_schema.nspname='public'
  and trigger_row.tgname in ('money_movements_immutable','booking_status_history_immutable',
    'booking_adjustments_immutable','business_policy_versions_immutable','money_movement_payment_details_immutable')
order by table_name, trigger_name;

-- 5. Phase 3.13 private payment bucket.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id in ('payment-artifacts', 'sla-private-bills')
order by id;

-- 6. Policy row health, without invoking the owner-only RPC from SQL Editor.
do $$
declare
  policy_row record;
  row_count bigint := 0;
  missing text[] := array[]::text[];
begin
  if to_regclass('public.business_policy_versions') is null then
    raise notice 'POLICY_STATUS=missing_table';
    return;
  end if;
  execute 'select * from public.business_policy_versions
           where effective_at <= statement_timestamp()
           order by effective_at desc, version desc limit 1'
    into policy_row;
  get diagnostics row_count = ROW_COUNT;
  if row_count = 0 then
    raise notice 'POLICY_STATUS=no_effective_policy';
    return;
  end if;
  if policy_row.gst_registration_status <> 'unregistered'
      or policy_row.gst_collection_enabled or policy_row.gst_tax_invoices_enabled then
    missing := array_append(missing, 'GST policy must remain unregistered with collection and invoices off');
  end if;
  if not policy_row.per_plate_enabled and not policy_row.fixed_contract_enabled then
    missing := array_append(missing, 'At least one supported pricing mode');
  end if;
  if policy_row.advance_required or policy_row.minimum_advance <> 0 then
    missing := array_append(missing, 'Zero-advance confirmation must remain permitted');
  end if;
  if cardinality(policy_row.allowed_payment_methods) = 0 then
    missing := array_append(missing, 'At least one payment method');
  end if;
  if not policy_row.fixed_discount_enabled and not policy_row.percentage_discount_enabled then
    missing := array_append(missing, 'At least one supported discount mode');
  end if;
  if policy_row.percentage_discount_basis <> 'full_subtotal'
      or policy_row.cancellation_policy <> 'case_by_case'
      or not policy_row.customer_credit_enabled
      or policy_row.vehicle_charge_mode <> 'separate'
      or policy_row.time_format <> '12_hour' then
    missing := array_append(missing, 'Approved discount, cancellation, credit, vehicle and time settings');
  end if;
  if policy_row.currency <> 'INR' or policy_row.currency_precision <> 2
      or policy_row.timezone <> 'Asia/Kolkata' then
    missing := array_append(missing, 'INR, two decimals and Asia/Kolkata');
  end if;
  raise notice 'POLICY_VERSION=%; POLICY_STATUS=%; MISSING_CONFIGURATION=%',
    policy_row.version,
    case when cardinality(missing) = 0 then 'verified' else 'invalid_configuration' end,
    coalesce(array_to_string(missing, '; '), '(none)');
exception when others then
  raise notice 'POLICY_DIAGNOSTIC_FAILED; SQLSTATE=%; MESSAGE=%', sqlstate, sqlerrm;
end;
$$;

-- 7. Compare each app marker to the core objects that the corresponding
-- repository migration owns. This is diagnostic only and never changes markers.
with checks(migration, requirement, installed) as (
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
    ('011','policy public.owner_read_bookings',exists(select 1 from pg_policies where schemaname='public' and tablename='bookings' and policyname='owner_read_bookings' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')),
    ('012','table public.business_policy_versions',to_regclass('public.business_policy_versions') is not null),
    ('012','column bookings.discount_type',exists(select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='discount_type')),
    ('012','column bookings.policy_snapshot',exists(select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='policy_snapshot')),
    ('012','policy public.owner_read_business_policy_versions',exists(select 1 from pg_policies where schemaname='public' and tablename='business_policy_versions' and policyname='owner_read_business_policy_versions' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')),
    ('012','function public.get_business_policy()',to_regprocedure('public.get_business_policy()') is not null),
    ('012','function public.set_business_policy(jsonb,uuid,text)',to_regprocedure('public.set_business_policy(jsonb,uuid,text)') is not null),
    ('012','function public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)',to_regprocedure('public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)') is not null),
    ('012','function public.record_booking_payment(uuid,numeric,text,uuid,date,text,text,uuid,text)',to_regprocedure('public.record_booking_payment(uuid,numeric,text,uuid,date,text,text,uuid,text)') is not null),
    ('012','function public.cancel_booking(uuid,integer,numeric,date,text,text,uuid,date,text,text,uuid,text)',to_regprocedure('public.cancel_booking(uuid,integer,numeric,date,text,text,uuid,date,text,text,uuid,text)') is not null),
    ('013','table public.bank_account_details',to_regclass('public.bank_account_details') is not null),
    ('013','table public.upi_payment_accounts',to_regclass('public.upi_payment_accounts') is not null),
    ('013','table public.money_movement_payment_details',to_regclass('public.money_movement_payment_details') is not null),
    ('013','private bucket payment-artifacts',exists(select 1 from storage.buckets where id='payment-artifacts' and public=false)),
    ('013','storage policy payment_artifacts_owner_read',exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_read' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')),
    ('013','storage policy payment_artifacts_owner_insert',exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_insert' and cmd='INSERT' and coalesce(with_check,'') ilike '%active_owner%')),
    ('013','storage policy payment_artifacts_owner_delete',exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_delete' and cmd='DELETE' and coalesce(qual,'') ilike '%active_owner%')),
    ('013','function public.get_business_policy_status()',to_regprocedure('public.get_business_policy_status()') is not null),
    ('013','function public.get_payment_accounts()',to_regprocedure('public.get_payment_accounts()') is not null),
    ('013','function public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)',to_regprocedure('public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') is not null),
    ('013','function public.record_booking_payment_with_details(uuid,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)',to_regprocedure('public.record_booking_payment_with_details(uuid,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') is not null)
), marker_rows as (
  select case version when '20261226001100' then '011' when '20261226001200' then '012' when '20261226001300' then '013' end as migration
  from public.app_schema_versions
  where version in ('20261226001100','20261226001200','20261226001300')
), marker_state as (
  select migration, exists(select 1 from marker_rows m where m.migration=checks.migration) as marker_installed,
         count(*) as required_count,
         count(*) filter (where installed) as installed_count,
         array_agg(requirement order by requirement) filter (where not installed) as missing_requirements
  from checks
  group by migration
)
select migration, marker_installed, installed_count, required_count, missing_requirements,
       case
         when cardinality(coalesce(missing_requirements,array[]::text[])) > 0 and marker_installed then 'MARKED_BUT_OBJECTS_MISSING'
         when cardinality(coalesce(missing_requirements,array[]::text[])) > 0 then 'INCOMPLETE_OR_NOT_INSTALLED'
         when not marker_installed then 'OBJECTS_PRESENT_MARKER_ABSENT'
         else 'MARKER_AND_OBJECTS_PRESENT'
       end as migration_object_status
from marker_state
order by migration;

-- 8. Confirm that sensitive base tables remain inaccessible to anon and that
-- authenticated clients have no direct financial/policy mutation privileges.
select
  has_table_privilege('anon', 'public.customers', 'select') as anon_customer_read,
  has_table_privilege('anon', 'public.bookings', 'select') as anon_booking_read,
  case when to_regclass('public.business_policy_versions') is null then null else has_table_privilege('authenticated', to_regclass('public.business_policy_versions'), 'insert') end as direct_policy_insert,
  case when to_regclass('public.business_policy_versions') is null then null else has_table_privilege('authenticated', to_regclass('public.business_policy_versions'), 'update') end as direct_policy_update,
  has_table_privilege('authenticated', 'public.money_movements', 'insert') as direct_movement_insert,
  has_table_privilege('authenticated', 'public.money_movements', 'update') as direct_movement_update;
