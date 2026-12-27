-- Read-only Phase 3.13 preflight. Run before installer parts 7–9.
-- This script does not alter tables, policies, storage objects or business rows.

select version
from public.app_schema_versions
where version in ('20261226001100', '20261226001200', '20261226001300')
order by version;

select object_name, object_exists
from (values
  ('public.accounts', to_regclass('public.accounts') is not null),
  ('public.money_movements', to_regclass('public.money_movements') is not null),
  ('public.business_policy_versions', to_regclass('public.business_policy_versions') is not null),
  ('public.mutation_requests', to_regclass('public.mutation_requests') is not null),
  ('public.bank_account_details', to_regclass('public.bank_account_details') is not null),
  ('public.upi_payment_accounts', to_regclass('public.upi_payment_accounts') is not null),
  ('public.money_movement_payment_details', to_regclass('public.money_movement_payment_details') is not null)
) as expected(object_name, object_exists)
order by object_name;

select relation.relname as table_name, relation.relrowsecurity as row_security_enabled
from pg_class relation
join pg_namespace namespace on namespace.oid = relation.relnamespace
where namespace.nspname = 'public' and relation.relkind = 'r'
  and relation.relname in ('accounts', 'money_movements', 'business_policy_versions', 'bank_account_details', 'upi_payment_accounts', 'money_movement_payment_details')
order by relation.relname;

select policyname, tablename, cmd, roles
from pg_policies
where schemaname = 'public'
  and tablename in ('accounts', 'money_movements', 'business_policy_versions', 'bank_account_details', 'upi_payment_accounts', 'money_movement_payment_details')
order by tablename, policyname;

select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id in ('payment-artifacts', 'sla-private-bills')
order by id;

do $$
declare duplicate_reference_groups bigint := 0; duplicate_bank_account_groups bigint := 0;
  duplicate_default_groups bigint := 0; duplicate_active_vpa_groups bigint := 0; duplicate_opening_groups bigint := 0;
begin
  if to_regclass('public.money_movements') is not null then
    execute $q$
      select count(*) from (
        select lower(btrim(reference_number))
        from public.money_movements
        where movement_type in ('customer_advance', 'customer_payment') and btrim(reference_number) <> ''
        group by lower(btrim(reference_number)) having count(*) > 1
      ) duplicate_groups
    $q$ into duplicate_reference_groups;
  end if;
  if to_regclass('public.bank_account_details') is not null then
    execute $q$
      select count(*) from (
        select lower(btrim(bank_name)), account_number
        from public.bank_account_details
        group by lower(btrim(bank_name)), account_number having count(*) > 1
      ) duplicate_groups
    $q$ into duplicate_bank_account_groups;
  end if;
  if to_regclass('public.accounts') is not null and exists(
    select 1 from information_schema.columns where table_schema = 'public' and table_name = 'accounts' and column_name = 'is_default'
  ) then
    execute $q$
      select count(*) from (
        select account_type from public.accounts where is_default group by account_type having count(*) > 1
      ) duplicate_groups
    $q$ into duplicate_default_groups;
  end if;
  if to_regclass('public.upi_payment_accounts') is not null then
    execute $q$
      select count(*) from (
        select normalized_upi_id from public.upi_payment_accounts where active group by normalized_upi_id having count(*) > 1
      ) duplicate_groups
    $q$ into duplicate_active_vpa_groups;
  end if;
  if to_regclass('public.money_movements') is not null then
    execute $q$
      select count(*) from (
        select account_id from public.money_movements where movement_type = 'opening_balance' group by account_id having count(*) > 1
      ) duplicate_groups
    $q$ into duplicate_opening_groups;
  end if;
  raise notice 'Duplicate posted UPI/bank references: %', duplicate_reference_groups;
  raise notice 'Duplicate bank name/account-number groups: %', duplicate_bank_account_groups;
  raise notice 'Accounts with multiple defaults of one type: %', duplicate_default_groups;
  raise notice 'Duplicate active UPI IDs: %', duplicate_active_vpa_groups;
  raise notice 'Accounts with duplicate opening movements: %', duplicate_opening_groups;
end;
$$;

-- Stop if 011 and 012 are not both installed, or if 013 was already partially/applied.
-- Review every result above against hosted objects before running installer part 7.
