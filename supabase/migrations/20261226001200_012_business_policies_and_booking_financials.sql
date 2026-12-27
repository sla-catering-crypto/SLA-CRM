-- Phase 3.12: versioned operating policy and owner-only booking financial RPCs.
-- This migration is additive. It does not touch customer records or remove draft bookings.

alter table public.bookings
  alter column customer_id drop not null,
  drop constraint if exists bookings_function_type_check,
  drop constraint if exists bookings_default_venue_check,
  add column discount_type text not null default 'fixed' check (discount_type in ('fixed', 'percentage')),
  add column policy_version bigint,
  add column policy_snapshot jsonb,
  add column draft_payload jsonb;

create function public.save_incomplete_booking_draft(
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
revoke all on function public.save_incomplete_booking_draft(jsonb, uuid, integer, uuid, text) from public, anon;
grant execute on function public.save_incomplete_booking_draft(jsonb, uuid, integer, uuid, text) to authenticated;

create table public.business_policy_versions (
  version bigint generated always as identity primary key,
  gst_registration_status text not null check (gst_registration_status in ('unregistered', 'registered')),
  gst_collection_enabled boolean not null default false,
  gst_tax_invoices_enabled boolean not null default false,
  gst_configuration jsonb,
  per_plate_enabled boolean not null default true,
  fixed_contract_enabled boolean not null default true,
  advance_required boolean not null default false,
  minimum_advance numeric(16,2) not null default 0 check (minimum_advance >= 0),
  allowed_payment_methods text[] not null default array['cash', 'upi', 'bank_transfer']::text[],
  fixed_discount_enabled boolean not null default true,
  percentage_discount_enabled boolean not null default true,
  percentage_discount_basis text not null default 'full_subtotal' check (percentage_discount_basis = 'full_subtotal'),
  cancellation_policy text not null default 'case_by_case' check (cancellation_policy = 'case_by_case'),
  customer_credit_enabled boolean not null default true,
  vehicle_charge_mode text not null default 'separate' check (vehicle_charge_mode = 'separate'),
  currency text not null default 'INR' check (currency = 'INR'),
  currency_precision smallint not null default 2 check (currency_precision = 2),
  timezone text not null default 'Asia/Kolkata' check (timezone = 'Asia/Kolkata'),
  time_format text not null default '12_hour' check (time_format = '12_hour'),
  effective_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete restrict,
  updated_at timestamptz not null default now(),
  check (not gst_collection_enabled or (gst_registration_status = 'registered'
    and gst_configuration is not null
    and jsonb_typeof(gst_configuration) = 'object'
    and coalesce(gst_configuration->>'validated', 'false') = 'true'
    and gst_configuration ? 'tax_rate')),
  check (not gst_tax_invoices_enabled or gst_collection_enabled),
  check (allowed_payment_methods <@ array['cash', 'upi', 'bank_transfer']::text[] and cardinality(allowed_payment_methods) > 0)
);
create index business_policy_effective_idx on public.business_policy_versions (effective_at desc, version desc);
alter table public.business_policy_versions enable row level security;
revoke all on public.business_policy_versions from public, anon, authenticated;
grant select on public.business_policy_versions to authenticated;
create policy owner_read_business_policy_versions on public.business_policy_versions for select to authenticated
  using ((select private.active_owner()));

create function private.reject_immutable_policy_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'business policy history is immutable' using errcode = '55000';
end;
$$;
create trigger business_policy_versions_immutable before update or delete on public.business_policy_versions
  for each row execute function private.reject_immutable_policy_change();
revoke all on function private.reject_immutable_policy_change() from public, anon, authenticated;

insert into public.business_policy_versions (
  gst_registration_status, gst_collection_enabled, gst_tax_invoices_enabled, per_plate_enabled,
  fixed_contract_enabled, advance_required, minimum_advance, allowed_payment_methods,
  fixed_discount_enabled, percentage_discount_enabled, percentage_discount_basis,
  cancellation_policy, customer_credit_enabled, vehicle_charge_mode, currency,
  currency_precision, timezone, time_format
) values (
  'unregistered', false, false, true, true, false, 0,
  array['cash', 'upi', 'bank_transfer']::text[], true, true, 'full_subtotal',
  'case_by_case', true, 'separate', 'INR', 2, 'Asia/Kolkata', '12_hour'
);

create function public.get_business_policy()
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
revoke all on function public.get_business_policy() from public, anon;
grant execute on function public.get_business_policy() to authenticated;

create function public.get_business_policy_history(p_limit integer default 20)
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
revoke all on function public.get_business_policy_history(integer) from public, anon;
grant execute on function public.get_business_policy_history(integer) to authenticated;

create function public.set_business_policy(p_policy jsonb, p_request_key uuid, p_request_hash text)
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
revoke all on function public.set_business_policy(jsonb, uuid, text) from public, anon;
grant execute on function public.set_business_policy(jsonb, uuid, text) to authenticated;

create function public.create_receiving_account(p_account_name text, p_account_type text)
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
revoke all on function public.create_receiving_account(text, text) from public, anon;
grant execute on function public.create_receiving_account(text, text) to authenticated;

create function private.booking_net_collections(p_booking_id uuid)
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
revoke all on function private.booking_net_collections(uuid) from public, anon, authenticated;

create unique index money_movements_one_reversal_per_original_idx
  on public.money_movements(original_transaction_id) where movement_type = 'reversal';

create or replace function public.save_booking_draft(p_payload jsonb, p_request_key uuid, p_request_hash text)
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
revoke all on function public.save_booking_draft(jsonb, uuid, text) from public, anon;
grant execute on function public.save_booking_draft(jsonb, uuid, text) to authenticated;

create function public.confirm_booking(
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
revoke all on function public.confirm_booking(uuid, integer, numeric, text, uuid, date, text, text, uuid, text) from public, anon;
grant execute on function public.confirm_booking(uuid, integer, numeric, text, uuid, date, text, text, uuid, text) to authenticated;

create function public.record_booking_payment(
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
revoke all on function public.record_booking_payment(uuid, numeric, text, uuid, date, text, text, uuid, text) from public, anon;
grant execute on function public.record_booking_payment(uuid, numeric, text, uuid, date, text, text, uuid, text) to authenticated;

create function public.reverse_booking_movement(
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
revoke all on function public.reverse_booking_movement(uuid, date, text, uuid, text) from public, anon;
grant execute on function public.reverse_booking_movement(uuid, date, text, uuid, text) to authenticated;

create function public.cancel_booking(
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
revoke all on function public.cancel_booking(uuid, integer, numeric, date, text, text, uuid, date, text, text, uuid, text) from public, anon;
grant execute on function public.cancel_booking(uuid, integer, numeric, date, text, text, uuid, date, text, text, uuid, text) to authenticated;

create function public.complete_booking_session(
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
revoke all on function public.complete_booking_session(uuid, uuid, integer, uuid, text) from public, anon;
grant execute on function public.complete_booking_session(uuid, uuid, integer, uuid, text) to authenticated;

insert into public.app_schema_versions(version) values ('20261226001200');
