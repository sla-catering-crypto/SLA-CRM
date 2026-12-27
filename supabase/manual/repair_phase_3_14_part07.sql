-- Phase 3.14 SQL Editor repair part 07 of 8. Run parts in numeric order. This part is restart-safe. Stop on any SQL error.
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
