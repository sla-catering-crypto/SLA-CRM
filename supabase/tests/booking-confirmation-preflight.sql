-- Read-only diagnostic for the disabled Confirm booking action.
-- Run in Supabase SQL Editor as an administrator. This script does not write
-- business rows, policy rows, migration markers, grants, or database objects.

-- 1) Migration markers used by the booking and business-policy RPCs.
select version
from public.app_schema_versions
where version in ('20261226001100', '20261226001200', '20261226001300')
order by version;

-- 2) Required RPCs and their execution privileges. A missing function or a
-- missing authenticated grant can leave the booking form unable to verify.
with expected(signature) as (
  values
    ('public.get_business_policy_status()'),
    ('public.ensure_initial_business_policy()'),
    ('public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)')
)
select expected.signature,
       proc.oid is not null as installed,
       proc.prosecdef as security_definer,
       case when proc.oid is null then null
            else has_function_privilege('authenticated', proc.oid, 'EXECUTE') end as authenticated_can_execute,
       case when proc.oid is null then null
            else has_function_privilege('anon', proc.oid, 'EXECUTE') end as anon_can_execute
from expected
left join pg_proc proc on proc.oid = to_regprocedure(expected.signature)
order by expected.signature;

-- 3) Active Super Admin profile count. The live RPC additionally requires an
-- authenticated AAL2 session; SQL Editor cannot validate that session claim.
select role_code, active, count(*) as profile_count
from public.profiles
where role_code = 'super_admin'
group by role_code, active
order by active desc;

-- 4) Read-only equivalent of the policy status checks in migration 013.
-- It reports the effective version and each configuration condition that
-- could make verification_status differ from 'verified'.
do $$
declare
  policy_row record;
  matched_rows bigint := 0;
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
  get diagnostics matched_rows = ROW_COUNT;

  if matched_rows = 0 then
    raise notice 'POLICY_STATUS=no_effective_policy';
    return;
  end if;

  if policy_row.gst_registration_status <> 'unregistered'
      or policy_row.gst_collection_enabled
      or policy_row.gst_tax_invoices_enabled then
    missing := array_append(missing, 'GST policy must remain unregistered with collection and invoices off');
  end if;
  if not policy_row.per_plate_enabled and not policy_row.fixed_contract_enabled then
    missing := array_append(missing, 'At least one supported pricing mode');
  end if;
  if policy_row.advance_required and policy_row.minimum_advance <= 0 then
    missing := array_append(missing, 'A positive minimum advance when advances are required');
  end if;
  if cardinality(policy_row.allowed_payment_methods) = 0 then
    missing := array_append(missing, 'At least one payment method');
  end if;
  if not policy_row.fixed_discount_enabled and not policy_row.percentage_discount_enabled then
    missing := array_append(missing, 'At least one supported discount mode');
  end if;
  if policy_row.currency <> 'INR' or policy_row.currency_precision <> 2
      or policy_row.timezone <> 'Asia/Kolkata' then
    missing := array_append(missing, 'INR, two decimals and Asia/Kolkata');
  end if;

  raise notice 'POLICY_VERSION=%; POLICY_EFFECTIVE_AT=%; POLICY_STATUS=%; MISSING_CONFIGURATION=%',
    policy_row.version, policy_row.effective_at,
    case when cardinality(missing) = 0 then 'verified' else 'invalid_configuration' end,
    coalesce(array_to_string(missing, '; '), '(none)');
exception when others then
  raise notice 'POLICY_DIAGNOSTIC_FAILED; SQLSTATE=%; MESSAGE=%', sqlstate, sqlerrm;
end;
$$;

-- 5) RLS and policy rows for business policy and booking tables.
select relation.relname as table_name,
       relation.relrowsecurity as row_security_enabled,
       relation.relforcerowsecurity as force_row_security
from pg_class relation
join pg_namespace namespace on namespace.oid = relation.relnamespace
where namespace.nspname = 'public'
  and relation.relname in ('business_policy_versions', 'bookings', 'booking_sessions', 'money_movements')
  and relation.relkind = 'r'
order by relation.relname;

select tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('business_policy_versions', 'bookings', 'booking_sessions', 'money_movements')
order by tablename, policyname;

-- No payment accounts are required for a zero-advance booking. These counts
-- are informational and must not be used as a confirmation precondition.
do $$
begin
  if to_regclass('public.accounts') is null then
    raise notice 'PAYMENT_ACCOUNT_TABLE=missing (irrelevant when advance is zero)';
  else
    raise notice 'PAYMENT_ACCOUNT_COUNTS=%', (
      select coalesce(jsonb_object_agg(account_type, account_count), '{}'::jsonb)
      from (
        select account_type, count(*) filter (where active) as account_count
        from public.accounts group by account_type
      ) counts
    );
  end if;
end;
$$;
