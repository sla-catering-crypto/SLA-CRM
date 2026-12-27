-- Phase 3.13: explicit policy verification and payment-account metadata.
-- Additive only: preserves all existing booking, customer and movement rows.

alter table public.accounts
  add column if not exists account_nickname text not null default '',
  add column if not exists notes text not null default '',
  add column if not exists is_default boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists accounts_one_default_per_type_idx
  on public.accounts(account_type) where is_default;

update public.accounts set is_default = true
where id = (select id from public.accounts where account_type = 'cash' and active order by created_at, id limit 1)
  and not exists (select 1 from public.accounts where account_type = 'cash' and is_default);

create table if not exists public.bank_account_details (
  account_id uuid primary key references public.accounts(id) on delete restrict,
  account_holder_name text not null check (length(btrim(account_holder_name)) between 1 and 120),
  bank_name text not null check (length(btrim(bank_name)) between 1 and 120),
  account_number text not null check (account_number ~ '^[0-9]{1,24}$'),
  ifsc_code text not null check (ifsc_code ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  branch_name text not null default '' check (length(branch_name) <= 120),
  account_kind text not null check (account_kind in ('savings', 'current')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists bank_account_details_unique_bank_number_idx
  on public.bank_account_details(lower(bank_name), account_number);
alter table public.bank_account_details enable row level security;
revoke all on public.bank_account_details from public, anon, authenticated;

create table if not exists public.upi_payment_accounts (
  id uuid primary key default gen_random_uuid(),
  upi_id text not null check (length(btrim(upi_id)) between 3 and 255),
  normalized_upi_id text not null check (normalized_upi_id = lower(btrim(upi_id))),
  account_holder_name text not null check (length(btrim(account_holder_name)) between 1 and 120),
  application text not null check (application in ('phonepe', 'google_pay', 'paytm', 'bhim', 'other')),
  registered_mobile text not null default '' check (length(registered_mobile) <= 20),
  bank_account_id uuid not null references public.accounts(id) on delete restrict,
  qr_image_path text not null default '' check (length(qr_image_path) <= 500),
  display_name text not null check (length(btrim(display_name)) between 1 and 100),
  is_default boolean not null default false,
  active boolean not null default true,
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists upi_payment_accounts_active_vpa_idx
  on public.upi_payment_accounts(normalized_upi_id) where active;
create unique index if not exists upi_payment_accounts_one_default_idx
  on public.upi_payment_accounts((true)) where active and is_default;
create index if not exists upi_payment_accounts_bank_idx on public.upi_payment_accounts(bank_account_id, active);
alter table public.upi_payment_accounts enable row level security;
revoke all on public.upi_payment_accounts from public, anon, authenticated;
grant select on public.upi_payment_accounts to authenticated;
create policy owner_read_upi_payment_accounts on public.upi_payment_accounts for select to authenticated
  using ((select private.active_owner()));

alter table public.money_movements
  alter column booking_id drop not null;
alter table public.money_movements drop constraint if exists money_movements_movement_type_check;
alter table public.money_movements add constraint money_movements_movement_type_check
  check (movement_type in ('customer_advance', 'customer_payment', 'refund', 'reversal', 'opening_balance'));
alter table public.money_movements drop constraint if exists money_movements_amount_check;
alter table public.money_movements add constraint money_movements_amount_check
  check (amount > 0 or (movement_type = 'opening_balance' and amount = 0));
create unique index if not exists money_movements_one_account_opening_balance_idx
  on public.money_movements(account_id) where movement_type = 'opening_balance';

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('payment-artifacts', 'payment-artifacts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']::text[])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy payment_artifacts_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'payment-artifacts' and (select private.active_owner())
    and (storage.foldername(name))[1] = auth.uid()::text);
create policy payment_artifacts_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-artifacts' and (select private.active_owner())
    and (storage.foldername(name))[1] = auth.uid()::text);
create function public.get_business_policy_status()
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
revoke all on function public.get_business_policy_status() from public, anon;
grant execute on function public.get_business_policy_status() to authenticated;

create function public.ensure_initial_business_policy()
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
revoke all on function public.ensure_initial_business_policy() from public, anon;
grant execute on function public.ensure_initial_business_policy() to authenticated;

create function private.payment_account_balance(p_account_id uuid)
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
revoke all on function private.payment_account_balance(uuid) from public, anon, authenticated;

create function public.get_payment_accounts()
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
revoke all on function public.get_payment_accounts() from public, anon;
grant execute on function public.get_payment_accounts() to authenticated;

create function public.get_payment_account_for_edit(p_account_id uuid)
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
revoke all on function public.get_payment_account_for_edit(uuid) from public, anon;
grant execute on function public.get_payment_account_for_edit(uuid) to authenticated;

create function public.save_payment_account(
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
revoke all on function public.save_payment_account(uuid, text, text, text, text, text, text, text, text, text, text, text, numeric, date, boolean, uuid, text) from public, anon;
grant execute on function public.save_payment_account(uuid, text, text, text, text, text, text, text, text, text, text, text, numeric, date, boolean, uuid, text) to authenticated;

create function public.set_payment_account_active(p_account_id uuid, p_active boolean)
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
revoke all on function public.set_payment_account_active(uuid, boolean) from public, anon;
grant execute on function public.set_payment_account_active(uuid, boolean) to authenticated;

create function public.set_default_payment_account(p_account_id uuid, p_is_default boolean)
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
revoke all on function public.set_default_payment_account(uuid, boolean) from public, anon;
grant execute on function public.set_default_payment_account(uuid, boolean) to authenticated;

create function public.record_account_opening_balance(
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
revoke all on function public.record_account_opening_balance(uuid, numeric, date, uuid, text) from public, anon;
grant execute on function public.record_account_opening_balance(uuid, numeric, date, uuid, text) to authenticated;

create function public.reverse_account_opening_balance(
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
revoke all on function public.reverse_account_opening_balance(uuid, date, text, uuid, text) from public, anon;
grant execute on function public.reverse_account_opening_balance(uuid, date, text, uuid, text) to authenticated;

create function public.save_upi_payment_account(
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
revoke all on function public.save_upi_payment_account(uuid, text, text, text, text, uuid, text, text, boolean, boolean, uuid, text) from public, anon;
grant execute on function public.save_upi_payment_account(uuid, text, text, text, text, uuid, text, text, boolean, boolean, uuid, text) to authenticated;

create function public.set_upi_payment_account_state(p_id uuid, p_active boolean, p_is_default boolean)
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
revoke all on function public.set_upi_payment_account_state(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_upi_payment_account_state(uuid, boolean, boolean) to authenticated;

-- Payment metadata extends the canonical movement ledger without creating a second balance.
create table if not exists public.money_movement_payment_details (
  money_movement_id uuid primary key references public.money_movements(id) on delete restrict,
  payment_method text not null check (payment_method in ('cash', 'upi', 'bank_transfer')),
  upi_account_id uuid references public.upi_payment_accounts(id) on delete restrict,
  transaction_time time not null,
  sender_name text not null default '' check (length(sender_name) <= 120),
  transfer_method text check (transfer_method in ('neft', 'rtgs', 'imps', 'internal_bank_transfer', 'other')),
  proof_path text not null default '' check (length(proof_path) <= 500),
  payment_metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(payment_metadata) = 'object'),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint payment_details_method_fields_check check (
    (payment_method = 'upi' and upi_account_id is not null and transfer_method is null)
    or (payment_method = 'bank_transfer' and upi_account_id is null and transfer_method is not null)
    or (payment_method = 'cash' and upi_account_id is null and transfer_method is null)
  )
);
alter table public.money_movement_payment_details enable row level security;
revoke all on public.money_movement_payment_details from public, anon, authenticated;
grant select on public.money_movement_payment_details to authenticated;
create policy owner_read_money_movement_payment_details on public.money_movement_payment_details for select to authenticated
  using ((select private.active_owner()));
create trigger money_movement_payment_details_immutable before update or delete on public.money_movement_payment_details
  for each row execute function private.reject_immutable_financial_change();
create policy payment_artifacts_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'payment-artifacts' and (select private.active_owner())
    and (storage.foldername(name))[1] = auth.uid()::text
    and not exists(select 1 from public.upi_payment_accounts upi where upi.qr_image_path = name)
    and not exists(select 1 from public.money_movement_payment_details detail where detail.proof_path = name));

create function private.validate_payment_submission(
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
revoke all on function private.validate_payment_submission(text, uuid, text, time, text, text, uuid, text) from public, anon, authenticated;

create function private.attach_payment_details(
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
revoke all on function private.attach_payment_details(uuid, text, time, text, text, uuid, text) from public, anon, authenticated;

create function public.confirm_booking_with_payment_details(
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
revoke all on function public.confirm_booking_with_payment_details(jsonb, numeric, text, uuid, date, time, text, text, text, text, uuid, text, uuid, text) from public, anon;
grant execute on function public.confirm_booking_with_payment_details(jsonb, numeric, text, uuid, date, time, text, text, text, text, uuid, text, uuid, text) to authenticated;

create function public.record_booking_payment_with_details(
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
revoke all on function public.record_booking_payment_with_details(uuid, numeric, text, uuid, date, time, text, text, text, text, uuid, text, uuid, text) from public, anon;
grant execute on function public.record_booking_payment_with_details(uuid, numeric, text, uuid, date, time, text, text, text, text, uuid, text, uuid, text) to authenticated;

revoke execute on function public.confirm_booking(uuid, integer, numeric, text, uuid, date, text, text, uuid, text) from authenticated;
revoke execute on function public.record_booking_payment(uuid, numeric, text, uuid, date, text, text, uuid, text) from authenticated;
revoke execute on function public.create_receiving_account(text, text) from authenticated;

insert into public.app_schema_versions(version) values ('20261226001300') on conflict do nothing;
