-- Guarded reconciliation for Phase 3 markers 011-013.
-- Run only after verify_phase_3_14.sql reports 13/13, 9/9, 11/11,
-- with missing_requirements = NULL for all three migrations.
-- This records already-present migration objects; it does not create objects,
-- change business records, alter RLS, or enable the Phase 4 posting gate.

begin;

do $$
declare missing_requirements text[];
begin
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
      ('011','RLS enabled on all Phase 3.11 tables',
        coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.customers')),false)
        and coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.bookings')),false)
        and coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.booking_sessions')),false)
        and coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.booking_menu_items')),false)
        and coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.accounts')),false)
        and coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.money_movements')),false)
        and coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.booking_status_history')),false)
        and coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.booking_adjustments')),false)),
      ('011','function private.normalize_indian_mobile(text)',to_regprocedure('private.normalize_indian_mobile(text)') is not null),
      ('011','function public.search_customers(text,integer,integer,text)',to_regprocedure('public.search_customers(text,integer,integer,text)') is not null),
      ('011','function public.save_customer(uuid,integer,text,text,text,text,text,uuid,text)',to_regprocedure('public.save_customer(uuid,integer,text,text,text,text,text,uuid,text)') is not null),
      ('011','function public.save_booking_draft(jsonb,uuid,text)',to_regprocedure('public.save_booking_draft(jsonb,uuid,text)') is not null),
      ('011','policy public.owner_read_bookings',exists(
        select 1 from pg_policies where schemaname='public' and tablename='bookings'
          and policyname='owner_read_bookings' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')),
      ('011','owner read policies on Phase 3.11 tables',
        (select count(*)=8 from pg_policies where schemaname='public' and policyname in (
          'owner_read_customers','owner_read_bookings','owner_read_booking_sessions','owner_read_booking_menu_items',
          'owner_read_accounts','owner_read_money_movements','owner_read_booking_status_history','owner_read_booking_adjustments')
          and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')),
      ('011','authenticated direct writes to core tables revoked',
        not has_table_privilege('authenticated','public.customers','insert')
        and not has_table_privilege('authenticated','public.customers','update')
        and not has_table_privilege('authenticated','public.bookings','insert')
        and not has_table_privilege('authenticated','public.bookings','update')),

      ('012','table public.business_policy_versions',to_regclass('public.business_policy_versions') is not null),
      ('012','RLS enabled on business_policy_versions',
        coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.business_policy_versions')),false)),
      ('012','column bookings.discount_type',exists(
        select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='discount_type')),
      ('012','column bookings.policy_snapshot',exists(
        select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='policy_snapshot')),
      ('012','policy public.owner_read_business_policy_versions',exists(
        select 1 from pg_policies where schemaname='public' and tablename='business_policy_versions'
          and policyname='owner_read_business_policy_versions' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')),
      ('012','authenticated direct policy writes revoked',
        not has_table_privilege('authenticated','public.business_policy_versions','insert')
        and not has_table_privilege('authenticated','public.business_policy_versions','update')),
      ('012','function public.get_business_policy()',to_regprocedure('public.get_business_policy()') is not null),
      ('012','function public.set_business_policy(jsonb,uuid,text)',to_regprocedure('public.set_business_policy(jsonb,uuid,text)') is not null),
      ('012','function public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)',
        to_regprocedure('public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)') is not null),
      ('012','function public.record_booking_payment(uuid,numeric,text,uuid,date,text,text,uuid,text)',
        to_regprocedure('public.record_booking_payment(uuid,numeric,text,uuid,date,text,text,uuid,text)') is not null),
      ('012','function public.cancel_booking(uuid,integer,numeric,date,text,text,uuid,date,text,text,uuid,text)',
        to_regprocedure('public.cancel_booking(uuid,integer,numeric,date,text,text,uuid,date,text,text,uuid,text)') is not null),

      ('013','table public.bank_account_details',to_regclass('public.bank_account_details') is not null),
      ('013','table public.upi_payment_accounts',to_regclass('public.upi_payment_accounts') is not null),
      ('013','table public.money_movement_payment_details',to_regclass('public.money_movement_payment_details') is not null),
      ('013','RLS enabled on Phase 3.13 private tables',
        coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.bank_account_details')),false)
        and coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.upi_payment_accounts')),false)
        and coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.money_movement_payment_details')),false)),
      ('013','owner read policies on UPI and payment details',
        exists(select 1 from pg_policies where schemaname='public' and tablename='upi_payment_accounts'
          and policyname='owner_read_upi_payment_accounts' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')
        and exists(select 1 from pg_policies where schemaname='public' and tablename='money_movement_payment_details'
          and policyname='owner_read_money_movement_payment_details' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')),
      ('013','direct bank detail access revoked',
        not has_table_privilege('authenticated','public.bank_account_details','select')
        and not has_table_privilege('authenticated','public.bank_account_details','insert')
        and not has_table_privilege('authenticated','public.bank_account_details','update')),
      ('013','private bucket payment-artifacts',exists(
        select 1 from storage.buckets where id='payment-artifacts' and public=false)),
      ('013','storage policy payment_artifacts_owner_read',exists(
        select 1 from pg_policies where schemaname='storage' and tablename='objects'
          and policyname='payment_artifacts_owner_read' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')),
      ('013','storage policy payment_artifacts_owner_insert',exists(
        select 1 from pg_policies where schemaname='storage' and tablename='objects'
          and policyname='payment_artifacts_owner_insert' and cmd='INSERT' and coalesce(with_check,'') ilike '%active_owner%')),
      ('013','storage policy payment_artifacts_owner_delete',exists(
        select 1 from pg_policies where schemaname='storage' and tablename='objects'
          and policyname='payment_artifacts_owner_delete' and cmd='DELETE' and coalesce(qual,'') ilike '%active_owner%')),
      ('013','function public.get_business_policy_status()',to_regprocedure('public.get_business_policy_status()') is not null),
      ('013','function public.get_payment_accounts()',to_regprocedure('public.get_payment_accounts()') is not null),
      ('013','policy RPC permissions restricted to authenticated owner clients',
        has_function_privilege('authenticated','public.get_business_policy_status()','execute')
        and not has_function_privilege('anon','public.get_business_policy_status()','execute')
        and has_function_privilege('authenticated','public.get_payment_accounts()','execute')
        and not has_function_privilege('anon','public.get_payment_accounts()','execute')),
      ('013','function public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)',
        to_regprocedure('public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') is not null),
      ('013','function public.record_booking_payment_with_details(uuid,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)',
        to_regprocedure('public.record_booking_payment_with_details(uuid,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') is not null)
  )
  select array_agg(migration || ': ' || requirement order by migration, requirement)
    into missing_requirements
  from checks
  where not installed;

  if missing_requirements is not null then
    raise exception 'Refusing marker reconciliation; required objects are missing: %', missing_requirements;
  end if;

  if has_table_privilege('anon', 'public.customers', 'select')
     or has_table_privilege('anon', 'public.bookings', 'select')
     or has_table_privilege('authenticated', 'public.money_movements', 'insert')
     or has_table_privilege('authenticated', 'public.money_movements', 'update') then
    raise exception 'Refusing marker reconciliation; direct-read or direct-ledger-write privilege check failed';
  end if;

  insert into public.app_schema_versions(version)
  values ('20261226001100'), ('20261226001200'), ('20261226001300')
  on conflict (version) do nothing;

  raise notice 'Verified Phase 3 objects are present; markers 011-013 are now recorded. Phase 4 posting gate was not changed.';
end;
$$;

commit;

select version, installed_at
from public.app_schema_versions
where version in ('20261226001100','20261226001200','20261226001300')
order by version;
