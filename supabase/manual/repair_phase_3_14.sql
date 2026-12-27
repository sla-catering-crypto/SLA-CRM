-- Phase 3.14 hosted database repair, derived from migrations 011, 012 and 013.
-- Run in Supabase SQL Editor as the project database administrator.
-- No customer, booking, payment or expense rows are deleted or rewritten.
-- The script reads public.app_schema_versions (the repository's marker table),
-- repairs missing schema/functions/policies, verifies all expected objects, then
-- leaves migration markers untouched and requests a schema reload after verification.
-- For SQL Editor, use the eight companion repair_phase_3_14_partNN.sql files
-- in numeric order. The consolidated file is the complete reference script.

-- BLOCK 0: show hosted markers and stop if Phase 2 dependencies are incomplete.
select version from public.app_schema_versions
where version in ('20261226001100','20261226001200','20261226001300') order by version;
select to_regclass('supabase_migrations.schema_migrations') as standard_supabase_migration_history_table;
begin;
do $$
declare missing text[] := array[]::text[]; object_name text; marker_11 boolean; marker_12 boolean; marker_13 boolean;
begin
  if to_regclass('public.app_schema_versions') is null then raise exception 'public.app_schema_versions is missing; stop for schema review'; end if;
  if to_regclass('public.profiles') is null then missing := array_append(missing, 'public.profiles'); end if;
  if to_regclass('public.audit_logs') is null then missing := array_append(missing, 'public.audit_logs'); end if;
  if to_regclass('public.mutation_requests') is null then missing := array_append(missing, 'public.mutation_requests'); end if;
  if to_regprocedure('private.active_owner(boolean)') is null then missing := array_append(missing, 'private.active_owner(boolean)'); end if;
  if to_regprocedure('public.claim_mutation_request(uuid,text,text)') is null then missing := array_append(missing, 'public.claim_mutation_request(uuid,text,text)'); end if;
  foreach object_name in array array['public.customers','public.bookings','public.booking_sessions','public.booking_menu_items','public.accounts','public.money_movements','public.booking_status_history','public.booking_adjustments'] loop
    if to_regclass(object_name) is null then missing := array_append(missing, object_name); end if;
  end loop;
  if cardinality(missing) > 0 then raise exception 'Required Phase 2/3.11 dependencies are missing: %', array_to_string(missing, ', '); end if;
  select exists(select 1 from public.app_schema_versions where version='20261226001100'),
         exists(select 1 from public.app_schema_versions where version='20261226001200'),
         exists(select 1 from public.app_schema_versions where version='20261226001300')
    into marker_11, marker_12, marker_13;
  raise notice 'Hosted markers before repair: 011=%, 012=%, 013=%', marker_11, marker_12, marker_13;
  if marker_12 and not marker_11 then raise exception 'Marker 012 exists without 011; review migration history before repair'; end if;
  if marker_13 and not marker_12 then raise exception 'Marker 013 exists without 012; review migration history before repair'; end if;
  if to_regclass('public.business_policy_versions') is not null and (
    select count(*) from information_schema.columns where table_schema='public' and table_name='business_policy_versions'
      and column_name in ('version','gst_registration_status','gst_collection_enabled','gst_tax_invoices_enabled','gst_configuration','per_plate_enabled','fixed_contract_enabled','advance_required','minimum_advance','allowed_payment_methods','fixed_discount_enabled','percentage_discount_enabled','percentage_discount_basis','cancellation_policy','customer_credit_enabled','vehicle_charge_mode','currency','currency_precision','timezone','time_format','effective_at','updated_by','updated_at')) <> 23 then
    raise exception 'business_policy_versions exists with an unexpected partial shape; stop for manual schema review';
  end if;
end;
$$;
commit;

-- BLOCK 1: repair only the missing additive Phase 3.11 prerequisites.
begin;
create sequence if not exists private.customer_code_sequence start with 1;
create sequence if not exists private.booking_code_sequence start with 1;
create sequence if not exists private.transaction_code_sequence start with 1;
create table if not exists private.financial_posting_gate (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  policy_revision text not null default 'unresolved',
  updated_at timestamptz not null default now()
);
insert into private.financial_posting_gate(singleton,enabled,policy_revision)
values (true,false,'unresolved') on conflict (singleton) do nothing;
revoke all on private.financial_posting_gate from public,anon,authenticated;
alter table public.mutation_requests add column if not exists result jsonb;

do $$ declare table_name text; policy_name text; begin
  foreach table_name in array array['customers','bookings','booking_sessions','booking_menu_items','accounts','money_movements','booking_status_history','booking_adjustments'] loop
    execute format('alter table public.%I enable row level security', table_name);
  end loop;
  if (select enabled from private.financial_posting_gate where singleton) is distinct from false then
    raise exception 'Legacy financial_posting_gate must remain false';
  end if;
  for table_name, policy_name in select * from (values
    ('customers','owner_read_customers'),('bookings','owner_read_bookings'),
    ('booking_sessions','owner_read_booking_sessions'),('booking_menu_items','owner_read_booking_menu_items'),
    ('accounts','owner_read_accounts'),('money_movements','owner_read_money_movements'),
    ('booking_status_history','owner_read_booking_status_history'),('booking_adjustments','owner_read_booking_adjustments')) p(t,p) loop
    if not exists(select 1 from pg_policies where schemaname='public' and tablename=table_name and policyname=policy_name) then
      execute format('create policy %I on public.%I for select to authenticated using ((select private.active_owner()))', policy_name, table_name);
    end if;
  end loop;
end; $$;
commit;

-- BLOCK 2: install Phase 3.12 schema only where absent and preserve any policy history.
begin;
alter table public.bookings alter column customer_id drop not null;
alter table public.bookings drop constraint if exists bookings_function_type_check;
alter table public.bookings drop constraint if exists bookings_default_venue_check;
alter table public.bookings add column if not exists discount_type text not null default 'fixed' check (discount_type in ('fixed','percentage'));
alter table public.bookings add column if not exists policy_version bigint;
alter table public.bookings add column if not exists policy_snapshot jsonb;
alter table public.bookings add column if not exists draft_payload jsonb;
do $$ begin
  if not exists(select 1 from pg_constraint where conrelid='public.bookings'::regclass and conname='bookings_discount_type_check') then
    alter table public.bookings add constraint bookings_discount_type_check check(discount_type in ('fixed','percentage'));
  end if;
end; $$;
create table if not exists public.business_policy_versions (
  version bigint generated always as identity primary key,
  gst_registration_status text not null check (gst_registration_status in ('unregistered','registered')),
  gst_collection_enabled boolean not null default false,
  gst_tax_invoices_enabled boolean not null default false,
  gst_configuration jsonb,
  per_plate_enabled boolean not null default true,
  fixed_contract_enabled boolean not null default true,
  advance_required boolean not null default false,
  minimum_advance numeric(16,2) not null default 0 check (minimum_advance >= 0),
  allowed_payment_methods text[] not null default array['cash','upi','bank_transfer']::text[],
  fixed_discount_enabled boolean not null default true,
  percentage_discount_enabled boolean not null default true,
  percentage_discount_basis text not null default 'full_subtotal' check (percentage_discount_basis='full_subtotal'),
  cancellation_policy text not null default 'case_by_case' check (cancellation_policy='case_by_case'),
  customer_credit_enabled boolean not null default true,
  vehicle_charge_mode text not null default 'separate' check (vehicle_charge_mode='separate'),
  currency text not null default 'INR' check (currency='INR'),
  currency_precision smallint not null default 2 check (currency_precision=2),
  timezone text not null default 'Asia/Kolkata' check (timezone='Asia/Kolkata'),
  time_format text not null default '12_hour' check (time_format='12_hour'),
  effective_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete restrict,
  updated_at timestamptz not null default now(),
  check (not gst_collection_enabled or (gst_registration_status='registered' and gst_configuration is not null and jsonb_typeof(gst_configuration)='object' and coalesce(gst_configuration->>'validated','false')='true' and gst_configuration ? 'tax_rate')),
  check (not gst_tax_invoices_enabled or gst_collection_enabled),
  check (allowed_payment_methods <@ array['cash','upi','bank_transfer']::text[] and cardinality(allowed_payment_methods)>0)
);
create index if not exists business_policy_effective_idx on public.business_policy_versions(effective_at desc,version desc);
alter table public.business_policy_versions enable row level security;
revoke all on public.business_policy_versions from public,anon,authenticated;
grant select on public.business_policy_versions to authenticated;
do $$ begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='business_policy_versions' and policyname='owner_read_business_policy_versions') then
    execute $policy$create policy owner_read_business_policy_versions on public.business_policy_versions for select to authenticated using ((select private.active_owner()))$policy$;
  end if;
end; $$;
insert into public.business_policy_versions (
  gst_registration_status,gst_collection_enabled,gst_tax_invoices_enabled,per_plate_enabled,fixed_contract_enabled,
  advance_required,minimum_advance,allowed_payment_methods,fixed_discount_enabled,percentage_discount_enabled,
  percentage_discount_basis,cancellation_policy,customer_credit_enabled,vehicle_charge_mode,currency,currency_precision,timezone,time_format)
select 'unregistered',false,false,true,true,false,0,array['cash','upi','bank_transfer']::text[],true,true,
  'full_subtotal','case_by_case',true,'separate','INR',2,'Asia/Kolkata','12_hour'
where not exists(select 1 from public.business_policy_versions);
commit;

-- BLOCK 3: install Phase 3.13 tables, account metadata, constraints and private bucket.
begin;
alter table public.accounts add column if not exists account_nickname text not null default '';
alter table public.accounts add column if not exists notes text not null default '';
alter table public.accounts add column if not exists is_default boolean not null default false;
alter table public.accounts add column if not exists updated_at timestamptz not null default now();
do $$ begin
  if exists(select 1 from public.accounts where is_default group by account_type having count(*)>1) then raise exception 'Multiple default accounts exist for one type; resolve without deleting records'; end if;
  if exists(select 1 from public.money_movements where movement_type not in ('customer_advance','customer_payment','refund','reversal','opening_balance')) then raise exception 'Unexpected existing movement type; stop before changing constraint'; end if;
  if exists(select 1 from public.money_movements where amount<=0 and not (movement_type='opening_balance' and amount=0)) then raise exception 'Unexpected non-positive existing movement; stop before changing constraint'; end if;
end; $$;
create unique index if not exists accounts_one_default_per_type_idx on public.accounts(account_type) where is_default;
update public.accounts set is_default=true where id=(select id from public.accounts where account_type='cash' and active order by created_at,id limit 1) and not exists(select 1 from public.accounts where account_type='cash' and is_default);
create table if not exists public.bank_account_details (
  account_id uuid primary key references public.accounts(id) on delete restrict,
  account_holder_name text not null check (length(btrim(account_holder_name)) between 1 and 120),
  bank_name text not null check (length(btrim(bank_name)) between 1 and 120),
  account_number text not null check (account_number ~ '^[0-9]{1,24}$'),
  ifsc_code text not null check (ifsc_code ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  branch_name text not null default '' check (length(branch_name)<=120),
  account_kind text not null check (account_kind in ('savings','current')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
do $$ begin
  if exists(select 1 from public.bank_account_details group by lower(btrim(bank_name)),account_number having count(*)>1) then
    raise exception 'Duplicate bank/account detail groups exist; stop for manual review before creating a unique index';
  end if;
end; $$;
create unique index if not exists bank_account_details_unique_bank_number_idx on public.bank_account_details(lower(bank_name),account_number);
alter table public.bank_account_details enable row level security;
revoke all on public.bank_account_details from public,anon,authenticated;
create table if not exists public.upi_payment_accounts (
  id uuid primary key default gen_random_uuid(), upi_id text not null check(length(btrim(upi_id)) between 3 and 255),
  normalized_upi_id text not null check(normalized_upi_id=lower(btrim(upi_id))),
  account_holder_name text not null check(length(btrim(account_holder_name)) between 1 and 120),
  application text not null check(application in ('phonepe','google_pay','paytm','bhim','other')),
  registered_mobile text not null default '' check(length(registered_mobile)<=20),
  bank_account_id uuid not null references public.accounts(id) on delete restrict,
  qr_image_path text not null default '' check(length(qr_image_path)<=500),
  display_name text not null check(length(btrim(display_name)) between 1 and 100),
  is_default boolean not null default false, active boolean not null default true,
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
do $$ begin
  if exists(select 1 from public.upi_payment_accounts where active group by normalized_upi_id having count(*)>1) then raise exception 'Duplicate active UPI IDs exist; do not deduplicate automatically'; end if;
  if (select count(*) from public.upi_payment_accounts where active and is_default)>1 then raise exception 'Multiple default active UPI accounts exist; review manually'; end if;
end; $$;
create unique index if not exists upi_payment_accounts_active_vpa_idx on public.upi_payment_accounts(normalized_upi_id) where active;
create unique index if not exists upi_payment_accounts_one_default_idx on public.upi_payment_accounts((true)) where active and is_default;
create index if not exists upi_payment_accounts_bank_idx on public.upi_payment_accounts(bank_account_id,active);
alter table public.upi_payment_accounts enable row level security;
revoke all on public.upi_payment_accounts from public,anon,authenticated;
grant select on public.upi_payment_accounts to authenticated;
do $$ begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='upi_payment_accounts' and policyname='owner_read_upi_payment_accounts') then
    execute $policy$create policy owner_read_upi_payment_accounts on public.upi_payment_accounts for select to authenticated using ((select private.active_owner()))$policy$;
  end if;
end; $$;
alter table public.money_movements alter column booking_id drop not null;
alter table public.money_movements drop constraint if exists money_movements_movement_type_check;
alter table public.money_movements add constraint money_movements_movement_type_check check(movement_type in ('customer_advance','customer_payment','refund','reversal','opening_balance'));
alter table public.money_movements drop constraint if exists money_movements_amount_check;
alter table public.money_movements add constraint money_movements_amount_check check(amount>0 or (movement_type='opening_balance' and amount=0));
do $$ begin
  if exists(select 1 from public.money_movements where movement_type='opening_balance' group by account_id having count(*)>1) then raise exception 'Duplicate account opening movements exist; do not remove records'; end if;
end; $$;
create unique index if not exists money_movements_one_account_opening_balance_idx on public.money_movements(account_id) where movement_type='opening_balance';
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('payment-artifacts','payment-artifacts',false,5242880,array['image/jpeg','image/png','image/webp']::text[])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create table if not exists public.money_movement_payment_details (
  money_movement_id uuid primary key references public.money_movements(id) on delete restrict,
  payment_method text not null check(payment_method in ('cash','upi','bank_transfer')),
  upi_account_id uuid references public.upi_payment_accounts(id) on delete restrict,
  transaction_time time not null,
  sender_name text not null default '' check(length(sender_name)<=120),
  transfer_method text check(transfer_method in ('neft','rtgs','imps','internal_bank_transfer','other')),
  proof_path text not null default '' check(length(proof_path)<=500),
  payment_metadata jsonb not null default '{}'::jsonb check(jsonb_typeof(payment_metadata)='object'),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint payment_details_method_fields_check check((payment_method='upi' and upi_account_id is not null and transfer_method is null) or (payment_method='bank_transfer' and upi_account_id is null and transfer_method is not null) or (payment_method='cash' and upi_account_id is null and transfer_method is null))
);
alter table public.money_movement_payment_details enable row level security;
revoke all on public.money_movement_payment_details from public,anon,authenticated;
grant select on public.money_movement_payment_details to authenticated;
do $$ begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='money_movement_payment_details' and policyname='owner_read_money_movement_payment_details') then
    execute $policy$create policy owner_read_money_movement_payment_details on public.money_movement_payment_details for select to authenticated using ((select private.active_owner()))$policy$;
  end if;
end; $$;
do $$ begin
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_read') then
    execute $policy$create policy payment_artifacts_owner_read on storage.objects for select to authenticated using(bucket_id='payment-artifacts' and (select private.active_owner()) and (storage.foldername(name))[1]=auth.uid()::text)$policy$;
  end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_insert') then
    execute $policy$create policy payment_artifacts_owner_insert on storage.objects for insert to authenticated with check(bucket_id='payment-artifacts' and (select private.active_owner()) and (storage.foldername(name))[1]=auth.uid()::text)$policy$;
  end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_delete') then
    execute $policy$create policy payment_artifacts_owner_delete on storage.objects for delete to authenticated using(bucket_id='payment-artifacts' and (select private.active_owner()) and (storage.foldername(name))[1]=auth.uid()::text and not exists(select 1 from public.upi_payment_accounts upi where upi.qr_image_path=name) and not exists(select 1 from public.money_movement_payment_details detail where detail.proof_path=name))$policy$;
  end if;
end; $$;
commit;

-- FUNCTION BLOCK 20261226001100 / 1: missing functions are created; an unmarked migration is refreshed from its checked-in definition.
begin;
DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001100') OR to_regprocedure('private.normalize_indian_mobile(text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION private.normalize_indian_mobile(p_mobile text)
returns text language plpgsql immutable set search_path = '' as $$
declare digits text;
begin
  digits := pg_catalog.regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g');
  if length(digits) = 12 and left(digits, 2) = '91' then digits := right(digits, 10); end if;
  if digits !~ '^[6-9][0-9]{9}$' then raise exception 'invalid Indian mobile number' using errcode = '22023'; end if;
  return digits;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001100') OR to_regprocedure('public.search_customers(text,integer,integer,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.search_customers(p_query text default '', p_limit integer default 25, p_offset integer default 0, p_sort text default 'name')
returns table(id uuid, customer_code text, full_name text, mobile text, normalized_mobile text,
  alternate_mobile text, address text, notes text, created_at timestamptz, updated_at timestamptz, revision integer, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
declare term text := lower(btrim(coalesce(p_query, ''))); digits text := pg_catalog.regexp_replace(coalesce(p_query, ''), '[^0-9]', '', 'g');
begin
  if length(digits) = 12 and left(digits, 2) = '91' then digits := right(digits, 10); end if;
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_limit not between 1 and 100 or p_offset < 0 or length(term) > 120 or p_sort not in ('name', 'recent', 'code') then raise exception 'invalid search page' using errcode = '22023'; end if;
  return query select c.id, c.customer_code, c.full_name, c.mobile, c.normalized_mobile, c.alternate_mobile,
    c.address, c.notes, c.created_at, c.updated_at, c.revision, count(*) over()
  from public.customers c
  where c.archived_at is null and (term = '' or position(term in lower(c.full_name)) > 0 or position(term in lower(c.customer_code)) > 0
    or (digits <> '' and (position(digits in c.normalized_mobile) > 0 or position(digits in coalesce(c.normalized_alternate_mobile, '')) > 0)))
  order by case when p_sort = 'recent' then c.created_at end desc nulls last,
    case when p_sort = 'code' then c.customer_code end, lower(c.full_name), c.id limit p_limit offset p_offset;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001100') OR to_regprocedure('public.save_customer(uuid,integer,text,text,text,text,text,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.save_customer(
  p_customer_id uuid, p_expected_revision integer, p_full_name text, p_mobile text,
  p_alternate_mobile text, p_address text, p_notes text, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); customer_uuid uuid; existing_result jsonb; mobile_normalized text; alternate_normalized text;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not public.claim_mutation_request(p_request_key, 'save_customer', p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id = actor and operation = 'save_customer' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate request result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  if p_full_name is null or length(btrim(p_full_name)) not between 1 and 120 or length(coalesce(p_address, '')) > 1000 or length(coalesce(p_notes, '')) > 2000 then
    raise exception 'invalid customer details' using errcode = '22023';
  end if;
  mobile_normalized := private.normalize_indian_mobile(p_mobile);
  alternate_normalized := case when nullif(btrim(coalesce(p_alternate_mobile, '')), '') is null then null else private.normalize_indian_mobile(p_alternate_mobile) end;
  if p_customer_id is null then
    insert into public.customers(full_name, mobile, normalized_mobile, alternate_mobile, normalized_alternate_mobile, address, notes, created_by)
    values (btrim(p_full_name), btrim(p_mobile), mobile_normalized, nullif(btrim(coalesce(p_alternate_mobile, '')), ''), alternate_normalized, coalesce(p_address, ''), coalesce(p_notes, ''), actor)
    returning id into customer_uuid;
  else
    update public.customers set full_name = btrim(p_full_name), mobile = btrim(p_mobile), normalized_mobile = mobile_normalized,
      alternate_mobile = nullif(btrim(coalesce(p_alternate_mobile, '')), ''), normalized_alternate_mobile = alternate_normalized,
      address = coalesce(p_address, ''), notes = coalesce(p_notes, ''), revision = revision + 1, updated_at = now()
    where id = p_customer_id and archived_at is null and revision = p_expected_revision returning id into customer_uuid;
    if customer_uuid is null then raise exception 'customer changed or is unavailable' using errcode = '40001'; end if;
  end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id)
  values (actor, case when p_customer_id is null then 'customer.created' else 'customer.updated' end, 'customer', customer_uuid::text);
  existing_result := jsonb_build_object('customer_id', customer_uuid);
  update public.mutation_requests set result = existing_result where actor_id = actor and operation = 'save_customer' and request_key = p_request_key;
  return existing_result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001100') OR to_regprocedure('public.archive_customer(uuid,integer,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.archive_customer(p_customer_id uuid, p_expected_revision integer, p_request_key uuid, p_request_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); already_archived boolean; existing_result jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not public.claim_mutation_request(p_request_key, 'archive_customer', p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id = actor and operation = 'archive_customer' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate request result missing' using errcode = '23505'; end if;
    return true;
  end if;
  if exists (select 1 from public.bookings where customer_id = p_customer_id and booking_status not in ('cancelled', 'completed')) then
    raise exception 'customer has active bookings' using errcode = '23503';
  end if;
  update public.customers set archived_at = now(), updated_at = now(), revision = revision + 1
    where id = p_customer_id and archived_at is null and revision = p_expected_revision returning true into already_archived;
  if not coalesce(already_archived, false) then raise exception 'customer changed or is unavailable' using errcode = '40001'; end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id) values (actor, 'customer.archived', 'customer', p_customer_id::text);
  update public.mutation_requests set result = jsonb_build_object('archived', true) where actor_id = actor and operation = 'archive_customer' and request_key = p_request_key;
  return true;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001100') OR to_regprocedure('public.save_booking_draft(jsonb,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.save_booking_draft(p_payload jsonb, p_request_key uuid, p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); booking_uuid uuid; customer_uuid uuid; booking_revision integer; existing_result jsonb;
  booking_code_value text; session_json jsonb; menu_json jsonb; session_uuid uuid; session_position integer := 0;
  session_start timestamptz; session_end timestamptz; pricing text; rate numeric(16,2); fee numeric(16,2);
  session_subtotal numeric(16,2); food_subtotal numeric(16,2) := 0; vehicle_value numeric(16,2);
  additional_value numeric(16,2); discount_value numeric(16,2); pretax_total numeric(16,2);
  conflict_rows jsonb := '[]'::jsonb; overlap_rows jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if jsonb_typeof(p_payload) is distinct from 'object' or jsonb_typeof(p_payload->'sessions') is distinct from 'array'
      or coalesce(jsonb_array_length(p_payload->'sessions'), 0) not between 1 and 20 then
    raise exception 'invalid booking payload' using errcode = '22023';
  end if;
  if not public.claim_mutation_request(p_request_key, 'save_booking_draft', p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id = actor and operation = 'save_booking_draft' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate request result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;

  customer_uuid := nullif(p_payload->>'customerId', '')::uuid;
  if customer_uuid is null then
    if jsonb_typeof(p_payload->'customer') <> 'object' then raise exception 'customer details required' using errcode = '22023'; end if;
    insert into public.customers(full_name, mobile, normalized_mobile, alternate_mobile, normalized_alternate_mobile, address, notes, created_by)
    values (
      btrim(p_payload#>>'{customer,fullName}'), btrim(p_payload#>>'{customer,mobile}'), private.normalize_indian_mobile(p_payload#>>'{customer,mobile}'),
      nullif(btrim(coalesce(p_payload#>>'{customer,alternateMobile}', '')), ''),
      case when nullif(btrim(coalesce(p_payload#>>'{customer,alternateMobile}', '')), '') is null then null else private.normalize_indian_mobile(p_payload#>>'{customer,alternateMobile}') end,
      coalesce(p_payload#>>'{customer,address}', ''), coalesce(p_payload#>>'{customer,notes}', ''), actor
    ) returning id into customer_uuid;
  elsif not exists (select 1 from public.customers where id = customer_uuid and archived_at is null) then
    raise exception 'customer unavailable' using errcode = '23503';
  end if;

  booking_uuid := nullif(p_payload->>'bookingId', '')::uuid;
  if booking_uuid is null then
    insert into public.bookings(customer_id, booking_type, function_type, default_venue, location_url, vehicle_charge,
      additional_charges, discount, pricing_snapshot, notes, created_by)
    values (customer_uuid, coalesce(p_payload#>>'{booking,bookingType}', 'regular'), btrim(p_payload#>>'{booking,functionType}'),
      btrim(p_payload#>>'{booking,defaultVenue}'), coalesce(p_payload#>>'{booking,locationUrl}', ''),
      coalesce(nullif(p_payload#>>'{booking,vehicleCharge}', '')::numeric, 0),
      coalesce(nullif(p_payload#>>'{booking,additionalCharges}', '')::numeric, 0),
      coalesce(nullif(p_payload#>>'{booking,discount}', '')::numeric, 0), '{"status":"pre_tax_estimate","tax_status":"not_assessed"}'::jsonb,
      coalesce(p_payload#>>'{booking,notes}', ''), actor)
    returning id, booking_code, revision into booking_uuid, booking_code_value, booking_revision;
    insert into public.booking_status_history(booking_id, previous_status, new_status, actor_id) values (booking_uuid, null, 'draft', actor);
  else
    booking_revision := nullif(p_payload->>'revision', '')::integer;
    update public.bookings set customer_id = customer_uuid, booking_type = coalesce(p_payload#>>'{booking,bookingType}', 'regular'),
      function_type = btrim(p_payload#>>'{booking,functionType}'), default_venue = btrim(p_payload#>>'{booking,defaultVenue}'),
      location_url = coalesce(p_payload#>>'{booking,locationUrl}', ''), vehicle_charge = coalesce(nullif(p_payload#>>'{booking,vehicleCharge}', '')::numeric, 0),
      additional_charges = coalesce(nullif(p_payload#>>'{booking,additionalCharges}', '')::numeric, 0),
      discount = coalesce(nullif(p_payload#>>'{booking,discount}', '')::numeric, 0),
      pricing_snapshot = '{"status":"pre_tax_estimate","tax_status":"not_assessed"}'::jsonb, notes = coalesce(p_payload#>>'{booking,notes}', ''),
      revision = revision + 1, updated_at = now()
    where id = booking_uuid and booking_status = 'draft' and revision = booking_revision
    returning booking_code, revision into booking_code_value, booking_revision;
    if booking_code_value is null then raise exception 'booking changed or is no longer a draft' using errcode = '40001'; end if;
    delete from public.booking_menu_items where booking_session_id in (select id from public.booking_sessions where booking_id = booking_uuid);
    delete from public.booking_sessions where booking_id = booking_uuid;
  end if;

  for session_json in select value from jsonb_array_elements(p_payload->'sessions') loop
    session_position := session_position + 1;
    pricing := session_json->>'pricingMode';
    if pricing not in ('per_plate', 'fixed_fee') then raise exception 'invalid session pricing mode' using errcode = '22023'; end if;
    rate := case when pricing = 'per_plate' then (session_json->>'plateRate')::numeric else null end;
    fee := case when pricing = 'fixed_fee' then (session_json->>'fixedFee')::numeric else null end;
    session_subtotal := case when pricing = 'per_plate'
      then rate * coalesce((session_json->>'billablePlates')::integer, 0)
      else fee end;
    food_subtotal := food_subtotal + session_subtotal;
    session_start := (session_json->>'startsAt')::timestamptz;
    session_end := (session_json->>'endsAt')::timestamptz;
    if session_end <= session_start then raise exception 'session end must be after start' using errcode = '22023'; end if;
    insert into public.booking_sessions(booking_id, session_code, meal_type, session_name, starts_at, ends_at, venue_override,
      expected_plates, billable_plates, served_plates, pricing_mode, plate_rate, fixed_fee, menu_pending,
      pricing_snapshot, tax_snapshot)
    values (booking_uuid, booking_code_value || '-S' || lpad(session_position::text, 2, '0'), session_json->>'mealType',
      btrim(session_json->>'sessionName'), session_start, session_end, coalesce(session_json->>'venueOverride', ''),
      coalesce((session_json->>'expectedPlates')::integer, 0), coalesce((session_json->>'billablePlates')::integer, 0),
      coalesce((session_json->>'servedPlates')::integer, 0), pricing, rate, fee,
      coalesce((session_json->>'menuPending')::boolean, false),
      jsonb_build_object('status', 'pre_tax_estimate', 'tax_status', 'not_assessed', 'pricing_mode', pricing,
        'billable_plates', coalesce((session_json->>'billablePlates')::integer, 0), 'plate_rate', rate, 'fixed_fee', fee,
        'line_total', case when pricing = 'per_plate' then rate * coalesce((session_json->>'billablePlates')::integer, 0) else fee end),
      '{"status":"not_assessed"}'::jsonb)
    returning id into session_uuid;
    select coalesce(jsonb_agg(jsonb_build_object('booking_code', b.booking_code, 'session_code', existing.session_code,
      'session_name', existing.session_name, 'starts_at', existing.starts_at, 'ends_at', existing.ends_at)), '[]'::jsonb)
      into overlap_rows
    from public.booking_sessions existing join public.bookings b on b.id = existing.booking_id
    where b.id <> booking_uuid and b.booking_status in ('confirmed', 'in_progress')
      and existing.session_status = 'scheduled' and session_start < existing.ends_at and session_end > existing.starts_at;
    conflict_rows := conflict_rows || overlap_rows;
    for menu_json in select value from jsonb_array_elements(coalesce(session_json->'menu', '[]'::jsonb)) loop
      insert into public.booking_menu_items(booking_session_id, dish_name, food_type, category, notes, display_order)
      values (session_uuid, btrim(menu_json->>'dishName'), coalesce(menu_json->>'foodType', 'vegetarian'),
        coalesce(menu_json->>'category', 'other'), coalesce(menu_json->>'notes', ''), coalesce((menu_json->>'displayOrder')::integer, 0));
    end loop;
  end loop;
  select vehicle_charge, additional_charges, discount
    into vehicle_value, additional_value, discount_value
    from public.bookings where id = booking_uuid;
  pretax_total := food_subtotal + vehicle_value + additional_value - discount_value;
  if pretax_total < 0 then raise exception 'discount exceeds the pre-tax booking amount' using errcode = '22023'; end if;
  update public.bookings set pricing_snapshot = jsonb_build_object(
    'status', 'pre_tax_estimate', 'tax_status', 'not_assessed',
    'food_subtotal', food_subtotal, 'vehicle_charge', vehicle_value,
    'additional_charges', additional_value, 'discount', discount_value,
    'grand_total_pre_tax', pretax_total
  ) where id = booking_uuid;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id)
    values (actor, 'booking.draft_saved', 'booking', booking_uuid::text);
  existing_result := jsonb_build_object('booking_id', booking_uuid, 'booking_code', booking_code_value, 'revision', booking_revision, 'status', 'draft', 'conflicts', conflict_rows);
  update public.mutation_requests set result = existing_result where actor_id = actor and operation = 'save_booking_draft' and request_key = p_request_key;
  return existing_result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001100') OR to_regprocedure('private.reject_immutable_financial_change()') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION private.reject_immutable_financial_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'posted financial history is immutable' using errcode = '55000';
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;
commit;

-- PERMISSIONS 20261226001100: repository grants/revokes are idempotently re-applied.
begin;
revoke all on function private.normalize_indian_mobile(text) from public, anon, authenticated;
revoke all on function private.reject_immutable_financial_change() from public, anon, authenticated;
revoke all on private.financial_posting_gate from public, anon, authenticated;
revoke all on public.customers, public.bookings, public.booking_sessions, public.booking_menu_items,
  public.accounts, public.money_movements, public.booking_status_history, public.booking_adjustments
  from public, anon, authenticated;
grant select on public.customers, public.bookings, public.booking_sessions, public.booking_menu_items,
  public.accounts, public.money_movements, public.booking_status_history, public.booking_adjustments to authenticated;
revoke all on function public.search_customers(text, integer, integer, text) from public, anon;
grant execute on function public.search_customers(text, integer, integer, text) to authenticated;
revoke all on function public.save_customer(uuid, integer, text, text, text, text, text, uuid, text) from public, anon;
grant execute on function public.save_customer(uuid, integer, text, text, text, text, text, uuid, text) to authenticated;
revoke all on function public.archive_customer(uuid, integer, uuid, text) from public, anon;
grant execute on function public.archive_customer(uuid, integer, uuid, text) to authenticated;
revoke all on function public.save_booking_draft(jsonb, uuid, text) from public, anon;
grant execute on function public.save_booking_draft(jsonb, uuid, text) to authenticated;
commit;

-- FUNCTION BLOCK 20261226001200 / 1: missing functions are created; an unmarked migration is refreshed from its checked-in definition.
begin;
DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001200') OR to_regprocedure('public.save_incomplete_booking_draft(jsonb,uuid,integer,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.save_incomplete_booking_draft(
  p_payload jsonb, p_booking_id uuid, p_expected_revision integer, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); booking_uuid uuid; booking_code_value text; booking_revision integer; existing_result jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if jsonb_typeof(p_payload) is distinct from 'object' or pg_column_size(p_payload) > 65536
      or length(coalesce(p_payload->>'customerName', '')) > 120
      or length(coalesce(p_payload->>'mobileNumber', '')) > 20
      or length(coalesce(p_payload->>'alternateMobile', '')) > 20
      or length(coalesce(p_payload->>'customerAddress', '')) > 1000
      or length(coalesce(p_payload->>'defaultVenue', '')) > 180
      or length(coalesce(p_payload->>'functionType', '')) > 100
      or length(coalesce(p_payload->>'locationUrl', '')) > 2048
      or length(coalesce(p_payload->>'notes', '')) > 1000
      or p_payload->>'discountType' is null or p_payload->>'discountType' not in ('fixed', 'percentage') then
    raise exception 'invalid draft fields' using errcode = '22023';
  end if;
  if jsonb_typeof(p_payload->'sessions') is distinct from 'array' then
    raise exception 'invalid draft sessions' using errcode = '22023';
  end if;
  if jsonb_array_length(p_payload->'sessions') > 20 then
    raise exception 'invalid draft sessions' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_payload->'sessions') as items(session_item)
      where jsonb_typeof(session_item) is distinct from 'object'
        or length(coalesce(session_item->>'sessionName', '')) > 80
        or length(coalesce(session_item->>'date', '')) > 10
        or length(coalesce(session_item->>'startTime', '')) > 5
        or length(coalesce(session_item->>'endTime', '')) > 5
        or length(coalesce(session_item->>'plateRate', '')) > 13
        or length(coalesce(session_item->>'fixedFee', '')) > 13
        or jsonb_typeof(session_item->'menuRows') is distinct from 'array'
        or (case when jsonb_typeof(session_item->'menuRows') = 'array' then jsonb_array_length(session_item->'menuRows') > 50 else false end)) then
    raise exception 'invalid draft session fields' using errcode = '22023';
  end if;
  if not public.claim_mutation_request(p_request_key, 'save_incomplete_booking_draft', p_request_hash) then
    select result into existing_result from public.mutation_requests
      where actor_id = actor and operation = 'save_incomplete_booking_draft' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate incomplete draft result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  if p_booking_id is null then
    insert into public.bookings(customer_id, booking_type, function_type, default_venue, location_url,
      vehicle_charge, additional_charges, discount_type, discount, pricing_snapshot, notes, created_by, draft_payload)
    values (null, 'regular', coalesce(p_payload->>'functionType', ''), coalesce(p_payload->>'defaultVenue', ''),
      coalesce(p_payload->>'locationUrl', ''), 0, 0, coalesce(p_payload->>'discountType', 'fixed'), 0,
      '{"status":"incomplete_draft","gst_status":"unregistered","gst_collection":false}'::jsonb,
      coalesce(p_payload->>'notes', ''), actor, p_payload)
    returning id, booking_code, revision into booking_uuid, booking_code_value, booking_revision;
    insert into public.booking_status_history(booking_id, previous_status, new_status, actor_id)
      values (booking_uuid, null, 'draft', actor);
  else
    if p_expected_revision is null then raise exception 'draft revision is required' using errcode = '22023'; end if;
    update public.bookings set customer_id = null, function_type = coalesce(p_payload->>'functionType', ''),
      default_venue = coalesce(p_payload->>'defaultVenue', ''), location_url = coalesce(p_payload->>'locationUrl', ''),
      vehicle_charge = 0, additional_charges = 0, discount_type = coalesce(p_payload->>'discountType', 'fixed'), discount = 0,
      pricing_snapshot = '{"status":"incomplete_draft","gst_status":"unregistered","gst_collection":false}'::jsonb,
      notes = coalesce(p_payload->>'notes', ''), draft_payload = p_payload, revision = revision + 1, updated_at = now()
    where id = p_booking_id and booking_status = 'draft' and revision = p_expected_revision
    returning id, booking_code, revision into booking_uuid, booking_code_value, booking_revision;
    if booking_uuid is null then raise exception 'booking changed or is no longer a draft' using errcode = '40001'; end if;
  end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id)
    values (actor, 'booking.incomplete_draft_saved', 'booking', booking_uuid::text);
  existing_result := pg_catalog.jsonb_build_object('booking_id', booking_uuid, 'booking_code', booking_code_value,
    'revision', booking_revision, 'status', 'draft', 'incomplete', true);
  update public.mutation_requests set result = existing_result where actor_id = actor
    and operation = 'save_incomplete_booking_draft' and request_key = p_request_key;
  return existing_result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001200') OR to_regprocedure('private.reject_immutable_policy_change()') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION private.reject_immutable_policy_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'business policy history is immutable' using errcode = '55000';
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001200') OR to_regprocedure('public.get_business_policy()') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.get_business_policy()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  select pg_catalog.to_jsonb(policy_row) into result
  from public.business_policy_versions policy_row
  where policy_row.effective_at <= now()
  order by policy_row.effective_at desc, policy_row.version desc
  limit 1;
  return result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001200') OR to_regprocedure('public.get_business_policy_history(integer)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.get_business_policy_history(p_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_limit not between 1 and 100 then raise exception 'invalid history limit' using errcode = '22023'; end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(history_row) order by history_row.version desc), '[]'::jsonb)
    into result
  from (select * from public.business_policy_versions order by version desc limit p_limit) history_row;
  return result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001200') OR to_regprocedure('public.set_business_policy(jsonb,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.set_business_policy(p_policy jsonb, p_request_key uuid, p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  existing_result jsonb;
  gst_status text := coalesce(p_policy->>'gstRegistrationStatus', '');
  gst_collection boolean := coalesce((p_policy->>'gstCollectionEnabled')::boolean, false);
  gst_invoices boolean := coalesce((p_policy->>'gstTaxInvoicesEnabled')::boolean, false);
  plate_enabled boolean := coalesce((p_policy->>'perPlateEnabled')::boolean, false);
  fixed_enabled boolean := coalesce((p_policy->>'fixedContractEnabled')::boolean, false);
  advance_is_required boolean := coalesce((p_policy->>'advanceRequired')::boolean, false);
  minimum numeric(16,2) := coalesce((p_policy->>'minimumAdvance')::numeric, 0);
  methods text[];
  fixed_discount boolean := coalesce((p_policy->>'fixedDiscountEnabled')::boolean, false);
  percentage_discount boolean := coalesce((p_policy->>'percentageDiscountEnabled')::boolean, false);
  discount_basis text := coalesce(p_policy->>'percentageDiscountBasis', '');
  policy_date timestamptz := coalesce(nullif(p_policy->>'effectiveAt', '')::timestamptz, now());
  inserted_version bigint;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if jsonb_typeof(p_policy) is distinct from 'object' then raise exception 'invalid business policy' using errcode = '22023'; end if;
  if not public.claim_mutation_request(p_request_key, 'set_business_policy', p_request_hash) then
    select result into existing_result from public.mutation_requests
      where actor_id = actor and operation = 'set_business_policy' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate policy result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  if jsonb_typeof(p_policy->'allowedPaymentMethods') is distinct from 'array' then
    raise exception 'choose at least one payment method' using errcode = '22023';
  end if;
  select coalesce(array_agg(value), array[]::text[]) into methods
  from jsonb_array_elements_text(p_policy->'allowedPaymentMethods') as items(value);
  if gst_status <> 'unregistered' or gst_collection or gst_invoices then
    raise exception 'GST activation requires reviewed tax configuration and a separate validated migration' using errcode = '22023';
  end if;
  if not plate_enabled and not fixed_enabled then raise exception 'at least one pricing mode must remain enabled' using errcode = '22023'; end if;
  if minimum < 0 or (not advance_is_required and minimum <> 0) then raise exception 'minimum advance is invalid' using errcode = '22023'; end if;
  if cardinality(methods) = 0 or not (methods <@ array['cash', 'upi', 'bank_transfer']::text[]) then
    raise exception 'payment methods are invalid' using errcode = '22023';
  end if;
  if percentage_discount and discount_basis <> 'full_subtotal' then
    raise exception 'percentage discounts require the approved full subtotal basis' using errcode = '22023';
  end if;
  if not fixed_discount and not percentage_discount then
    raise exception 'at least one discount mode must remain enabled' using errcode = '22023';
  end if;
  insert into public.business_policy_versions (
    gst_registration_status, gst_collection_enabled, gst_tax_invoices_enabled, per_plate_enabled,
    fixed_contract_enabled, advance_required, minimum_advance, allowed_payment_methods,
    fixed_discount_enabled, percentage_discount_enabled, percentage_discount_basis,
    cancellation_policy, customer_credit_enabled, vehicle_charge_mode, currency,
    currency_precision, timezone, time_format, effective_at, updated_by
  ) values (
    'unregistered', false, false, plate_enabled, fixed_enabled, advance_is_required, minimum, methods,
    fixed_discount, percentage_discount, 'full_subtotal', 'case_by_case',
    coalesce((p_policy->>'customerCreditEnabled')::boolean, true), 'separate', 'INR', 2,
    'Asia/Kolkata', '12_hour', policy_date, actor
  ) returning version into inserted_version;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (actor, 'business_policy.created', 'business_policy', inserted_version::text,
    pg_catalog.jsonb_build_object('version', inserted_version, 'effective_at', policy_date));
  existing_result := pg_catalog.jsonb_build_object('version', inserted_version, 'effective_at', policy_date);
  update public.mutation_requests set result = existing_result
    where actor_id = actor and operation = 'set_business_policy' and request_key = p_request_key;
  return existing_result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001200') OR to_regprocedure('public.create_receiving_account(text,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.create_receiving_account(p_account_name text, p_account_type text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare account_uuid uuid;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_account_name is null or length(btrim(p_account_name)) not between 1 and 100 or p_account_type is null or p_account_type not in ('cash', 'bank') then
    raise exception 'invalid receiving account' using errcode = '22023';
  end if;
  insert into public.accounts(account_name, account_type, created_by)
  values (btrim(p_account_name), p_account_type, auth.uid()) returning id into account_uuid;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id)
  values (auth.uid(), 'receiving_account.created', 'account', account_uuid::text);
  return pg_catalog.jsonb_build_object('account_id', account_uuid);
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001200') OR to_regprocedure('private.booking_net_collections(uuid)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION private.booking_net_collections(p_booking_id uuid)
returns numeric(16,2) language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case
    when movement.movement_type in ('customer_advance', 'customer_payment') then movement.amount
    when movement.movement_type = 'refund' then -movement.amount
    when movement.movement_type = 'reversal' and original.movement_type in ('customer_advance', 'customer_payment') then -movement.amount
    when movement.movement_type = 'reversal' and original.movement_type = 'refund' then movement.amount
    else 0 end), 0)::numeric(16,2)
  from public.money_movements movement
  left join public.money_movements original on original.id = movement.original_transaction_id
  where movement.booking_id = p_booking_id;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;
commit;

-- FUNCTION BLOCK 20261226001200 / 2: missing functions are created; an unmarked migration is refreshed from its checked-in definition.
begin;
DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001200') OR to_regprocedure('public.save_booking_draft(jsonb,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.save_booking_draft(p_payload jsonb, p_request_key uuid, p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); booking_uuid uuid; customer_uuid uuid; booking_revision integer; existing_result jsonb;
  booking_code_value text; session_json jsonb; menu_json jsonb; session_uuid uuid; session_position integer := 0;
  session_start timestamptz; session_end timestamptz; pricing text; rate numeric(16,2); fee numeric(16,2);
  session_subtotal numeric(16,2); food_subtotal numeric(16,2) := 0; vehicle_value numeric(16,2);
  additional_value numeric(16,2); discount_value numeric(16,2); discount_type_value text;
  discount_amount numeric(16,2); eligible_subtotal numeric(16,2); pretax_total numeric(16,2);
  conflict_rows jsonb := '[]'::jsonb; overlap_rows jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if jsonb_typeof(p_payload) is distinct from 'object' or jsonb_typeof(p_payload->'sessions') is distinct from 'array'
      or coalesce(jsonb_array_length(p_payload->'sessions'), 0) not between 1 and 20 then
    raise exception 'invalid booking payload' using errcode = '22023';
  end if;
  if not public.claim_mutation_request(p_request_key, 'save_booking_draft', p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id = actor and operation = 'save_booking_draft' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate request result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  customer_uuid := nullif(p_payload->>'customerId', '')::uuid;
  if customer_uuid is null then
    if jsonb_typeof(p_payload->'customer') <> 'object' then raise exception 'customer details required' using errcode = '22023'; end if;
    insert into public.customers(full_name, mobile, normalized_mobile, alternate_mobile, normalized_alternate_mobile, address, notes, created_by)
    values (
      btrim(p_payload#>>'{customer,fullName}'), btrim(p_payload#>>'{customer,mobile}'), private.normalize_indian_mobile(p_payload#>>'{customer,mobile}'),
      nullif(btrim(coalesce(p_payload#>>'{customer,alternateMobile}', '')), ''),
      case when nullif(btrim(coalesce(p_payload#>>'{customer,alternateMobile}', '')), '') is null then null else private.normalize_indian_mobile(p_payload#>>'{customer,alternateMobile}') end,
      coalesce(p_payload#>>'{customer,address}', ''), coalesce(p_payload#>>'{customer,notes}', ''), actor
    ) returning id into customer_uuid;
  elsif not exists (select 1 from public.customers where id = customer_uuid and archived_at is null) then
    raise exception 'customer unavailable' using errcode = '23503';
  end if;
  discount_type_value := coalesce(p_payload#>>'{booking,discountType}', 'fixed');
  if discount_type_value not in ('fixed', 'percentage') then raise exception 'invalid discount type' using errcode = '22023'; end if;
  booking_uuid := nullif(p_payload->>'bookingId', '')::uuid;
  if booking_uuid is null then
    insert into public.bookings(customer_id, booking_type, function_type, default_venue, location_url, vehicle_charge,
      additional_charges, discount_type, discount, pricing_snapshot, notes, created_by)
    values (customer_uuid, coalesce(p_payload#>>'{booking,bookingType}', 'regular'), btrim(p_payload#>>'{booking,functionType}'),
      btrim(p_payload#>>'{booking,defaultVenue}'), coalesce(p_payload#>>'{booking,locationUrl}', ''),
      coalesce(nullif(p_payload#>>'{booking,vehicleCharge}', '')::numeric, 0),
      coalesce(nullif(p_payload#>>'{booking,additionalCharges}', '')::numeric, 0), discount_type_value,
      coalesce(nullif(p_payload#>>'{booking,discount}', '')::numeric, 0), '{"status":"draft_pre_tax_estimate","gst_status":"unregistered","gst_collection":false}'::jsonb,
      coalesce(p_payload#>>'{booking,notes}', ''), actor)
    returning id, booking_code, revision into booking_uuid, booking_code_value, booking_revision;
    insert into public.booking_status_history(booking_id, previous_status, new_status, actor_id) values (booking_uuid, null, 'draft', actor);
  else
    booking_revision := nullif(p_payload->>'revision', '')::integer;
    update public.bookings set customer_id = customer_uuid, booking_type = coalesce(p_payload#>>'{booking,bookingType}', 'regular'),
      function_type = btrim(p_payload#>>'{booking,functionType}'), default_venue = btrim(p_payload#>>'{booking,defaultVenue}'),
      location_url = coalesce(p_payload#>>'{booking,locationUrl}', ''), vehicle_charge = coalesce(nullif(p_payload#>>'{booking,vehicleCharge}', '')::numeric, 0),
      additional_charges = coalesce(nullif(p_payload#>>'{booking,additionalCharges}', '')::numeric, 0), discount_type = discount_type_value,
      discount = coalesce(nullif(p_payload#>>'{booking,discount}', '')::numeric, 0),
      pricing_snapshot = '{"status":"draft_pre_tax_estimate","gst_status":"unregistered","gst_collection":false}'::jsonb,
      notes = coalesce(p_payload#>>'{booking,notes}', ''), draft_payload = null, revision = revision + 1, updated_at = now()
    where id = booking_uuid and booking_status = 'draft' and revision = booking_revision
    returning booking_code, revision into booking_code_value, booking_revision;
    if booking_code_value is null then raise exception 'booking changed or is no longer a draft' using errcode = '40001'; end if;
    delete from public.booking_menu_items where booking_session_id in (select id from public.booking_sessions where booking_id = booking_uuid);
    delete from public.booking_sessions where booking_id = booking_uuid;
  end if;
  for session_json in select value from jsonb_array_elements(p_payload->'sessions') loop
    session_position := session_position + 1;
    pricing := session_json->>'pricingMode';
    if pricing not in ('per_plate', 'fixed_fee') then raise exception 'invalid session pricing mode' using errcode = '22023'; end if;
    rate := case when pricing = 'per_plate' then (session_json->>'plateRate')::numeric else null end;
    fee := case when pricing = 'fixed_fee' then (session_json->>'fixedFee')::numeric else null end;
    session_subtotal := case when pricing = 'per_plate' then rate * coalesce((session_json->>'billablePlates')::integer, 0) else fee end;
    food_subtotal := food_subtotal + session_subtotal;
    session_start := (session_json->>'startsAt')::timestamptz;
    session_end := (session_json->>'endsAt')::timestamptz;
    if session_end <= session_start then raise exception 'session end must be after start' using errcode = '22023'; end if;
    insert into public.booking_sessions(booking_id, session_code, meal_type, session_name, starts_at, ends_at, venue_override,
      expected_plates, billable_plates, served_plates, pricing_mode, plate_rate, fixed_fee, menu_pending, pricing_snapshot, tax_snapshot)
    values (booking_uuid, booking_code_value || '-S' || lpad(session_position::text, 2, '0'), session_json->>'mealType',
      btrim(session_json->>'sessionName'), session_start, session_end, coalesce(session_json->>'venueOverride', ''),
      coalesce((session_json->>'expectedPlates')::integer, 0), coalesce((session_json->>'billablePlates')::integer, 0),
      coalesce((session_json->>'servedPlates')::integer, 0), pricing, rate, fee,
      coalesce((session_json->>'menuPending')::boolean, false),
      pg_catalog.jsonb_build_object('status', 'draft_pre_tax_estimate', 'pricing_mode', pricing,
        'billable_plates', coalesce((session_json->>'billablePlates')::integer, 0), 'plate_rate', rate, 'fixed_fee', fee,
        'line_total', session_subtotal),
      '{"status":"not_applicable","gst_registration_status":"unregistered"}'::jsonb)
    returning id into session_uuid;
    select coalesce(jsonb_agg(jsonb_build_object('booking_code', b.booking_code, 'session_code', existing.session_code,
      'session_name', existing.session_name, 'starts_at', existing.starts_at, 'ends_at', existing.ends_at)), '[]'::jsonb)
      into overlap_rows
    from public.booking_sessions existing join public.bookings b on b.id = existing.booking_id
    where b.id <> booking_uuid and b.booking_status in ('confirmed', 'in_progress')
      and existing.session_status = 'scheduled' and session_start < existing.ends_at and session_end > existing.starts_at;
    conflict_rows := conflict_rows || overlap_rows;
    for menu_json in select value from jsonb_array_elements(coalesce(session_json->'menu', '[]'::jsonb)) loop
      insert into public.booking_menu_items(booking_session_id, dish_name, food_type, category, notes, display_order)
      values (session_uuid, btrim(menu_json->>'dishName'), coalesce(menu_json->>'foodType', 'vegetarian'),
        coalesce(menu_json->>'category', 'other'), coalesce(menu_json->>'notes', ''), coalesce((menu_json->>'displayOrder')::integer, 0));
    end loop;
  end loop;
  select vehicle_charge, additional_charges, discount from public.bookings
    where id = booking_uuid into vehicle_value, additional_value, discount_value;
  eligible_subtotal := food_subtotal + vehicle_value + additional_value;
  if discount_type_value = 'percentage' then
    if discount_value < 0 or discount_value > 100 then raise exception 'percentage discount must be between 0 and 100' using errcode = '22023'; end if;
    discount_amount := round(eligible_subtotal * discount_value / 100, 2);
  else
    discount_amount := discount_value;
  end if;
  if discount_amount > eligible_subtotal then raise exception 'discount exceeds the eligible subtotal' using errcode = '22023'; end if;
  pretax_total := eligible_subtotal - discount_amount;
  update public.bookings set pricing_snapshot = pg_catalog.jsonb_build_object(
    'status', 'draft_pre_tax_estimate', 'gst_status', 'unregistered', 'gst_collection', false,
    'food_subtotal', food_subtotal, 'vehicle_charge', vehicle_value, 'additional_charges', additional_value,
    'discount_type', discount_type_value, 'discount_input', discount_value, 'discount_amount', discount_amount,
    'grand_total_pre_tax', pretax_total
  ) where id = booking_uuid;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id)
    values (actor, 'booking.draft_saved', 'booking', booking_uuid::text);
  existing_result := pg_catalog.jsonb_build_object('booking_id', booking_uuid, 'booking_code', booking_code_value,
    'revision', booking_revision, 'status', 'draft', 'conflicts', conflict_rows);
  update public.mutation_requests set result = existing_result where actor_id = actor and operation = 'save_booking_draft' and request_key = p_request_key;
  return existing_result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001200') OR to_regprocedure('public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.confirm_booking(
  p_booking_id uuid, p_expected_revision integer, p_advance_amount numeric, p_payment_method text,
  p_account_id uuid, p_payment_date date, p_reference text, p_notes text, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid(); booking_row public.bookings%rowtype; policy_row public.business_policy_versions%rowtype;
  existing_result jsonb; food_total numeric(16,2); eligible_total numeric(16,2); discount_total numeric(16,2);
  grand_total numeric(16,2); payment_amount numeric(16,2) := coalesce(p_advance_amount, 0);
  payment_code text; account_kind text; conflicts integer; policy_data jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not public.claim_mutation_request(p_request_key, 'confirm_booking', p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id = actor and operation = 'confirm_booking' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate confirmation result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  select * into booking_row from public.bookings where id = p_booking_id for update;
  if not found or p_expected_revision is null or booking_row.booking_status <> 'draft' or booking_row.revision <> p_expected_revision then
    raise exception 'booking changed or is no longer a draft' using errcode = '40001';
  end if;
  select * into policy_row from public.business_policy_versions
    where effective_at <= now() order by effective_at desc, version desc limit 1;
  if not found then raise exception 'business policy is not configured' using errcode = '55000'; end if;
  if policy_row.gst_registration_status <> 'unregistered' or policy_row.gst_collection_enabled or policy_row.gst_tax_invoices_enabled then
    raise exception 'GST functionality requires reviewed tax configuration' using errcode = '55000';
  end if;
  if not exists (select 1 from public.customers c where c.id = booking_row.customer_id and c.archived_at is null
      and length(btrim(c.full_name)) > 0 and length(btrim(c.mobile)) > 0)
      or length(btrim(booking_row.default_venue)) = 0 then
    raise exception 'customer name, reachable mobile and venue are required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.booking_sessions where booking_id = p_booking_id) then
    raise exception 'at least one meal session is required' using errcode = '22023';
  end if;
  if exists (select 1 from public.booking_sessions s where s.booking_id = p_booking_id
      and ((s.pricing_mode = 'per_plate' and not policy_row.per_plate_enabled)
        or (s.pricing_mode = 'fixed_fee' and not policy_row.fixed_contract_enabled)
        or (not s.menu_pending and not exists (select 1 from public.booking_menu_items m where m.booking_session_id = s.id)))) then
    raise exception 'meal session pricing or menu is not valid under current policy' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(101020260012::bigint);
  select count(*) into conflicts from public.booking_sessions own
    join public.booking_sessions other on own.id <> other.id and own.starts_at < other.ends_at and own.ends_at > other.starts_at
    join public.bookings other_booking on other_booking.id = other.booking_id and other_booking.id <> p_booking_id
      and other_booking.booking_status in ('confirmed', 'in_progress')
    where own.booking_id = p_booking_id and own.session_status = 'scheduled' and other.session_status = 'scheduled';
  if conflicts > 0 then raise exception 'booking overlaps a confirmed event; resolve the schedule overlap before confirmation' using errcode = '23P01'; end if;
  select coalesce(sum(case when pricing_mode = 'per_plate' then plate_rate * billable_plates else fixed_fee end), 0)::numeric(16,2)
    into food_total from public.booking_sessions where booking_id = p_booking_id;
  eligible_total := food_total + booking_row.vehicle_charge + booking_row.additional_charges;
  if booking_row.discount_type = 'percentage' then
    if not policy_row.percentage_discount_enabled or booking_row.discount < 0 or booking_row.discount > 100 then
      raise exception 'percentage discount is disabled or invalid' using errcode = '22023';
    end if;
    discount_total := round(eligible_total * booking_row.discount / 100, 2);
  else
    if not policy_row.fixed_discount_enabled then raise exception 'fixed discount is disabled' using errcode = '22023'; end if;
    discount_total := booking_row.discount;
  end if;
  if discount_total > eligible_total then raise exception 'discount exceeds the eligible subtotal' using errcode = '22023'; end if;
  grand_total := eligible_total - discount_total;
  if payment_amount < 0 or (policy_row.advance_required and payment_amount <= 0)
      or payment_amount < policy_row.minimum_advance
      or (payment_amount > 0 and payment_amount < policy_row.minimum_advance) then
    raise exception 'advance does not meet current policy' using errcode = '22023';
  end if;
  if payment_amount > 0 then
    if p_payment_method is null or not (p_payment_method = any(policy_row.allowed_payment_methods)) or p_account_id is null or p_payment_date is null then
      raise exception 'payment method, receiving account and payment date are required' using errcode = '22023';
    end if;
    select account_type into account_kind from public.accounts where id = p_account_id and active for share;
    if account_kind is null or (p_payment_method = 'cash' and account_kind <> 'cash')
        or (p_payment_method in ('upi', 'bank_transfer') and account_kind <> 'bank') then
      raise exception 'payment method must use its actual receiving account type' using errcode = '22023';
    end if;
    if payment_amount > grand_total and not policy_row.customer_credit_enabled then
      raise exception 'excess payment is not allowed by current policy' using errcode = '22023';
    end if;
  end if;
  policy_data := pg_catalog.to_jsonb(policy_row);
  update public.bookings set booking_status = 'confirmed', revision = revision + 1, updated_at = now(),
    policy_version = policy_row.version, policy_snapshot = policy_data,
    pricing_snapshot = pg_catalog.jsonb_build_object('status', 'confirmed_pre_tax', 'gst_status', 'unregistered',
      'gst_collection', false, 'policy_version', policy_row.version, 'food_subtotal', food_total,
      'vehicle_charge', booking_row.vehicle_charge, 'additional_charges', booking_row.additional_charges,
      'discount_type', booking_row.discount_type, 'discount_input', booking_row.discount,
      'discount_amount', discount_total, 'grand_total_pre_tax', grand_total)
  where id = p_booking_id;
  insert into public.booking_status_history(booking_id, previous_status, new_status, actor_id)
    values (p_booking_id, 'draft', 'confirmed', actor);
  if payment_amount > 0 then
    insert into public.money_movements(booking_id, account_id, movement_type, amount, payment_method, transaction_date,
      reference_number, notes, idempotency_key, created_by)
    values (p_booking_id, p_account_id, 'customer_advance', payment_amount, p_payment_method, p_payment_date,
      coalesce(p_reference, ''), coalesce(p_notes, ''), p_request_key, actor) returning transaction_code into payment_code;
  end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, 'booking.confirmed', 'booking', p_booking_id::text,
      pg_catalog.jsonb_build_object('policy_version', policy_row.version, 'advance_amount', payment_amount, 'gst_collected', false));
  existing_result := pg_catalog.jsonb_build_object('booking_id', p_booking_id, 'booking_code', booking_row.booking_code,
    'status', 'confirmed', 'policy_version', policy_row.version, 'grand_total', grand_total,
    'advance_amount', payment_amount, 'transaction_code', payment_code,
    'outstanding', greatest(grand_total - payment_amount, 0), 'customer_credit', greatest(payment_amount - grand_total, 0));
  update public.mutation_requests set result = existing_result where actor_id = actor and operation = 'confirm_booking' and request_key = p_request_key;
  return existing_result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;
commit;

-- FUNCTION BLOCK 20261226001200 / 3: missing functions are created; an unmarked migration is refreshed from its checked-in definition.
begin;
DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001200') OR to_regprocedure('public.record_booking_payment(uuid,numeric,text,uuid,date,text,text,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.record_booking_payment(
  p_booking_id uuid, p_amount numeric, p_payment_method text, p_account_id uuid, p_payment_date date,
  p_reference text, p_notes text, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); booking_row public.bookings%rowtype; policy_row public.business_policy_versions%rowtype;
  existing_result jsonb; account_kind text; total numeric(16,2); collected numeric(16,2); posted_code text;
  booking_methods text[]; booking_credit_enabled boolean;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not public.claim_mutation_request(p_request_key, 'record_booking_payment', p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id = actor and operation = 'record_booking_payment' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate payment result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  select * into booking_row from public.bookings where id = p_booking_id for update;
  if not found or booking_row.booking_status not in ('confirmed', 'in_progress', 'completed') then raise exception 'booking is not payable' using errcode = '22023'; end if;
  select * into policy_row from public.business_policy_versions where effective_at <= now() order by effective_at desc, version desc limit 1;
  if not found then raise exception 'business policy is not configured' using errcode = '55000'; end if;
  select coalesce(array_agg(value), array[]::text[]) into booking_methods
    from jsonb_array_elements_text(coalesce(booking_row.policy_snapshot->'allowed_payment_methods', pg_catalog.to_jsonb(policy_row.allowed_payment_methods))) as methods(value);
  booking_credit_enabled := coalesce((booking_row.policy_snapshot->>'customer_credit_enabled')::boolean, policy_row.customer_credit_enabled);
  if p_amount is null or p_amount <= 0 or p_payment_date is null or p_payment_method is null
      or not (p_payment_method = any(booking_methods)) then raise exception 'payment details are invalid' using errcode = '22023'; end if;
  select account_type into account_kind from public.accounts where id = p_account_id and active for share;
  if account_kind is null or (p_payment_method = 'cash' and account_kind <> 'cash')
      or (p_payment_method in ('upi', 'bank_transfer') and account_kind <> 'bank') then
    raise exception 'payment method must use its actual receiving account type' using errcode = '22023';
  end if;
  if not booking_credit_enabled then
    total := coalesce((booking_row.pricing_snapshot->>'grand_total_pre_tax')::numeric, 0);
    collected := private.booking_net_collections(p_booking_id);
    if collected + p_amount > total then raise exception 'payment would create customer credit that is disabled' using errcode = '22023'; end if;
  end if;
  insert into public.money_movements(booking_id, account_id, movement_type, amount, payment_method, transaction_date,
    reference_number, notes, idempotency_key, created_by)
  values (p_booking_id, p_account_id, 'customer_payment', p_amount, p_payment_method, p_payment_date,
    coalesce(p_reference, ''), coalesce(p_notes, ''), p_request_key, actor) returning transaction_code into posted_code;
  collected := private.booking_net_collections(p_booking_id);
  total := coalesce((booking_row.pricing_snapshot->>'grand_total_pre_tax')::numeric, 0);
  existing_result := pg_catalog.jsonb_build_object('booking_id', p_booking_id, 'transaction_code', posted_code,
    'net_collected', collected, 'outstanding', greatest(total - collected, 0), 'customer_credit', greatest(collected - total, 0));
  insert into public.audit_logs(actor_id, action, entity_type, entity_id)
    values (actor, 'booking.payment_recorded', 'booking', p_booking_id::text);
  update public.mutation_requests set result = existing_result where actor_id = actor and operation = 'record_booking_payment' and request_key = p_request_key;
  return existing_result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001200') OR to_regprocedure('public.reverse_booking_movement(uuid,date,text,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.reverse_booking_movement(
  p_movement_id uuid, p_reversal_date date, p_reason text, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); original public.money_movements%rowtype; existing_result jsonb; reversal_code text;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_reason is null or length(btrim(p_reason)) not between 1 and 1000 or p_reversal_date is null then
    raise exception 'reversal date and reason are required' using errcode = '22023';
  end if;
  if not public.claim_mutation_request(p_request_key, 'reverse_booking_movement', p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id = actor and operation = 'reverse_booking_movement' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate reversal result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  select * into original from public.money_movements where id = p_movement_id;
  if not found or original.movement_type = 'reversal' then raise exception 'movement cannot be reversed' using errcode = '22023'; end if;
  perform 1 from public.bookings where id = original.booking_id for update;
  select * into original from public.money_movements where id = p_movement_id for update;
  if not found or original.movement_type = 'reversal' then raise exception 'movement cannot be reversed' using errcode = '22023'; end if;
  if exists (select 1 from public.money_movements where original_transaction_id = p_movement_id and movement_type = 'reversal') then
    raise exception 'movement was already reversed' using errcode = '23505';
  end if;
  insert into public.money_movements(booking_id, account_id, movement_type, amount, payment_method, transaction_date,
    reference_number, notes, original_transaction_id, idempotency_key, created_by)
  values (original.booking_id, original.account_id, 'reversal', original.amount, original.payment_method, p_reversal_date,
    original.reference_number, btrim(p_reason), original.id, p_request_key, actor) returning transaction_code into reversal_code;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, 'booking.movement_reversed', 'money_movement', original.id::text,
      pg_catalog.jsonb_build_object('reversal_transaction_code', reversal_code, 'reason', btrim(p_reason)));
  existing_result := pg_catalog.jsonb_build_object('reversal_transaction_code', reversal_code, 'original_transaction_code', original.transaction_code);
  update public.mutation_requests set result = existing_result where actor_id = actor and operation = 'reverse_booking_movement' and request_key = p_request_key;
  return existing_result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001200') OR to_regprocedure('public.cancel_booking(uuid,integer,numeric,date,text,text,uuid,date,text,text,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.cancel_booking(
  p_booking_id uuid, p_expected_revision integer, p_retained_charge numeric, p_cancellation_date date,
  p_reason text, p_refund_method text, p_refund_account_id uuid, p_refund_date date,
  p_reference text, p_notes text, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); booking_row public.bookings%rowtype; policy_row public.business_policy_versions%rowtype;
  existing_result jsonb; collected numeric(16,2); completed_total numeric(16,2); original_total numeric(16,2); refund_due numeric(16,2);
  account_kind text; refund_code text; cancel_total numeric(16,2) := coalesce(p_retained_charge, 0);
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_retained_charge is null or p_reason is null or length(btrim(p_reason)) not between 1 and 1000 or p_cancellation_date is null or cancel_total < 0 then
    raise exception 'cancellation date, reason and retained charge are required' using errcode = '22023';
  end if;
  if not public.claim_mutation_request(p_request_key, 'cancel_booking', p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id = actor and operation = 'cancel_booking' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate cancellation result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  select * into booking_row from public.bookings where id = p_booking_id for update;
  if not found or p_expected_revision is null or booking_row.revision <> p_expected_revision or booking_row.booking_status not in ('confirmed', 'in_progress') then
    raise exception 'booking changed or cannot be cancelled' using errcode = '40001';
  end if;
  select * into policy_row from public.business_policy_versions where effective_at <= now() order by effective_at desc, version desc limit 1;
  if not found or policy_row.cancellation_policy <> 'case_by_case' then raise exception 'cancellation policy is unavailable' using errcode = '55000'; end if;
  select coalesce(sum(case when pricing_mode = 'per_plate' then plate_rate * billable_plates else fixed_fee end), 0)::numeric(16,2)
    into completed_total from public.booking_sessions where booking_id = p_booking_id and session_status = 'completed';
  original_total := coalesce((booking_row.pricing_snapshot->>'grand_total_pre_tax')::numeric, 0);
  if cancel_total > original_total then raise exception 'retained charge cannot exceed the confirmed booking total' using errcode = '22023'; end if;
  if completed_total > 0 and (booking_row.vehicle_charge > 0 or booking_row.additional_charges > 0 or booking_row.discount > 0) then
    raise exception 'completed session retention needs an approved shared charge and discount allocation' using errcode = '55000';
  end if;
  if cancel_total < completed_total then raise exception 'retained charge must preserve completed meal session charges' using errcode = '22023'; end if;
  collected := private.booking_net_collections(p_booking_id);
  refund_due := greatest(collected - cancel_total, 0);
  if refund_due > 0 then
    if p_refund_method is null or not (p_refund_method = any(policy_row.allowed_payment_methods)) or p_refund_account_id is null or p_refund_date is null then
      raise exception 'refund method, paying account and date are required' using errcode = '22023';
    end if;
    select account_type into account_kind from public.accounts where id = p_refund_account_id and active for share;
    if account_kind is null or (p_refund_method = 'cash' and account_kind <> 'cash')
        or (p_refund_method in ('upi', 'bank_transfer') and account_kind <> 'bank') then
      raise exception 'refund method must use its actual paying account type' using errcode = '22023';
    end if;
  end if;
  update public.bookings set booking_status = 'cancelled', revision = revision + 1, updated_at = now()
    where id = p_booking_id;
  update public.booking_sessions set session_status = 'cancelled', revision = revision + 1, updated_at = now()
    where booking_id = p_booking_id and session_status = 'scheduled';
  insert into public.booking_status_history(booking_id, previous_status, new_status, actor_id, reason)
    values (p_booking_id, booking_row.booking_status, 'cancelled', actor, btrim(p_reason));
  insert into public.booking_adjustments(booking_id, adjustment_type, amount, reason, calculation_snapshot, created_by)
    values (p_booking_id, 'cancellation', cancel_total, btrim(p_reason),
      pg_catalog.jsonb_build_object('completed_session_charges', completed_total, 'net_collected', collected,
        'refund_due', refund_due, 'policy_version', policy_row.version), actor);
  if refund_due > 0 then
    insert into public.money_movements(booking_id, account_id, movement_type, amount, payment_method, transaction_date,
      reference_number, notes, idempotency_key, created_by)
    values (p_booking_id, p_refund_account_id, 'refund', refund_due, p_refund_method, p_refund_date,
      coalesce(p_reference, ''), coalesce(p_notes, ''), p_request_key, actor) returning transaction_code into refund_code;
  end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, 'booking.cancelled', 'booking', p_booking_id::text,
      pg_catalog.jsonb_build_object('retained_charge', cancel_total, 'completed_session_charges', completed_total,
        'refund_due', refund_due, 'refund_transaction_code', refund_code, 'policy_version', policy_row.version));
  existing_result := pg_catalog.jsonb_build_object('booking_id', p_booking_id, 'status', 'cancelled',
    'net_collected_before_refund', collected, 'retained_charge', cancel_total, 'refund_due', refund_due,
    'refund_transaction_code', refund_code, 'outstanding', greatest(cancel_total - collected, 0));
  update public.mutation_requests set result = existing_result where actor_id = actor and operation = 'cancel_booking' and request_key = p_request_key;
  return existing_result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001200') OR to_regprocedure('public.complete_booking_session(uuid,uuid,integer,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.complete_booking_session(
  p_booking_id uuid, p_session_id uuid, p_expected_revision integer, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); booking_row public.bookings%rowtype; session_row public.booking_sessions%rowtype;
  existing_result jsonb; next_status text;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not public.claim_mutation_request(p_request_key, 'complete_booking_session', p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id = actor and operation = 'complete_booking_session' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate completion result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  select * into booking_row from public.bookings where id = p_booking_id for update;
  if not found or booking_row.booking_status not in ('confirmed', 'in_progress') then raise exception 'booking cannot be completed' using errcode = '22023'; end if;
  select * into session_row from public.booking_sessions where id = p_session_id and booking_id = p_booking_id for update;
  if not found or p_expected_revision is null or session_row.revision <> p_expected_revision or session_row.session_status <> 'scheduled' then
    raise exception 'session changed or is not scheduled' using errcode = '40001';
  end if;
  update public.booking_sessions set session_status = 'completed', completed_at = now(), revision = revision + 1, updated_at = now()
    where id = p_session_id;
  if not exists (select 1 from public.booking_sessions where booking_id = p_booking_id and session_status = 'scheduled') then
    next_status := 'completed';
  else
    next_status := 'in_progress';
  end if;
  if next_status <> booking_row.booking_status then
    update public.bookings set booking_status = next_status, revision = revision + 1, updated_at = now() where id = p_booking_id;
    insert into public.booking_status_history(booking_id, previous_status, new_status, actor_id)
      values (p_booking_id, booking_row.booking_status, next_status, actor);
  end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, 'booking.session_completed', 'booking_session', p_session_id::text,
      pg_catalog.jsonb_build_object('booking_id', p_booking_id, 'completed_at', now()));
  existing_result := pg_catalog.jsonb_build_object('booking_id', p_booking_id, 'session_id', p_session_id, 'booking_status', next_status);
  update public.mutation_requests set result = existing_result where actor_id = actor and operation = 'complete_booking_session' and request_key = p_request_key;
  return existing_result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;
commit;

-- PERMISSIONS 20261226001200: repository grants/revokes are idempotently re-applied.
begin;
revoke all on function public.save_incomplete_booking_draft(jsonb, uuid, integer, uuid, text) from public, anon;
grant execute on function public.save_incomplete_booking_draft(jsonb, uuid, integer, uuid, text) to authenticated;
revoke all on public.business_policy_versions from public, anon, authenticated;
grant select on public.business_policy_versions to authenticated;
revoke all on function private.reject_immutable_policy_change() from public, anon, authenticated;
revoke all on function public.get_business_policy() from public, anon;
grant execute on function public.get_business_policy() to authenticated;
revoke all on function public.get_business_policy_history(integer) from public, anon;
grant execute on function public.get_business_policy_history(integer) to authenticated;
revoke all on function public.set_business_policy(jsonb, uuid, text) from public, anon;
grant execute on function public.set_business_policy(jsonb, uuid, text) to authenticated;
revoke all on function public.create_receiving_account(text, text) from public, anon;
grant execute on function public.create_receiving_account(text, text) to authenticated;
revoke all on function private.booking_net_collections(uuid) from public, anon, authenticated;
revoke all on function public.save_booking_draft(jsonb, uuid, text) from public, anon;
grant execute on function public.save_booking_draft(jsonb, uuid, text) to authenticated;
revoke all on function public.confirm_booking(uuid, integer, numeric, text, uuid, date, text, text, uuid, text) from public, anon;
grant execute on function public.confirm_booking(uuid, integer, numeric, text, uuid, date, text, text, uuid, text) to authenticated;
revoke all on function public.record_booking_payment(uuid, numeric, text, uuid, date, text, text, uuid, text) from public, anon;
grant execute on function public.record_booking_payment(uuid, numeric, text, uuid, date, text, text, uuid, text) to authenticated;
revoke all on function public.reverse_booking_movement(uuid, date, text, uuid, text) from public, anon;
grant execute on function public.reverse_booking_movement(uuid, date, text, uuid, text) to authenticated;
revoke all on function public.cancel_booking(uuid, integer, numeric, date, text, text, uuid, date, text, text, uuid, text) from public, anon;
grant execute on function public.cancel_booking(uuid, integer, numeric, date, text, text, uuid, date, text, text, uuid, text) to authenticated;
revoke all on function public.complete_booking_session(uuid, uuid, integer, uuid, text) from public, anon;
grant execute on function public.complete_booking_session(uuid, uuid, integer, uuid, text) to authenticated;
commit;

-- FUNCTION BLOCK 20261226001300 / 1: missing functions are created; an unmarked migration is refreshed from its checked-in definition.
begin;
DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('public.get_business_policy_status()') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.get_business_policy_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare policy_row public.business_policy_versions%rowtype; missing text[] := array[]::text[]; installed boolean; modifier_name text;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  installed := to_regclass('public.business_policy_versions') is not null;
  if not installed then
    return pg_catalog.jsonb_build_object('installation_status', 'missing', 'verification_status', 'migration_missing',
      'active_version', null, 'effective_at', null, 'updated_at', null, 'updated_by', null, 'updated_by_name', null,
      'missing_configuration', array['Phase 3.12 business policy migration'], 'allowed_payment_methods', '[]'::jsonb, 'policy', null);
  end if;
  select * into policy_row from public.business_policy_versions
    where effective_at <= now() order by effective_at desc, version desc limit 1;
  if not found then
    return pg_catalog.jsonb_build_object('installation_status', 'installed', 'verification_status', 'no_effective_policy',
      'active_version', null, 'effective_at', null, 'updated_at', null, 'updated_by', null, 'updated_by_name', null,
      'missing_configuration', array['An effective business policy version'], 'allowed_payment_methods', '[]'::jsonb, 'policy', null);
  end if;
  select profile.display_name into modifier_name from public.profiles profile where profile.id = policy_row.updated_by;
  if policy_row.gst_registration_status <> 'unregistered' or policy_row.gst_collection_enabled or policy_row.gst_tax_invoices_enabled then
    missing := pg_catalog.array_append(missing, 'GST policy must remain unregistered with collection and invoices off');
  end if;
  if not policy_row.per_plate_enabled and not policy_row.fixed_contract_enabled then
    missing := pg_catalog.array_append(missing, 'At least one supported pricing mode');
  end if;
  if policy_row.advance_required and policy_row.minimum_advance <= 0 then
    missing := pg_catalog.array_append(missing, 'A positive minimum advance when advances are required');
  end if;
  if cardinality(policy_row.allowed_payment_methods) = 0 then
    missing := pg_catalog.array_append(missing, 'At least one payment method');
  end if;
  if not policy_row.fixed_discount_enabled and not policy_row.percentage_discount_enabled then
    missing := pg_catalog.array_append(missing, 'At least one supported discount mode');
  end if;
  if policy_row.currency <> 'INR' or policy_row.currency_precision <> 2 or policy_row.timezone <> 'Asia/Kolkata' then
    missing := pg_catalog.array_append(missing, 'INR, two decimals and Asia/Kolkata');
  end if;
  return pg_catalog.jsonb_build_object(
    'installation_status', 'installed',
    'verification_status', case when cardinality(missing) = 0 then 'verified' else 'invalid_configuration' end,
    'active_version', policy_row.version, 'effective_at', policy_row.effective_at,
    'updated_at', policy_row.updated_at, 'updated_by', policy_row.updated_by, 'updated_by_name', modifier_name,
    'missing_configuration', pg_catalog.to_jsonb(missing),
    'allowed_payment_methods', pg_catalog.to_jsonb(policy_row.allowed_payment_methods),
    'policy', pg_catalog.to_jsonb(policy_row));
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('public.ensure_initial_business_policy()') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.ensure_initial_business_policy()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(101020260013::bigint);
  if not exists (select 1 from public.business_policy_versions) then
    insert into public.business_policy_versions (
      gst_registration_status, gst_collection_enabled, gst_tax_invoices_enabled,
      per_plate_enabled, fixed_contract_enabled, advance_required, minimum_advance,
      allowed_payment_methods, fixed_discount_enabled, percentage_discount_enabled,
      percentage_discount_basis, cancellation_policy, customer_credit_enabled,
      vehicle_charge_mode, currency, currency_precision, timezone, time_format, updated_by)
    values ('unregistered', false, false, true, true, false, 0,
      array['cash', 'upi', 'bank_transfer']::text[], true, true, 'full_subtotal',
      'case_by_case', true, 'separate', 'INR', 2, 'Asia/Kolkata', '12_hour', auth.uid());
    insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (auth.uid(), 'business_policy.initialized', 'business_policy', '1',
      pg_catalog.jsonb_build_object('source', 'owner-confirmed Phase 3.12 defaults'));
  end if;
  return public.get_business_policy_status();
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('private.payment_account_balance(uuid)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION private.payment_account_balance(p_account_id uuid)
returns numeric(16,2) language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case
    when movement.movement_type in ('opening_balance', 'customer_advance', 'customer_payment') then movement.amount
    when movement.movement_type = 'refund' then -movement.amount
    when movement.movement_type = 'reversal' and original.movement_type in ('opening_balance', 'customer_advance', 'customer_payment') then -movement.amount
    when movement.movement_type = 'reversal' and original.movement_type = 'refund' then movement.amount
    else 0 end), 0)::numeric(16,2)
  from public.money_movements movement
  left join public.money_movements original on original.id = movement.original_transaction_id
  where movement.account_id = p_account_id
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('public.get_payment_accounts()') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.get_payment_accounts()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  select pg_catalog.jsonb_build_object(
    'accounts', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', account.id, 'account_name', account.account_name, 'account_type', account.account_type,
      'account_nickname', account.account_nickname, 'notes', account.notes, 'active', account.active,
      'is_default', account.is_default, 'created_at', account.created_at, 'updated_at', account.updated_at,
      'account_holder_name', details.account_holder_name, 'bank_name', details.bank_name,
      'masked_account_number', case when details.account_number is null then '' else '****' || right(details.account_number, 4) end,
      'ifsc_code', details.ifsc_code, 'branch_name', details.branch_name, 'account_kind', details.account_kind,
      'opening_balance_recorded', exists(select 1 from public.money_movements opening where opening.account_id = account.id and opening.movement_type = 'opening_balance'),
      'opening_balance', (select opening.amount::text from public.money_movements opening where opening.account_id = account.id and opening.movement_type = 'opening_balance' limit 1),
      'current_balance', private.payment_account_balance(account.id)::text
    ) order by account.account_type, account.account_name) from public.accounts account
      left join public.bank_account_details details on details.account_id = account.id), '[]'::jsonb),
    'upi_accounts', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', upi.id, 'upi_id', upi.upi_id, 'display_name', upi.display_name, 'account_holder_name', upi.account_holder_name,
      'application', upi.application, 'registered_mobile', upi.registered_mobile, 'bank_account_id', upi.bank_account_id,
      'bank_account_name', bank.account_name, 'masked_bank_account_number', '****' || right(details.account_number, 4),
      'qr_image_path', upi.qr_image_path, 'is_default', upi.is_default, 'active', upi.active,
      'created_at', upi.created_at, 'updated_at', upi.updated_at
    ) order by upi.display_name) from public.upi_payment_accounts upi
      join public.accounts bank on bank.id = upi.bank_account_id
      left join public.bank_account_details details on details.account_id = bank.id), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('public.get_payment_account_for_edit(uuid)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.get_payment_account_for_edit(p_account_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  select pg_catalog.jsonb_build_object(
    'id', account.id, 'account_name', account.account_name, 'account_type', account.account_type,
    'account_nickname', account.account_nickname, 'notes', account.notes, 'active', account.active, 'is_default', account.is_default,
    'account_holder_name', details.account_holder_name, 'bank_name', details.bank_name,
    'account_number', details.account_number, 'ifsc_code', details.ifsc_code, 'branch_name', details.branch_name,
    'account_kind', details.account_kind,
    'opening_balance_recorded', exists(select 1 from public.money_movements opening where opening.account_id = account.id and opening.movement_type = 'opening_balance')
  ) into result
  from public.accounts account left join public.bank_account_details details on details.account_id = account.id
  where account.id = p_account_id;
  return result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('public.save_payment_account(uuid,text,text,text,text,text,text,text,text,text,text,text,numeric,date,boolean,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.save_payment_account(
  p_account_id uuid, p_account_type text, p_account_name text, p_account_nickname text, p_notes text,
  p_account_holder_name text, p_bank_name text, p_account_number text, p_confirm_account_number text,
  p_ifsc_code text, p_branch_name text, p_account_kind text, p_opening_balance numeric,
  p_opening_date date, p_is_default boolean, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); account_uuid uuid; opening_movement_id uuid; existing_result jsonb; creating boolean := p_account_id is null;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_account_type is null or p_account_type not in ('cash', 'bank') or p_account_name is null or length(btrim(p_account_name)) not between 1 and 100
      or length(coalesce(p_account_nickname, '')) > 100 or length(coalesce(p_notes, '')) > 1000 then
    raise exception 'account name, type or notes are invalid' using errcode = '22023';
  end if;
  if p_opening_balance is not null and (p_opening_balance < 0 or p_opening_balance > 99999999999999.99 or p_opening_date is null) then
    raise exception 'opening balance must be non-negative and include its actual date' using errcode = '22023';
  end if;
  if p_account_type = 'bank' and (p_account_holder_name is null or length(btrim(p_account_holder_name)) not between 1 and 120
      or p_bank_name is null or length(btrim(p_bank_name)) not between 1 and 120
      or p_account_number is null or p_account_number !~ '^[0-9]{1,24}$'
      or p_confirm_account_number is distinct from p_account_number
      or p_ifsc_code is null or upper(btrim(p_ifsc_code)) !~ '^[A-Z]{4}0[A-Z0-9]{6}$'
      or p_account_kind is null or p_account_kind not in ('savings', 'current') or length(coalesce(p_branch_name, '')) > 120) then
    raise exception 'bank account details are invalid or the account numbers do not match' using errcode = '22023';
  end if;
  if not public.claim_mutation_request(p_request_key, 'save_payment_account', p_request_hash) then
    select result into existing_result from public.mutation_requests
      where actor_id = actor and operation = 'save_payment_account' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate account result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  if creating then
    insert into public.accounts(account_name, account_type, active, created_by, account_nickname, notes)
      values (btrim(p_account_name), p_account_type, true, actor, btrim(coalesce(p_account_nickname, '')), btrim(coalesce(p_notes, '')))
      returning id into account_uuid;
  else
    select id into account_uuid from public.accounts where id = p_account_id and account_type = p_account_type for update;
    if account_uuid is null then raise exception 'payment account was not found or its type cannot be changed' using errcode = '22023'; end if;
    if p_opening_balance is not null and exists(select 1 from public.money_movements where account_id = account_uuid and movement_type = 'opening_balance') then
      raise exception 'opening balance is already recorded; use a linked correction' using errcode = '23505';
    end if;
    update public.accounts set account_name = btrim(p_account_name), account_nickname = btrim(coalesce(p_account_nickname, '')),
      notes = btrim(coalesce(p_notes, '')), updated_at = now() where id = account_uuid;
  end if;
  if p_account_type = 'bank' then
    if exists(select 1 from public.bank_account_details other where other.account_id <> account_uuid
        and lower(other.bank_name) = lower(btrim(p_bank_name)) and other.account_number = p_account_number) then
      raise exception 'bank account already exists' using errcode = '23505';
    end if;
    insert into public.bank_account_details(account_id, account_holder_name, bank_name, account_number, ifsc_code, branch_name, account_kind)
      values (account_uuid, btrim(p_account_holder_name), btrim(p_bank_name), p_account_number,
        upper(btrim(p_ifsc_code)), btrim(coalesce(p_branch_name, '')), p_account_kind)
    on conflict (account_id) do update set account_holder_name = excluded.account_holder_name, bank_name = excluded.bank_name,
      account_number = excluded.account_number, ifsc_code = excluded.ifsc_code, branch_name = excluded.branch_name,
      account_kind = excluded.account_kind, updated_at = now();
  end if;
  if coalesce(p_is_default, false) and not exists(select 1 from public.accounts where id = account_uuid and active) then
    raise exception 'default account must be active' using errcode = '22023';
  end if;
  if coalesce(p_is_default, false) then
    update public.accounts set is_default = false where account_type = p_account_type and id <> account_uuid and is_default;
    update public.accounts set is_default = true where id = account_uuid;
  elsif not creating then
    update public.accounts set is_default = false where id = account_uuid;
  end if;
  if p_opening_balance is not null then
    insert into public.money_movements(booking_id, account_id, movement_type, amount, payment_method, transaction_date,
      reference_number, notes, idempotency_key, created_by)
    values (null, account_uuid, 'opening_balance', p_opening_balance, 'other', p_opening_date,
      '', 'Opening balance', p_request_key, actor) returning id into opening_movement_id;
    insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
      values (actor, 'account.opening_balance_recorded', 'money_movement', opening_movement_id::text,
        pg_catalog.jsonb_build_object('account_id', account_uuid, 'amount', p_opening_balance, 'transaction_date', p_opening_date));
  end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, case when creating then 'payment_account.created' else 'payment_account.updated' end,
      'account', account_uuid::text, pg_catalog.jsonb_build_object('account_type', p_account_type, 'is_default', coalesce(p_is_default, false)));
  existing_result := pg_catalog.jsonb_build_object('account_id', account_uuid, 'account_type', p_account_type);
  update public.mutation_requests set result = existing_result where actor_id = actor and operation = 'save_payment_account' and request_key = p_request_key;
  return existing_result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('public.set_payment_account_active(uuid,boolean)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.set_payment_account_active(p_account_id uuid, p_active boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); account_row public.accounts%rowtype;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  select * into account_row from public.accounts where id = p_account_id for update;
  if not found then raise exception 'payment account was not found' using errcode = 'P0002'; end if;
  if not p_active and exists(select 1 from public.upi_payment_accounts where bank_account_id = p_account_id and active) then
    raise exception 'deactivate linked UPI accounts before deactivating this bank account' using errcode = '23514';
  end if;
  update public.accounts set active = p_active, is_default = case when p_active then is_default else false end, updated_at = now()
    where id = p_account_id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, case when p_active then 'payment_account.activated' else 'payment_account.deactivated' end,
      'account', p_account_id::text, pg_catalog.jsonb_build_object('account_type', account_row.account_type));
  return pg_catalog.jsonb_build_object('account_id', p_account_id, 'active', p_active);
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('public.set_default_payment_account(uuid,boolean)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.set_default_payment_account(p_account_id uuid, p_is_default boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare account_row public.accounts%rowtype; actor uuid := auth.uid();
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  select * into account_row from public.accounts where id = p_account_id for update;
  if not found or (p_is_default and not account_row.active) then raise exception 'default account must be active' using errcode = '22023'; end if;
  if p_is_default then update public.accounts set is_default = false where account_type = account_row.account_type and id <> p_account_id; end if;
  update public.accounts set is_default = p_is_default, updated_at = now() where id = p_account_id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, 'payment_account.default_changed', 'account', p_account_id::text,
      pg_catalog.jsonb_build_object('account_type', account_row.account_type, 'is_default', p_is_default));
  return pg_catalog.jsonb_build_object('account_id', p_account_id, 'is_default', p_is_default);
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;
commit;

-- FUNCTION BLOCK 20261226001300 / 2: missing functions are created; an unmarked migration is refreshed from its checked-in definition.
begin;
DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('public.record_account_opening_balance(uuid,numeric,date,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.record_account_opening_balance(
  p_account_id uuid, p_amount numeric, p_opening_date date, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); existing_result jsonb; transaction_uuid uuid;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_amount is null or p_amount < 0 or p_opening_date is null then raise exception 'opening balance amount and actual date are required' using errcode = '22023'; end if;
  if not public.claim_mutation_request(p_request_key, 'record_account_opening_balance', p_request_hash) then
    select result into existing_result from public.mutation_requests
      where actor_id = actor and operation = 'record_account_opening_balance' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate opening balance result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  perform 1 from public.accounts where id = p_account_id for update;
  if not found then raise exception 'payment account was not found' using errcode = 'P0002'; end if;
  if exists(select 1 from public.money_movements where account_id = p_account_id and movement_type = 'opening_balance') then
    raise exception 'opening balance is already recorded; use a linked correction' using errcode = '23505';
  end if;
  insert into public.money_movements(booking_id, account_id, movement_type, amount, payment_method, transaction_date,
    reference_number, notes, idempotency_key, created_by)
  values (null, p_account_id, 'opening_balance', p_amount, 'other', p_opening_date,
    '', 'Opening balance', p_request_key, actor) returning id into transaction_uuid;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, 'account.opening_balance_recorded', 'money_movement', transaction_uuid::text,
      pg_catalog.jsonb_build_object('account_id', p_account_id, 'amount', p_amount, 'transaction_date', p_opening_date));
  existing_result := pg_catalog.jsonb_build_object('transaction_id', transaction_uuid, 'account_id', p_account_id);
  update public.mutation_requests set result = existing_result where actor_id = actor
    and operation = 'record_account_opening_balance' and request_key = p_request_key;
  return existing_result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('public.reverse_account_opening_balance(uuid,date,text,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.reverse_account_opening_balance(
  p_movement_id uuid, p_reversal_date date, p_reason text, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); original public.money_movements%rowtype; existing_result jsonb; reversal_id uuid;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_reversal_date is null or length(btrim(coalesce(p_reason, ''))) not between 1 and 1000 then raise exception 'reversal date and reason are required' using errcode = '22023'; end if;
  if not public.claim_mutation_request(p_request_key, 'reverse_account_opening_balance', p_request_hash) then
    select result into existing_result from public.mutation_requests
      where actor_id = actor and operation = 'reverse_account_opening_balance' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate account reversal result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  select * into original from public.money_movements where id = p_movement_id and movement_type = 'opening_balance' and booking_id is null for update;
  if not found then raise exception 'opening balance movement was not found' using errcode = '22023'; end if;
  if exists(select 1 from public.money_movements where original_transaction_id = p_movement_id and movement_type = 'reversal') then
    raise exception 'opening balance was already reversed' using errcode = '23505';
  end if;
  insert into public.money_movements(booking_id, account_id, movement_type, amount, payment_method, transaction_date,
    reference_number, notes, original_transaction_id, idempotency_key, created_by)
  values (null, original.account_id, 'reversal', original.amount, 'other', p_reversal_date,
    '', btrim(p_reason), original.id, p_request_key, actor) returning id into reversal_id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, 'account.opening_balance_reversed', 'money_movement', original.id::text,
      pg_catalog.jsonb_build_object('reversal_id', reversal_id, 'reason', btrim(p_reason)));
  existing_result := pg_catalog.jsonb_build_object('reversal_id', reversal_id, 'account_id', original.account_id);
  update public.mutation_requests set result = existing_result where actor_id = actor
    and operation = 'reverse_account_opening_balance' and request_key = p_request_key;
  return existing_result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('public.save_upi_payment_account(uuid,text,text,text,text,uuid,text,text,boolean,boolean,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.save_upi_payment_account(
  p_id uuid, p_upi_id text, p_account_holder_name text, p_application text, p_registered_mobile text,
  p_bank_account_id uuid, p_qr_image_path text, p_display_name text, p_is_default boolean,
  p_active boolean, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); upi_uuid uuid; normalized_vpa text := lower(btrim(coalesce(p_upi_id, ''))); existing_result jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if normalized_vpa !~ '^[a-z0-9._-]+@[a-z0-9][a-z0-9.-]+$' or length(normalized_vpa) > 255
      or p_account_holder_name is null or length(btrim(p_account_holder_name)) not between 1 and 120
      or p_application is null or p_application not in ('phonepe', 'google_pay', 'paytm', 'bhim', 'other')
      or length(coalesce(p_registered_mobile, '')) > 20 or p_display_name is null or length(btrim(p_display_name)) not between 1 and 100 then
    raise exception 'UPI account details are invalid' using errcode = '22023';
  end if;
  if p_qr_image_path is not null and p_qr_image_path <> '' then
    if p_qr_image_path not like auth.uid()::text || '/upi/%' or not exists(
      select 1 from storage.objects object where object.bucket_id = 'payment-artifacts' and object.name = p_qr_image_path
    ) then
      raise exception 'UPI QR image path is invalid or missing' using errcode = '22023';
    end if;
  end if;
  if not exists(select 1 from public.accounts where id = p_bank_account_id and account_type = 'bank' and active) then
    raise exception 'linked bank account must be active' using errcode = '22023';
  end if;
  if p_active and exists(select 1 from public.upi_payment_accounts other where other.normalized_upi_id = normalized_vpa and other.active and other.id is distinct from p_id) then
    raise exception 'UPI ID already exists' using errcode = '23505';
  end if;
  if not public.claim_mutation_request(p_request_key, 'save_upi_payment_account', p_request_hash) then
    select result into existing_result from public.mutation_requests
      where actor_id = actor and operation = 'save_upi_payment_account' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate UPI account result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  if p_id is null then
    insert into public.upi_payment_accounts(upi_id, normalized_upi_id, account_holder_name, application, registered_mobile,
      bank_account_id, qr_image_path, display_name, is_default, active, created_by, updated_by)
    values (normalized_vpa, normalized_vpa, btrim(p_account_holder_name), p_application, btrim(coalesce(p_registered_mobile, '')),
      p_bank_account_id, coalesce(p_qr_image_path, ''), btrim(p_display_name), false, p_active, actor, actor)
    returning id into upi_uuid;
  else
    select id into upi_uuid from public.upi_payment_accounts where id = p_id for update;
    if upi_uuid is null then raise exception 'UPI account was not found' using errcode = 'P0002'; end if;
    update public.upi_payment_accounts set upi_id = normalized_vpa, normalized_upi_id = normalized_vpa,
      account_holder_name = btrim(p_account_holder_name), application = p_application,
      registered_mobile = btrim(coalesce(p_registered_mobile, '')), bank_account_id = p_bank_account_id,
      qr_image_path = coalesce(p_qr_image_path, ''), display_name = btrim(p_display_name), active = p_active,
      updated_by = actor, updated_at = now() where id = upi_uuid;
  end if;
  if coalesce(p_is_default, false) and p_active then
    update public.upi_payment_accounts set is_default = false where id <> upi_uuid and is_default;
    update public.upi_payment_accounts set is_default = true where id = upi_uuid;
  elsif not p_active or not coalesce(p_is_default, false) then
    update public.upi_payment_accounts set is_default = false where id = upi_uuid;
  end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, case when p_id is null then 'upi_account.created' else 'upi_account.updated' end,
      'upi_payment_account', upi_uuid::text, pg_catalog.jsonb_build_object('application', p_application, 'bank_account_id', p_bank_account_id));
  existing_result := pg_catalog.jsonb_build_object('upi_account_id', upi_uuid);
  update public.mutation_requests set result = existing_result where actor_id = actor
    and operation = 'save_upi_payment_account' and request_key = p_request_key;
  return existing_result;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('public.set_upi_payment_account_state(uuid,boolean,boolean)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.set_upi_payment_account_state(p_id uuid, p_active boolean, p_is_default boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); account_row public.upi_payment_accounts%rowtype;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  select * into account_row from public.upi_payment_accounts where id = p_id for update;
  if not found then raise exception 'UPI account was not found' using errcode = 'P0002'; end if;
  if p_active and not exists(select 1 from public.accounts where id = account_row.bank_account_id and account_type = 'bank' and active) then
    raise exception 'linked bank account must be active' using errcode = '22023';
  end if;
  if p_active and p_is_default then update public.upi_payment_accounts set is_default = false where id <> p_id and is_default; end if;
  update public.upi_payment_accounts set active = p_active, is_default = p_active and p_is_default, updated_by = actor, updated_at = now() where id = p_id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, 'upi_account.state_changed', 'upi_payment_account', p_id::text,
      pg_catalog.jsonb_build_object('active', p_active, 'is_default', p_active and p_is_default));
  return pg_catalog.jsonb_build_object('upi_account_id', p_id, 'active', p_active, 'is_default', p_active and p_is_default);
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('private.validate_payment_submission(text,uuid,text,time,text,text,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION private.validate_payment_submission(
  p_payment_method text, p_account_id uuid, p_reference text, p_transaction_time time,
  p_sender_name text, p_transfer_method text, p_upi_account_id uuid, p_proof_path text
) returns void language plpgsql security definer set search_path = '' as $$
declare account_kind text; normalized_reference text := lower(btrim(coalesce(p_reference, '')));
begin
  if p_payment_method is null or p_payment_method not in ('cash', 'upi', 'bank_transfer')
      or p_account_id is null or p_transaction_time is null
      or length(coalesce(p_sender_name, '')) > 120 then
    raise exception 'payment method, receiving account, date and time are required' using errcode = '22023';
  end if;
  select account_type into account_kind from public.accounts where id = p_account_id and active for share;
  if account_kind is null or (p_payment_method = 'cash' and account_kind <> 'cash')
      or (p_payment_method in ('upi', 'bank_transfer') and account_kind <> 'bank') then
    raise exception 'payment method must use its actual active receiving account' using errcode = '22023';
  end if;
  if p_payment_method = 'upi' then
    if p_upi_account_id is null or not exists(select 1 from public.upi_payment_accounts upi
        where upi.id = p_upi_account_id and upi.bank_account_id = p_account_id and upi.active) then
      raise exception 'choose an active UPI ID linked to the selected receiving bank account' using errcode = '22023';
    end if;
    if normalized_reference = '' then raise exception 'enter the UPI transaction ID or UTR' using errcode = '22023'; end if;
  elsif p_payment_method = 'bank_transfer' then
    if p_upi_account_id is not null or p_transfer_method is null
        or p_transfer_method not in ('neft', 'rtgs', 'imps', 'internal_bank_transfer', 'other') then
      raise exception 'choose a bank transfer method' using errcode = '22023';
    end if;
    if normalized_reference = '' then raise exception 'enter the bank transfer reference or UTR' using errcode = '22023'; end if;
  elsif p_upi_account_id is not null or p_transfer_method is not null then
    raise exception 'cash payments cannot include UPI or transfer configuration' using errcode = '22023';
  end if;
  if normalized_reference <> '' and p_payment_method in ('upi', 'bank_transfer') then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('payment-reference:' || normalized_reference, 0));
    if exists(select 1 from public.money_movements movement
        where movement.movement_type in ('customer_advance', 'customer_payment')
          and lower(btrim(movement.reference_number)) = normalized_reference) then
      raise exception 'duplicate transaction reference; check existing payments before confirming' using errcode = '23505';
    end if;
  end if;
  if coalesce(p_proof_path, '') <> '' then
    if p_proof_path not like auth.uid()::text || '/proofs/%' or not exists(
      select 1 from storage.objects object where object.bucket_id = 'payment-artifacts' and object.name = p_proof_path
    ) then
      raise exception 'payment proof upload is unavailable or belongs to a different account' using errcode = '22023';
    end if;
  end if;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('private.attach_payment_details(uuid,text,time,text,text,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION private.attach_payment_details(
  p_movement_id uuid, p_payment_method text, p_transaction_time time, p_sender_name text,
  p_transfer_method text, p_upi_account_id uuid, p_proof_path text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.money_movement_payment_details(
    money_movement_id, payment_method, upi_account_id, transaction_time, sender_name,
    transfer_method, proof_path, payment_metadata, created_by
  ) values (
    p_movement_id, p_payment_method, p_upi_account_id, p_transaction_time, btrim(coalesce(p_sender_name, '')),
    p_transfer_method, coalesce(p_proof_path, ''),
    case when p_upi_account_id is null then '{}'::jsonb else pg_catalog.jsonb_build_object('upi_account_id', p_upi_account_id) end,
    auth.uid()
  );
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;

DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.confirm_booking_with_payment_details(
  p_payload jsonb, p_advance_amount numeric, p_payment_method text,
  p_account_id uuid, p_payment_date date, p_transaction_time time, p_reference text, p_notes text,
  p_sender_name text, p_transfer_method text, p_upi_account_id uuid, p_proof_path text,
  p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); existing_result jsonb; result_value jsonb; draft_result jsonb; movement_id uuid; policy_status jsonb; customer_uuid uuid;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not public.claim_mutation_request(p_request_key, 'confirm_booking_with_payment_details', p_request_hash) then
    select result into existing_result from public.mutation_requests
      where actor_id = actor and operation = 'confirm_booking_with_payment_details' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate confirmation result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  policy_status := public.get_business_policy_status();
  if coalesce(policy_status->>'verification_status', '') <> 'verified' then
    raise exception 'business policy must be installed and verified before confirmation' using errcode = '55000';
  end if;
  if coalesce(p_advance_amount, 0) > 0 then
    if p_payment_date is null then raise exception 'choose the actual payment date' using errcode = '22023'; end if;
    perform private.validate_payment_submission(p_payment_method, p_account_id, p_reference, p_transaction_time,
      p_sender_name, p_transfer_method, p_upi_account_id, p_proof_path);
  elsif p_advance_amount is null or p_advance_amount < 0 then
    raise exception 'advance amount is invalid' using errcode = '22023';
  end if;
  draft_result := public.save_booking_draft(p_payload, p_request_key, p_request_hash);
  if draft_result->>'booking_id' is null or draft_result->>'revision' is null then
    raise exception 'booking draft could not be prepared for confirmation' using errcode = '55000';
  end if;
  result_value := public.confirm_booking((draft_result->>'booking_id')::uuid, (draft_result->>'revision')::integer, p_advance_amount, p_payment_method,
    p_account_id, p_payment_date, p_reference, p_notes, p_request_key, p_request_hash);
  result_value := result_value || pg_catalog.jsonb_build_object(
    'grand_total', (result_value->>'grand_total')::numeric::text,
    'advance_amount', (result_value->>'advance_amount')::numeric::text,
    'outstanding', (result_value->>'outstanding')::numeric::text,
    'customer_credit', (result_value->>'customer_credit')::numeric::text);
  select customer_id into customer_uuid from public.bookings where id = (draft_result->>'booking_id')::uuid;
  result_value := result_value || pg_catalog.jsonb_build_object('customer_id', customer_uuid);
  if coalesce(p_advance_amount, 0) > 0 then
    select id into movement_id from public.money_movements
      where booking_id = (draft_result->>'booking_id')::uuid and idempotency_key = p_request_key and movement_type = 'customer_advance';
    if movement_id is null then raise exception 'initial payment was not created' using errcode = '55000'; end if;
    perform private.attach_payment_details(movement_id, p_payment_method, p_transaction_time, p_sender_name,
      p_transfer_method, p_upi_account_id, p_proof_path);
  end if;
  update public.mutation_requests set result = result_value where actor_id = actor
    and operation = 'confirm_booking_with_payment_details' and request_key = p_request_key;
  return result_value;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;
commit;

-- FUNCTION BLOCK 20261226001300 / 3: missing functions are created; an unmarked migration is refreshed from its checked-in definition.
begin;
DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('public.record_booking_payment_with_details(uuid,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.record_booking_payment_with_details(
  p_booking_id uuid, p_amount numeric, p_payment_method text, p_account_id uuid, p_payment_date date,
  p_transaction_time time, p_reference text, p_notes text, p_sender_name text, p_transfer_method text,
  p_upi_account_id uuid, p_proof_path text, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); existing_result jsonb; result_value jsonb; movement_id uuid; policy_status jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not public.claim_mutation_request(p_request_key, 'record_booking_payment_with_details', p_request_hash) then
    select result into existing_result from public.mutation_requests
      where actor_id = actor and operation = 'record_booking_payment_with_details' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate payment result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  policy_status := public.get_business_policy_status();
  if coalesce(policy_status->>'verification_status', '') <> 'verified' then
    raise exception 'business policy must be installed and verified before recording a payment' using errcode = '55000';
  end if;
  perform private.validate_payment_submission(p_payment_method, p_account_id, p_reference, p_transaction_time,
    p_sender_name, p_transfer_method, p_upi_account_id, p_proof_path);
  result_value := public.record_booking_payment(p_booking_id, p_amount, p_payment_method, p_account_id,
    p_payment_date, p_reference, p_notes, p_request_key, p_request_hash);
  select id into movement_id from public.money_movements
    where idempotency_key = p_request_key and movement_type = 'customer_payment';
  if movement_id is null then raise exception 'payment movement was not created' using errcode = '55000'; end if;
  perform private.attach_payment_details(movement_id, p_payment_method, p_transaction_time, p_sender_name,
    p_transfer_method, p_upi_account_id, p_proof_path);
  update public.mutation_requests set result = result_value where actor_id = actor
    and operation = 'record_booking_payment_with_details' and request_key = p_request_key;
  return result_value;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;
commit;

-- PERMISSIONS 20261226001300: repository grants/revokes are idempotently re-applied.
begin;
revoke all on public.bank_account_details from public, anon, authenticated;
revoke all on public.upi_payment_accounts from public, anon, authenticated;
grant select on public.upi_payment_accounts to authenticated;
revoke all on function public.get_business_policy_status() from public, anon;
grant execute on function public.get_business_policy_status() to authenticated;
revoke all on function public.ensure_initial_business_policy() from public, anon;
grant execute on function public.ensure_initial_business_policy() to authenticated;
revoke all on function private.payment_account_balance(uuid) from public, anon, authenticated;
revoke all on function public.get_payment_accounts() from public, anon;
grant execute on function public.get_payment_accounts() to authenticated;
revoke all on function public.get_payment_account_for_edit(uuid) from public, anon;
grant execute on function public.get_payment_account_for_edit(uuid) to authenticated;
revoke all on function public.save_payment_account(uuid, text, text, text, text, text, text, text, text, text, text, text, numeric, date, boolean, uuid, text) from public, anon;
grant execute on function public.save_payment_account(uuid, text, text, text, text, text, text, text, text, text, text, text, numeric, date, boolean, uuid, text) to authenticated;
revoke all on function public.set_payment_account_active(uuid, boolean) from public, anon;
grant execute on function public.set_payment_account_active(uuid, boolean) to authenticated;
revoke all on function public.set_default_payment_account(uuid, boolean) from public, anon;
grant execute on function public.set_default_payment_account(uuid, boolean) to authenticated;
revoke all on function public.record_account_opening_balance(uuid, numeric, date, uuid, text) from public, anon;
grant execute on function public.record_account_opening_balance(uuid, numeric, date, uuid, text) to authenticated;
revoke all on function public.reverse_account_opening_balance(uuid, date, text, uuid, text) from public, anon;
grant execute on function public.reverse_account_opening_balance(uuid, date, text, uuid, text) to authenticated;
revoke all on function public.save_upi_payment_account(uuid, text, text, text, text, uuid, text, text, boolean, boolean, uuid, text) from public, anon;
grant execute on function public.save_upi_payment_account(uuid, text, text, text, text, uuid, text, text, boolean, boolean, uuid, text) to authenticated;
revoke all on function public.set_upi_payment_account_state(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_upi_payment_account_state(uuid, boolean, boolean) to authenticated;
revoke all on public.money_movement_payment_details from public, anon, authenticated;
grant select on public.money_movement_payment_details to authenticated;
revoke all on function private.validate_payment_submission(text, uuid, text, time, text, text, uuid, text) from public, anon, authenticated;
revoke all on function private.attach_payment_details(uuid, text, time, text, text, uuid, text) from public, anon, authenticated;
revoke all on function private.reject_immutable_financial_change() from public, anon, authenticated;
revoke all on function public.confirm_booking_with_payment_details(jsonb, numeric, text, uuid, date, time, text, text, text, text, uuid, text, uuid, text) from public, anon;
grant execute on function public.confirm_booking_with_payment_details(jsonb, numeric, text, uuid, date, time, text, text, text, text, uuid, text, uuid, text) to authenticated;
revoke all on function public.record_booking_payment_with_details(uuid, numeric, text, uuid, date, time, text, text, text, text, uuid, text, uuid, text) from public, anon;
grant execute on function public.record_booking_payment_with_details(uuid, numeric, text, uuid, date, time, text, text, text, text, uuid, text, uuid, text) to authenticated;
revoke execute on function public.confirm_booking(uuid, integer, numeric, text, uuid, date, text, text, uuid, text) from authenticated;
revoke execute on function public.record_booking_payment(uuid, numeric, text, uuid, date, text, text, uuid, text) from authenticated;
revoke execute on function public.create_receiving_account(text, text) from authenticated;
commit;

-- TRIGGER BLOCK: install append-only guards after their trigger functions exist.
begin;
do $$ begin
  if not exists(select 1 from pg_trigger where tgrelid='public.money_movements'::regclass and tgname='money_movements_immutable' and not tgisinternal) then
    execute $trigger$create trigger money_movements_immutable before update or delete on public.money_movements for each row execute function private.reject_immutable_financial_change()$trigger$;
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.booking_status_history'::regclass and tgname='booking_status_history_immutable' and not tgisinternal) then
    execute $trigger$create trigger booking_status_history_immutable before update or delete on public.booking_status_history for each row execute function private.reject_immutable_financial_change()$trigger$;
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.booking_adjustments'::regclass and tgname='booking_adjustments_immutable' and not tgisinternal) then
    execute $trigger$create trigger booking_adjustments_immutable before update or delete on public.booking_adjustments for each row execute function private.reject_immutable_financial_change()$trigger$;
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.business_policy_versions'::regclass and tgname='business_policy_versions_immutable' and not tgisinternal) then
    execute $trigger$create trigger business_policy_versions_immutable before update or delete on public.business_policy_versions for each row execute function private.reject_immutable_policy_change()$trigger$;
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.money_movement_payment_details'::regclass and tgname='money_movement_payment_details_immutable' and not tgisinternal) then
    execute $trigger$create trigger money_movement_payment_details_immutable before update or delete on public.money_movement_payment_details for each row execute function private.reject_immutable_financial_change()$trigger$;
  end if;
end; $$;
commit;

-- FINAL BLOCK: validate repaired objects and report markers; never change markers.
begin;
do $$
declare signature text; policy_name text; table_name text; missing text[] := array[]::text[]; object_name text; function_oid oid;
begin
  foreach object_name in array array['public.customers','public.bookings','public.booking_sessions','public.booking_menu_items','public.accounts','public.money_movements','public.booking_status_history','public.booking_adjustments','public.business_policy_versions','public.bank_account_details','public.upi_payment_accounts','public.money_movement_payment_details'] loop
    if to_regclass(object_name) is null then missing := array_append(missing,object_name); end if;
  end loop;
  foreach signature in array array[
    'private.normalize_indian_mobile(text)','private.reject_immutable_financial_change()',
    'public.search_customers(text,integer,integer,text)','public.save_customer(uuid,integer,text,text,text,text,text,uuid,text)',
    'public.archive_customer(uuid,integer,uuid,text)','public.save_booking_draft(jsonb,uuid,text)',
    'public.save_incomplete_booking_draft(jsonb,uuid,integer,uuid,text)','private.reject_immutable_policy_change()',
    'public.get_business_policy()','public.get_business_policy_history(integer)','public.set_business_policy(jsonb,uuid,text)',
    'public.create_receiving_account(text,text)','private.booking_net_collections(uuid)',
    'public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)',
    'public.record_booking_payment(uuid,numeric,text,uuid,date,text,text,uuid,text)',
    'public.reverse_booking_movement(uuid,date,text,uuid,text)',
    'public.cancel_booking(uuid,integer,numeric,date,text,text,uuid,date,text,text,uuid,text)',
    'public.complete_booking_session(uuid,uuid,integer,uuid,text)',
    'public.get_business_policy_status()','public.ensure_initial_business_policy()','private.payment_account_balance(uuid)',
    'public.get_payment_accounts()','public.get_payment_account_for_edit(uuid)',
    'public.save_payment_account(uuid,text,text,text,text,text,text,text,text,text,text,text,numeric,date,boolean,uuid,text)',
    'public.set_payment_account_active(uuid,boolean)','public.set_default_payment_account(uuid,boolean)',
    'public.record_account_opening_balance(uuid,numeric,date,uuid,text)','public.reverse_account_opening_balance(uuid,date,text,uuid,text)',
    'public.save_upi_payment_account(uuid,text,text,text,text,uuid,text,text,boolean,boolean,uuid,text)',
    'public.set_upi_payment_account_state(uuid,boolean,boolean)',
    'private.validate_payment_submission(text,uuid,text,time,text,text,uuid,text)',
    'private.attach_payment_details(uuid,text,time,text,text,uuid,text)',
    'public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)',
    'public.record_booking_payment_with_details(uuid,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)'
  ] loop
    if to_regprocedure(signature) is null then missing := array_append(missing,signature); end if;
  end loop;
  if not exists(select 1 from pg_trigger where tgrelid='public.money_movements'::regclass and tgname='money_movements_immutable' and not tgisinternal and tgfoid=to_regprocedure('private.reject_immutable_financial_change()')) then
    missing := array_append(missing,'immutable trigger public.money_movements');
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.booking_status_history'::regclass and tgname='booking_status_history_immutable' and not tgisinternal and tgfoid=to_regprocedure('private.reject_immutable_financial_change()')) then
    missing := array_append(missing,'immutable trigger public.booking_status_history');
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.booking_adjustments'::regclass and tgname='booking_adjustments_immutable' and not tgisinternal and tgfoid=to_regprocedure('private.reject_immutable_financial_change()')) then
    missing := array_append(missing,'immutable trigger public.booking_adjustments');
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.business_policy_versions'::regclass and tgname='business_policy_versions_immutable' and not tgisinternal and tgfoid=to_regprocedure('private.reject_immutable_policy_change()')) then
    missing := array_append(missing,'immutable trigger public.business_policy_versions');
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.money_movement_payment_details'::regclass and tgname='money_movement_payment_details_immutable' and not tgisinternal and tgfoid=to_regprocedure('private.reject_immutable_financial_change()')) then
    missing := array_append(missing,'immutable trigger public.money_movement_payment_details');
  end if;
  foreach table_name in array array['customers','bookings','booking_sessions','booking_menu_items','accounts','money_movements','booking_status_history','booking_adjustments','business_policy_versions','bank_account_details','upi_payment_accounts','money_movement_payment_details'] loop
    if not (select relrowsecurity from pg_class where oid=to_regclass('public.'||table_name)) then
      missing := array_append(missing,'RLS public.'||table_name);
    end if;
  end loop;
  for table_name, policy_name in select * from (values
    ('customers','owner_read_customers'),('bookings','owner_read_bookings'),
    ('booking_sessions','owner_read_booking_sessions'),('booking_menu_items','owner_read_booking_menu_items'),
    ('accounts','owner_read_accounts'),('money_movements','owner_read_money_movements'),
    ('booking_status_history','owner_read_booking_status_history'),('booking_adjustments','owner_read_booking_adjustments'),
    ('business_policy_versions','owner_read_business_policy_versions'),
    ('upi_payment_accounts','owner_read_upi_payment_accounts'),
    ('money_movement_payment_details','owner_read_money_movement_payment_details')) p(t,p) loop
    if not exists(select 1 from pg_policies where schemaname='public' and tablename=table_name and policyname=policy_name
        and roles=array['authenticated']::name[] and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%') then
      missing := array_append(missing,'RLS policy public.'||table_name||'.'||policy_name);
    end if;
  end loop;
  foreach signature in array array[
    'public.search_customers(text,integer,integer,text)','public.save_customer(uuid,integer,text,text,text,text,text,uuid,text)',
    'public.archive_customer(uuid,integer,uuid,text)','public.save_booking_draft(jsonb,uuid,text)',
    'public.save_incomplete_booking_draft(jsonb,uuid,integer,uuid,text)','public.get_business_policy()',
    'public.get_business_policy_history(integer)','public.set_business_policy(jsonb,uuid,text)',
    'public.get_business_policy_status()','public.ensure_initial_business_policy()','public.get_payment_accounts()',
    'public.get_payment_account_for_edit(uuid)',
    'public.save_payment_account(uuid,text,text,text,text,text,text,text,text,text,text,text,numeric,date,boolean,uuid,text)',
    'public.set_payment_account_active(uuid,boolean)','public.set_default_payment_account(uuid,boolean)',
    'public.record_account_opening_balance(uuid,numeric,date,uuid,text)','public.reverse_account_opening_balance(uuid,date,text,uuid,text)',
    'public.save_upi_payment_account(uuid,text,text,text,text,uuid,text,text,boolean,boolean,uuid,text)',
    'public.set_upi_payment_account_state(uuid,boolean,boolean)',
    'public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)',
    'public.record_booking_payment_with_details(uuid,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)'
  ] loop
    function_oid := to_regprocedure(signature);
    if function_oid is null then
      missing := array_append(missing,'authenticated EXECUTE '||signature);
    elsif not has_function_privilege('authenticated',function_oid,'EXECUTE') then
      missing := array_append(missing,'authenticated EXECUTE '||signature);
    end if;
    if function_oid is not null and has_function_privilege('anon',function_oid,'EXECUTE') then
      missing := array_append(missing,'unexpected anon EXECUTE '||signature);
    end if;
  end loop;
  foreach signature in array array[
    'public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)',
    'public.record_booking_payment(uuid,numeric,text,uuid,date,text,text,uuid,text)',
    'public.create_receiving_account(text,text)'
  ] loop
    function_oid := to_regprocedure(signature);
    if function_oid is not null and has_function_privilege('authenticated',function_oid,'EXECUTE') then
      missing := array_append(missing,'legacy RPC still executable by authenticated: '||signature);
    end if;
  end loop;
  foreach signature in array array[
    'private.normalize_indian_mobile(text)','private.reject_immutable_financial_change()',
    'private.reject_immutable_policy_change()','private.booking_net_collections(uuid)',
    'private.payment_account_balance(uuid)','private.validate_payment_submission(text,uuid,text,time,text,text,uuid,text)',
    'private.attach_payment_details(uuid,text,time,text,text,uuid,text)'
  ] loop
    function_oid := to_regprocedure(signature);
    if function_oid is not null and (has_function_privilege('authenticated',function_oid,'EXECUTE')
        or has_function_privilege('anon',function_oid,'EXECUTE')) then
      missing := array_append(missing,'private function exposed to anon/authenticated: '||signature);
    end if;
  end loop;
  if cardinality(missing)>0 then raise exception 'Repair did not produce all required objects; markers were not changed: %',array_to_string(missing,', '); end if;
  if has_table_privilege('authenticated','public.bank_account_details','select')
      or has_table_privilege('authenticated','public.bank_account_details','insert')
      or has_table_privilege('authenticated','public.money_movements','insert')
      or has_table_privilege('authenticated','public.money_movements','update')
      or has_table_privilege('authenticated','public.business_policy_versions','insert')
      or has_table_privilege('authenticated','public.business_policy_versions','update')
      or has_table_privilege('authenticated','public.business_policy_versions','delete') then
    missing := array_append(missing,'unexpected direct authenticated financial/policy table privilege');
  end if;
  if not exists(select 1 from public.business_policy_versions where effective_at<=now()) then missing := array_append(missing,'effective business policy row'); end if;
  if not exists(select 1 from public.business_policy_versions p where p.effective_at<=now()
      and p.gst_registration_status='unregistered' and not p.gst_collection_enabled and not p.gst_tax_invoices_enabled
      and (p.per_plate_enabled or p.fixed_contract_enabled)
      and not p.advance_required and p.minimum_advance=0
      and cardinality(p.allowed_payment_methods)>0
      and (p.fixed_discount_enabled or p.percentage_discount_enabled)
      and p.percentage_discount_basis='full_subtotal' and p.cancellation_policy='case_by_case'
      and p.customer_credit_enabled and p.vehicle_charge_mode='separate'
      and p.currency='INR' and p.currency_precision=2 and p.timezone='Asia/Kolkata' and p.time_format='12_hour') then
    missing := array_append(missing,'effective policy fails the approved verification checks');
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='business_policy_versions' and policyname='owner_read_business_policy_versions') then missing := array_append(missing,'business policy owner RLS'); end if;
  if not exists(select 1 from storage.buckets where id='payment-artifacts' and public=false) then missing := array_append(missing,'private payment-artifacts bucket'); end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_read'
      and roles=array['authenticated']::name[] and cmd='SELECT' and coalesce(qual,'') ilike '%payment-artifacts%'
      and coalesce(qual,'') ilike '%active_owner%' and coalesce(qual,'') ilike '%auth.uid%') then missing := array_append(missing,'payment artifact read policy'); end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_insert'
      and roles=array['authenticated']::name[] and cmd='INSERT' and coalesce(with_check,'') ilike '%payment-artifacts%'
      and coalesce(with_check,'') ilike '%active_owner%' and coalesce(with_check,'') ilike '%auth.uid%') then missing := array_append(missing,'payment artifact insert policy'); end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_delete'
      and roles=array['authenticated']::name[] and cmd='DELETE' and coalesce(qual,'') ilike '%payment-artifacts%'
      and coalesce(qual,'') ilike '%active_owner%' and coalesce(qual,'') ilike '%auth.uid%') then missing := array_append(missing,'payment artifact cleanup policy'); end if;
  if cardinality(missing)>0 then raise exception 'Repair did not pass final policy, privilege, trigger or configuration checks; markers were not changed: %',array_to_string(missing,', '); end if;
  if (select enabled from private.financial_posting_gate where singleton) is distinct from false then raise exception 'Legacy financial posting gate unexpectedly enabled'; end if;
  raise notice 'Repair object checks passed. Migration markers were not changed; compare their current values in verify_phase_3_14.sql.';
end;
$$;
notify pgrst, 'reload schema';
commit;
