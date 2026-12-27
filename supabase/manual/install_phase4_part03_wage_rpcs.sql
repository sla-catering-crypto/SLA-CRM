begin;

do $$
begin
  if to_regclass('public.booking_staff') is null
     or to_regclass('public.expenses') is null
     or to_regprocedure('public.save_booking_with_staff_draft(jsonb,jsonb,uuid,text)') is null
     or to_regprocedure('public.confirm_booking_with_staff_and_payment_details(jsonb,jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') is null
     or exists (select 1 from public.app_schema_versions where version = '20261226001400') then
    raise exception 'Phase 4 parts 1 and 2 are missing or the Phase 4 marker is already installed';
  end if;
end;
$$;

create function public.confirm_staff_wage_incurred(p_assignment_id uuid, p_work_confirmed boolean, p_reason text, p_request_key uuid, p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); assignment_row public.booking_staff%rowtype; expense_uuid uuid; existing_result jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not private.phase4_transactions_enabled() then raise exception 'Phase 4 financial posting is blocked until Phase 3.14 verification passes' using errcode = '55000'; end if;
  if not p_work_confirmed or length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'confirm the work or wage obligation and enter a reason' using errcode = '22023';
  end if;
  if not public.claim_mutation_request(p_request_key, 'confirm_staff_wage_incurred', p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id = actor
      and operation = 'confirm_staff_wage_incurred' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate wage confirmation result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  select * into assignment_row from public.booking_staff where id = p_assignment_id for update;
  if not found or assignment_row.assignment_status = 'cancelled' then raise exception 'staff assignment is unavailable' using errcode = 'P0002'; end if;
  select id into expense_uuid from public.expenses where source_type = 'booking_staff' and source_id = p_assignment_id and status = 'incurred';
  if expense_uuid is null then
    insert into public.expenses(booking_id, source_type, source_id, category, incurred_date, amount, notes, created_by, updated_by)
    values (assignment_row.booking_id, 'booking_staff', assignment_row.id, 'staff_wage', assignment_row.work_date,
      assignment_row.agreed_salary, btrim(p_reason), actor, actor) returning id into expense_uuid;
  end if;
  update public.booking_staff set assignment_status = 'work_confirmed', updated_by = actor, updated_at = now(), revision = revision + 1
    where id = assignment_row.id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, 'staff_wage.incurred', 'booking_staff', assignment_row.id::text,
      pg_catalog.jsonb_build_object('expense_id', expense_uuid, 'amount', assignment_row.agreed_salary, 'work_date', assignment_row.work_date, 'reason', btrim(p_reason)));
  existing_result := pg_catalog.jsonb_build_object('assignment_id', assignment_row.id, 'booking_id', assignment_row.booking_id, 'expense_id', expense_uuid, 'amount', assignment_row.agreed_salary::text);
  update public.mutation_requests set result = existing_result where actor_id = actor and operation = 'confirm_staff_wage_incurred' and request_key = p_request_key;
  return existing_result;
end;
$$;
revoke all on function public.confirm_staff_wage_incurred(uuid, boolean, text, uuid, text) from public, anon;
grant execute on function public.confirm_staff_wage_incurred(uuid, boolean, text, uuid, text) to authenticated;

create function public.adjust_staff_wage(p_assignment_id uuid, p_new_salary numeric, p_reason text, p_request_key uuid, p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); assignment_row public.booking_staff%rowtype; expense_row public.expenses%rowtype; paid_value numeric(16,2); existing_result jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not private.phase4_transactions_enabled() then raise exception 'Phase 4 financial posting is blocked until Phase 3.14 verification passes' using errcode = '55000'; end if;
  if p_new_salary is null or p_new_salary <= 0 or p_new_salary <> round(p_new_salary, 2)
     or length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'salary adjustment and reason are required' using errcode = '22023';
  end if;
  if not public.claim_mutation_request(p_request_key, 'adjust_staff_wage', p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id = actor and operation = 'adjust_staff_wage' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate wage adjustment result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  select * into assignment_row from public.booking_staff where id = p_assignment_id for update;
  if not found or assignment_row.assignment_status <> 'work_confirmed' then raise exception 'only an incurred staff wage can be adjusted' using errcode = '55000'; end if;
  select * into expense_row from public.expenses where source_type = 'booking_staff' and source_id = p_assignment_id and status = 'incurred' for update;
  if not found then raise exception 'incurred staff expense is missing' using errcode = '55000'; end if;
  select coalesce(sum(case when movement.movement_type = 'staff_salary_payment' then movement.amount
    when movement.movement_type = 'reversal' and original.movement_type = 'staff_salary_payment' then -movement.amount else 0 end), 0)::numeric(16,2)
    into paid_value from public.money_movements movement left join public.money_movements original on original.id = movement.original_transaction_id
    where movement.expense_id = expense_row.id;
  if p_new_salary < paid_value then raise exception 'salary adjustment is below net payments; reverse the excess payment first' using errcode = '22023'; end if;
  if p_new_salary = assignment_row.agreed_salary then raise exception 'new salary must differ from the current amount' using errcode = '22023'; end if;
  insert into public.expense_adjustments(expense_id, amount_before, amount_after, reason, changed_by)
    values (expense_row.id, expense_row.amount, p_new_salary, btrim(p_reason), actor);
  update public.expenses set amount = p_new_salary, updated_by = actor, updated_at = now() where id = expense_row.id;
  update public.booking_staff set agreed_salary = p_new_salary, updated_by = actor, updated_at = now(), revision = revision + 1 where id = p_assignment_id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, 'staff_wage.adjusted', 'booking_staff', p_assignment_id::text,
      pg_catalog.jsonb_build_object('old_amount', assignment_row.agreed_salary, 'new_amount', p_new_salary, 'paid_amount', paid_value, 'reason', btrim(p_reason)));
  existing_result := pg_catalog.jsonb_build_object('assignment_id', p_assignment_id, 'expense_id', expense_row.id, 'amount', p_new_salary::text, 'paid', paid_value::text);
  update public.mutation_requests set result = existing_result where actor_id = actor and operation = 'adjust_staff_wage' and request_key = p_request_key;
  return existing_result;
end;
$$;
revoke all on function public.adjust_staff_wage(uuid, numeric, text, uuid, text) from public, anon;
grant execute on function public.adjust_staff_wage(uuid, numeric, text, uuid, text) to authenticated;

create function public.record_staff_salary_payment(
  p_assignment_id uuid, p_amount numeric, p_payment_method text, p_account_id uuid, p_transaction_date date,
  p_transaction_time time, p_reference text, p_transfer_method text, p_recipient_upi_id text,
  p_recipient_details text, p_proof_path text, p_notes text, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); assignment_row public.booking_staff%rowtype; expense_row public.expenses%rowtype;
        account_kind text; paid_value numeric(16,2); movement_uuid uuid; transaction_code_value text; existing_result jsonb;
        normalized_reference text := lower(btrim(coalesce(p_reference, ''))); upi_value text := lower(btrim(coalesce(p_recipient_upi_id, '')));
        policy_status jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not private.phase4_transactions_enabled() then raise exception 'Phase 4 financial posting is blocked until Phase 3.14 verification passes' using errcode = '55000'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2)
     or p_account_id is null or p_transaction_date is null or p_transaction_time is null
     or p_payment_method is null or p_payment_method not in ('cash', 'upi', 'bank_transfer') or length(coalesce(p_reference, '')) > 120
     or length(coalesce(p_recipient_details, '')) > 500 or length(coalesce(p_notes, '')) > 1000 then
    raise exception 'salary payment details are invalid' using errcode = '22023';
  end if;
  if p_payment_method = 'cash' and (coalesce(p_transfer_method, '') <> '' or upi_value <> '') then
    raise exception 'cash payment cannot include transfer details' using errcode = '22023';
  elsif p_payment_method = 'upi' and (normalized_reference = '' or coalesce(p_transfer_method, '') <> ''
       or (upi_value <> '' and upi_value !~ '^[a-z0-9._-]{2,128}@[a-z0-9.-]{2,128}$')) then
    raise exception 'UPI salary payment needs a reference and valid optional recipient UPI ID' using errcode = '22023';
  elsif p_payment_method = 'bank_transfer' and (normalized_reference = '' or p_transfer_method is null
       or p_transfer_method not in ('neft', 'rtgs', 'imps', 'internal_bank_transfer', 'other') or upi_value <> '') then
    raise exception 'bank transfer salary payment needs a transfer reference and method' using errcode = '22023';
  end if;
  if coalesce(p_proof_path, '') <> '' and (p_proof_path not like auth.uid()::text || '/proofs/%' or not exists (
      select 1 from storage.objects object where object.bucket_id = 'payment-artifacts' and object.name = p_proof_path)) then
    raise exception 'payment proof upload is unavailable or belongs to a different account' using errcode = '22023';
  end if;
  if not public.claim_mutation_request(p_request_key, 'record_staff_salary_payment', p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id = actor and operation = 'record_staff_salary_payment' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate salary payment result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  select * into assignment_row from public.booking_staff where id = p_assignment_id and assignment_status = 'work_confirmed' for update;
  if not found then raise exception 'staff wage must be incurred before payment' using errcode = '55000'; end if;
  select * into expense_row from public.expenses where source_type = 'booking_staff' and source_id = p_assignment_id and status = 'incurred' for update;
  if not found then raise exception 'incurred staff expense is missing' using errcode = '55000'; end if;
  select account_type into account_kind from public.accounts where id = p_account_id and active for update;
  if account_kind is null or (p_payment_method = 'cash' and account_kind <> 'cash') or
     (p_payment_method in ('upi', 'bank_transfer') and account_kind <> 'bank') then
    raise exception 'payment method must use its actual active paying account' using errcode = '22023';
  end if;
  select coalesce(sum(case when movement.movement_type = 'staff_salary_payment' then movement.amount
    when movement.movement_type = 'reversal' and original.movement_type = 'staff_salary_payment' then -movement.amount else 0 end), 0)::numeric(16,2)
    into paid_value from public.money_movements movement left join public.money_movements original on original.id = movement.original_transaction_id
    where movement.expense_id = expense_row.id;
  if p_amount > assignment_row.agreed_salary - paid_value then raise exception 'salary payment exceeds the remaining wage balance' using errcode = '22023'; end if;
  if p_payment_method in ('upi', 'bank_transfer') then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('payment-reference:' || normalized_reference, 0));
    if exists (select 1 from public.money_movements movement where movement.movement_type in ('customer_advance', 'customer_payment', 'staff_salary_payment')
       and lower(btrim(movement.reference_number)) = normalized_reference) then
      raise exception 'duplicate transaction reference; check existing payments before recording salary' using errcode = '23505';
    end if;
  end if;
  policy_status := public.get_business_policy_status();
  if not exists (
    select 1 from jsonb_array_elements_text(coalesce(policy_status->'allowed_payment_methods', '[]'::jsonb)) as methods(method_name)
    where methods.method_name = p_payment_method
  ) then raise exception 'payment method is not enabled by the active business policy' using errcode = '22023'; end if;
  insert into public.money_movements(booking_id, account_id, movement_type, amount, payment_method, transaction_date,
    reference_number, notes, idempotency_key, created_by, expense_id)
  values (assignment_row.booking_id, p_account_id, 'staff_salary_payment', p_amount, p_payment_method, p_transaction_date,
    btrim(coalesce(p_reference, '')), btrim(coalesce(p_notes, '')), p_request_key, actor, expense_row.id)
  returning id, transaction_code into movement_uuid, transaction_code_value;
  insert into public.staff_salary_payment_details(money_movement_id, transaction_time, recipient_upi_id,
    recipient_details, transfer_method, proof_path, notes, created_by)
  values (movement_uuid, p_transaction_time, upi_value, btrim(coalesce(p_recipient_details, '')),
    nullif(p_transfer_method, ''), coalesce(p_proof_path, ''), btrim(coalesce(p_notes, '')), actor);
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, 'staff_salary.payment_recorded', 'money_movement', movement_uuid::text,
      pg_catalog.jsonb_build_object('assignment_id', assignment_row.id, 'expense_id', expense_row.id, 'amount', p_amount,
        'account_id', p_account_id, 'method', p_payment_method));
  existing_result := pg_catalog.jsonb_build_object('movement_id', movement_uuid, 'transaction_code', transaction_code_value,
    'assignment_id', assignment_row.id, 'paid_total', (paid_value + p_amount)::text,
    'pending', (assignment_row.agreed_salary - paid_value - p_amount)::text);
  update public.mutation_requests set result = existing_result where actor_id = actor and operation = 'record_staff_salary_payment' and request_key = p_request_key;
  return existing_result;
end;
$$;
revoke all on function public.record_staff_salary_payment(uuid, numeric, text, uuid, date, time, text, text, text, text, text, text, uuid, text) from public, anon;
grant execute on function public.record_staff_salary_payment(uuid, numeric, text, uuid, date, time, text, text, text, text, text, text, uuid, text) to authenticated;

create function public.reverse_staff_salary_payment(p_movement_id uuid, p_reason text, p_request_key uuid, p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); original_row public.money_movements%rowtype; reversal_uuid uuid; existing_result jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not private.phase4_transactions_enabled() then raise exception 'Phase 4 financial posting is blocked until Phase 3.14 verification passes' using errcode = '55000'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reversal reason is required' using errcode = '22023'; end if;
  if not public.claim_mutation_request(p_request_key, 'reverse_staff_salary_payment', p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id = actor and operation = 'reverse_staff_salary_payment' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate salary reversal result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  select * into original_row from public.money_movements where id = p_movement_id and movement_type = 'staff_salary_payment' for update;
  if not found then raise exception 'salary payment was not found' using errcode = 'P0002'; end if;
  perform 1 from public.accounts where id = original_row.account_id for update;
  if exists (select 1 from public.money_movements where movement_type = 'reversal' and original_transaction_id = original_row.id) then
    raise exception 'salary payment was already reversed' using errcode = '23505';
  end if;
  insert into public.money_movements(booking_id, account_id, movement_type, amount, payment_method, transaction_date,
    reference_number, notes, original_transaction_id, idempotency_key, created_by, expense_id)
  values (original_row.booking_id, original_row.account_id, 'reversal', original_row.amount, original_row.payment_method,
    current_date, '', 'Salary payment reversal: ' || btrim(p_reason), original_row.id, p_request_key, actor, original_row.expense_id)
  returning id into reversal_uuid;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, 'staff_salary.payment_reversed', 'money_movement', reversal_uuid::text,
      pg_catalog.jsonb_build_object('original_movement_id', original_row.id, 'expense_id', original_row.expense_id,
        'amount', original_row.amount, 'reason', btrim(p_reason)));
  existing_result := pg_catalog.jsonb_build_object('movement_id', reversal_uuid, 'original_movement_id', original_row.id, 'amount', original_row.amount::text);
  update public.mutation_requests set result = existing_result where actor_id = actor and operation = 'reverse_staff_salary_payment' and request_key = p_request_key;
  return existing_result;
end;
$$;
revoke all on function public.reverse_staff_salary_payment(uuid, text, uuid, text) from public, anon;
grant execute on function public.reverse_staff_salary_payment(uuid, text, uuid, text) to authenticated;

create or replace function private.payment_account_balance(p_account_id uuid)
returns numeric(16,2) language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case
    when movement.movement_type in ('opening_balance', 'customer_advance', 'customer_payment') then movement.amount
    when movement.movement_type = 'staff_salary_payment' then -movement.amount
    when movement.movement_type = 'refund' then -movement.amount
    when movement.movement_type = 'reversal' and original.movement_type in ('opening_balance', 'customer_advance', 'customer_payment') then -movement.amount
    when movement.movement_type = 'reversal' and original.movement_type in ('refund', 'staff_salary_payment') then movement.amount
    else 0 end), 0)::numeric(16,2)
  from public.money_movements movement
  left join public.money_movements original on original.id = movement.original_transaction_id
  where movement.account_id = p_account_id
$$;
revoke all on function private.payment_account_balance(uuid) from public, anon, authenticated;

create function private.reject_duplicate_financial_reference()
returns trigger language plpgsql security definer set search_path = '' as $$
declare normalized_reference text := lower(btrim(coalesce(new.reference_number, '')));
begin
  if new.payment_method in ('upi', 'bank_transfer') and normalized_reference <> ''
     and new.movement_type in ('customer_advance', 'customer_payment', 'staff_salary_payment') then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('payment-reference:' || normalized_reference, 0));
    if exists (select 1 from public.money_movements movement
      where movement.id is distinct from new.id
        and movement.movement_type in ('customer_advance', 'customer_payment', 'staff_salary_payment')
        and lower(btrim(movement.reference_number)) = normalized_reference) then
      raise exception 'duplicate transaction reference; check existing payments before posting' using errcode = '23505';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.reject_duplicate_financial_reference() from public, anon, authenticated;
create trigger money_movements_no_duplicate_reference before insert on public.money_movements
  for each row execute function private.reject_duplicate_financial_reference();

create function private.guard_outside_vanta_booking_mutation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.booking_type = 'outside_vanta' and new.booking_status is distinct from old.booking_status
     and not private.phase4_transactions_enabled() then
    raise exception 'Outside Vanta status changes are blocked until Phase 3.14 and Phase 4 verification passes' using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_outside_vanta_booking_mutation() from public, anon, authenticated;
create trigger bookings_outside_vanta_mutation_gate before update of booking_status on public.bookings
  for each row execute function private.guard_outside_vanta_booking_mutation();

create function private.guard_outside_vanta_session_mutation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.session_status is distinct from old.session_status and not private.phase4_transactions_enabled()
     and exists (select 1 from public.bookings where id = new.booking_id and booking_type = 'outside_vanta') then
    raise exception 'Outside Vanta session changes are blocked until Phase 3.14 and Phase 4 verification passes' using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_outside_vanta_session_mutation() from public, anon, authenticated;
create trigger booking_sessions_outside_vanta_mutation_gate before update of session_status on public.booking_sessions
  for each row execute function private.guard_outside_vanta_session_mutation();

create function private.guard_outside_vanta_movement()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.booking_id is not null and not private.phase4_transactions_enabled()
     and exists (select 1 from public.bookings where id = new.booking_id and booking_type = 'outside_vanta') then
    raise exception 'Outside Vanta financial movements are blocked until Phase 3.14 and Phase 4 verification passes' using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_outside_vanta_movement() from public, anon, authenticated;
create trigger money_movements_outside_vanta_gate before insert on public.money_movements
  for each row execute function private.guard_outside_vanta_movement();

drop policy if exists payment_artifacts_owner_delete on storage.objects;
create policy payment_artifacts_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'payment-artifacts' and (select private.active_owner())
    and (storage.foldername(name))[1] = auth.uid()::text
    and not exists(select 1 from public.upi_payment_accounts upi where upi.qr_image_path = name)
    and not exists(select 1 from public.money_movement_payment_details detail where detail.proof_path = name)
    and not exists(select 1 from public.staff_salary_payment_details detail where detail.proof_path = name));

create trigger staff_salary_payment_details_immutable before update or delete on public.staff_salary_payment_details
  for each row execute function private.reject_immutable_financial_change();
create trigger expense_adjustments_immutable before update or delete on public.expense_adjustments
  for each row execute function private.reject_immutable_financial_change();

insert into public.app_schema_versions(version) values ('20261226001400');
commit;
