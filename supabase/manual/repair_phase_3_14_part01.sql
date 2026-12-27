-- Phase 3.14 SQL Editor repair part 01 of 8. Run parts in numeric order. This part is restart-safe. Stop on any SQL error.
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
