begin;

do $$
begin
  if to_regclass('private.feature_gates') is null
     or to_regclass('public.booking_staff') is null
     or to_regclass('public.booking_staff_sessions') is null
     or to_regclass('public.expenses') is null
     or to_regprocedure('public.get_business_policy_status()') is null
     or exists (select 1 from public.app_schema_versions where version = '20261226001400') then
    raise exception 'Phase 4 part 1 is missing, Phase 4 is already marked installed, or Phase 3.14 is not ready';
  end if;
end;
$$;

create function private.phase4_transactions_enabled()
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare policy_status jsonb; marker_count integer;
begin
  select count(*) into marker_count from public.app_schema_versions
    where version in ('20261226001100', '20261226001200', '20261226001300');
  if marker_count <> 3 or not exists (
    select 1 from private.feature_gates where gate_name = 'phase4_financial_posting' and enabled
  ) then return false; end if;
  policy_status := public.get_business_policy_status();
  return coalesce(policy_status->>'verification_status', '') = 'verified';
exception when others then
  return false;
end;
$$;
revoke all on function private.phase4_transactions_enabled() from public, anon, authenticated;

create function public.get_phase4_readiness()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare policy_status jsonb; marker_count integer; gate_enabled boolean;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  select count(*) into marker_count from public.app_schema_versions
    where version in ('20261226001100', '20261226001200', '20261226001300');
  select enabled into gate_enabled from private.feature_gates where gate_name = 'phase4_financial_posting';
  policy_status := public.get_business_policy_status();
  return pg_catalog.jsonb_build_object(
    'phase3_markers_present', marker_count = 3,
    'business_policy_verified', coalesce(policy_status->>'verification_status', '') = 'verified',
    'financial_posting_enabled', coalesce(gate_enabled, false),
    'transactions_available', private.phase4_transactions_enabled(),
    'policy_status', coalesce(policy_status->>'verification_status', 'unavailable')
  );
end;
$$;
revoke all on function public.get_phase4_readiness() from public, anon;
grant execute on function public.get_phase4_readiness() to authenticated;

create function private.sync_booking_staff(p_booking_id uuid, p_assignments jsonb, p_actor uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare item jsonb; session_ref jsonb; assignment_uuid uuid; session_uuid uuid; assignment_status_value text;
        work_date_value date; salary_value numeric(16,2); name_value text; mobile_value text; role_value text; notes_value text;
        touched_ids uuid[] := array[]::uuid[];
begin
  if jsonb_typeof(coalesce(p_assignments, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_assignments, '[]'::jsonb)) > 100 then
    raise exception 'staff assignments must be an array of no more than 100 rows' using errcode = '22023';
  end if;
  for item in select value from jsonb_array_elements(coalesce(p_assignments, '[]'::jsonb)) loop
    assignment_uuid := nullif(item->>'id', '')::uuid;
    name_value := btrim(coalesce(item->>'workerName', ''));
    mobile_value := nullif(btrim(coalesce(item->>'mobileNumber', '')), '');
    role_value := btrim(coalesce(item->>'workerRole', ''));
    notes_value := btrim(coalesce(item->>'notes', ''));
    work_date_value := (item->>'workDate')::date;
    salary_value := (item->>'agreedSalary')::numeric(16,2);
    if name_value = '' or length(name_value) > 120 or role_value = '' or length(role_value) > 80
       or salary_value <= 0 or length(notes_value) > 1000
       or (item->>'agreedSalary')::numeric <> round((item->>'agreedSalary')::numeric, 2)
       or coalesce(jsonb_typeof(item->'sessionClientIds'), '') <> 'array'
       or coalesce(jsonb_array_length(item->'sessionClientIds'), 0) = 0 then
      raise exception 'staff assignment details are invalid' using errcode = '22023';
    end if;
    if not exists (select 1 from public.booking_sessions s
        where s.booking_id = p_booking_id and s.client_reference in
          (select value::uuid from jsonb_array_elements_text(item->'sessionClientIds'))
          and (s.starts_at at time zone 'Asia/Kolkata')::date = work_date_value) then
      raise exception 'each staff assignment needs a meal session from this booking' using errcode = '22023';
    end if;
    if assignment_uuid is null then
      insert into public.booking_staff(booking_id, worker_name, mobile_number, worker_role, work_date, agreed_salary, notes, created_by, updated_by)
      values (p_booking_id, name_value, mobile_value, role_value, work_date_value, salary_value, notes_value, p_actor, p_actor)
      returning id into assignment_uuid;
    else
      select assignment_status into assignment_status_value from public.booking_staff
        where id = assignment_uuid and booking_id = p_booking_id for update;
      if not found or assignment_status_value <> 'planned' or exists (
        select 1 from public.expenses e where e.source_type = 'booking_staff' and e.source_id = assignment_uuid
      ) then
        raise exception 'incurred or settled staff assignments cannot be replaced' using errcode = '55000';
      end if;
      update public.booking_staff set worker_name = name_value, mobile_number = mobile_value, worker_role = role_value,
        work_date = work_date_value, agreed_salary = salary_value, notes = notes_value, updated_by = p_actor,
        updated_at = now(), revision = revision + 1 where id = assignment_uuid;
      delete from public.booking_staff_sessions where staff_assignment_id = assignment_uuid;
    end if;
    touched_ids := array_append(touched_ids, assignment_uuid);
    for session_ref in select value from jsonb_array_elements(item->'sessionClientIds') loop
      select id into session_uuid from public.booking_sessions
        where booking_id = p_booking_id and client_reference = (session_ref #>> '{}')::uuid;
      if session_uuid is null then raise exception 'assigned meal session is unavailable' using errcode = '22023'; end if;
      insert into public.booking_staff_sessions(booking_id, staff_assignment_id, booking_session_id, created_by)
      values (p_booking_id, assignment_uuid, session_uuid, p_actor);
    end loop;
  end loop;

  for assignment_uuid in
    select staff.id from public.booking_staff staff
    where staff.booking_id = p_booking_id and staff.assignment_status = 'planned'
      and not (staff.id = any(touched_ids))
  loop
    if exists (select 1 from public.expenses e where e.source_type = 'booking_staff' and e.source_id = assignment_uuid)
       or exists (select 1 from public.money_movements movement join public.expenses e on e.id = movement.expense_id
         where e.source_type = 'booking_staff' and e.source_id = assignment_uuid) then
      raise exception 'staff assignment with financial history cannot be removed' using errcode = '55000';
    end if;
    delete from public.booking_staff_sessions where staff_assignment_id = assignment_uuid;
    delete from public.booking_staff where id = assignment_uuid;
  end loop;
end;
$$;
revoke all on function private.sync_booking_staff(uuid, jsonb, uuid) from public, anon, authenticated;

create function private.apply_booking_phase4_fields(p_booking_id uuid, p_payload jsonb, p_actor uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare booking_code_value text; session_json jsonb; session_index integer := 0; client_ref uuid; session_code_value text;
begin
  update public.bookings set
    cooking_location = left(btrim(coalesce(p_payload#>>'{booking,cookingLocation}', '')), 240),
    ingredients_supplied_by = coalesce(nullif(p_payload#>>'{booking,ingredientsSuppliedBy}', ''), 'customer'),
    special_instructions = left(btrim(coalesce(p_payload#>>'{booking,specialInstructions}', '')), 4000),
    updated_at = now()
  where id = p_booking_id returning booking_code into booking_code_value;
  if booking_code_value is null then raise exception 'booking unavailable' using errcode = 'P0002'; end if;
  for session_json in select value from jsonb_array_elements(coalesce(p_payload->'sessions', '[]'::jsonb)) loop
    session_index := session_index + 1;
    client_ref := nullif(session_json->>'clientId', '')::uuid;
    if client_ref is null then raise exception 'booking session reference is required for staff assignment' using errcode = '22023'; end if;
    session_code_value := booking_code_value || '-S' || lpad(session_index::text, 2, '0');
    update public.booking_sessions set client_reference = client_ref
      where booking_id = p_booking_id and session_code = session_code_value;
    if not found then raise exception 'saved meal session mapping is incomplete' using errcode = '55000'; end if;
  end loop;
end;
$$;
revoke all on function private.apply_booking_phase4_fields(uuid, jsonb, uuid) from public, anon, authenticated;

create function public.save_booking_with_staff_draft(p_payload jsonb, p_staff_assignments jsonb, p_request_key uuid, p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); result_value jsonb; existing_result jsonb; booking_uuid uuid;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not public.claim_mutation_request(p_request_key, 'save_booking_with_staff_draft', p_request_hash) then
    select result into existing_result from public.mutation_requests
      where actor_id = actor and operation = 'save_booking_with_staff_draft' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate booking result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  result_value := public.save_booking_draft(p_payload, p_request_key, p_request_hash);
  booking_uuid := (result_value->>'booking_id')::uuid;
  perform private.apply_booking_phase4_fields(booking_uuid, p_payload, actor);
  perform private.sync_booking_staff(booking_uuid, p_staff_assignments, actor);
  result_value := result_value || pg_catalog.jsonb_build_object('staff_count', jsonb_array_length(coalesce(p_staff_assignments, '[]'::jsonb)));
  update public.mutation_requests set result = result_value where actor_id = actor
    and operation = 'save_booking_with_staff_draft' and request_key = p_request_key;
  return result_value;
end;
$$;
revoke all on function public.save_booking_with_staff_draft(jsonb, jsonb, uuid, text) from public, anon;
grant execute on function public.save_booking_with_staff_draft(jsonb, jsonb, uuid, text) to authenticated;

create function public.confirm_booking_with_staff_and_payment_details(
  p_payload jsonb, p_staff_assignments jsonb, p_advance_amount numeric, p_payment_method text,
  p_account_id uuid, p_payment_date date, p_transaction_time time, p_reference text, p_notes text,
  p_sender_name text, p_transfer_method text, p_upi_account_id uuid, p_proof_path text,
  p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); existing_result jsonb; result_value jsonb; booking_uuid uuid;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not private.phase4_transactions_enabled() then
    raise exception 'Phase 4 financial posting is blocked until Phase 3.14 verification passes' using errcode = '55000';
  end if;
  if not public.claim_mutation_request(p_request_key, 'confirm_booking_with_staff_and_payment_details', p_request_hash) then
    select result into existing_result from public.mutation_requests
      where actor_id = actor and operation = 'confirm_booking_with_staff_and_payment_details' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate booking confirmation result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  result_value := public.confirm_booking_with_payment_details(
    p_payload, p_advance_amount, p_payment_method, p_account_id, p_payment_date, p_transaction_time,
    p_reference, p_notes, p_sender_name, p_transfer_method, p_upi_account_id, p_proof_path, p_request_key, p_request_hash
  );
  booking_uuid := (result_value->>'booking_id')::uuid;
  perform private.apply_booking_phase4_fields(booking_uuid, p_payload, actor);
  perform private.sync_booking_staff(booking_uuid, p_staff_assignments, actor);
  result_value := result_value || pg_catalog.jsonb_build_object('staff_count', jsonb_array_length(coalesce(p_staff_assignments, '[]'::jsonb)));
  update public.mutation_requests set result = result_value where actor_id = actor
    and operation = 'confirm_booking_with_staff_and_payment_details' and request_key = p_request_key;
  return result_value;
end;
$$;
revoke all on function public.confirm_booking_with_staff_and_payment_details(jsonb, jsonb, numeric, text, uuid, date, time, text, text, text, text, uuid, text, uuid, text) from public, anon;
grant execute on function public.confirm_booking_with_staff_and_payment_details(jsonb, jsonb, numeric, text, uuid, date, time, text, text, text, text, uuid, text, uuid, text) to authenticated;

commit;
