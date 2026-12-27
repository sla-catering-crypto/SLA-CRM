-- Phase 3.14 SQL Editor repair part 05 of 8. Run parts in numeric order. This part is restart-safe. Stop on any SQL error.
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
