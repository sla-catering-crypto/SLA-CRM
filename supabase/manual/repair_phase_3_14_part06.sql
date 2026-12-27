-- Phase 3.14 SQL Editor repair part 06 of 8. Run parts in numeric order. This part is restart-safe. Stop on any SQL error.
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
