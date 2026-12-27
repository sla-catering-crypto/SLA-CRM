-- Phase 3.14 SQL Editor repair part 03 of 8. Run parts in numeric order. This part is restart-safe. Stop on any SQL error.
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
