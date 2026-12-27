-- Phase 3.14 SQL Editor repair part 04 of 8. Run parts in numeric order. This part is restart-safe. Stop on any SQL error.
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
