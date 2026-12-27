-- Phase 4: Outside Vanta staff assignments and wage settlements.
-- Depends on the repaired Phase 3.14 schema. Posting remains disabled by default.
begin;

do $$
begin
  if to_regclass('public.app_schema_versions') is null
     or to_regclass('public.bookings') is null
     or to_regclass('public.booking_sessions') is null
     or to_regclass('public.money_movements') is null
     or to_regclass('public.mutation_requests') is null
     or to_regclass('public.audit_logs') is null
     or to_regprocedure('public.get_business_policy_status()') is null
     or to_regprocedure('public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') is null
     or to_regprocedure('private.active_owner(boolean)') is null then
    raise exception 'Phase 3.14 prerequisites are missing; repair and verify Phase 3 before installing Phase 4';
  end if;
  if exists (select 1 from public.app_schema_versions where version = '20261226001400') then
    raise exception 'Phase 4 migration marker already exists; verify installed objects instead of rerunning';
  end if;
end;
$$;

create sequence private.expense_code_sequence start with 1;

alter table public.bookings
  add column cooking_location text not null default '' check (length(cooking_location) <= 240),
  add column ingredients_supplied_by text not null default 'customer'
    check (ingredients_supplied_by in ('customer', 'sla', 'both')),
  add column special_instructions text not null default '' check (length(special_instructions) <= 4000);

alter table public.booking_sessions add column client_reference uuid;
create unique index booking_sessions_booking_client_reference_uq
  on public.booking_sessions(booking_id, client_reference) where client_reference is not null;
alter table public.booking_sessions add constraint booking_sessions_id_booking_uq unique (id, booking_id);

create table public.booking_staff (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  worker_name text not null check (length(btrim(worker_name)) between 1 and 120),
  mobile_number text check (mobile_number is null or (length(btrim(mobile_number)) between 10 and 20
    and pg_catalog.regexp_replace(mobile_number, '[^0-9]', '', 'g') ~ '^(91)?[6-9][0-9]{9}$')),
  worker_role text not null check (length(btrim(worker_role)) between 1 and 80),
  work_date date not null,
  agreed_salary numeric(16,2) not null check (agreed_salary > 0),
  notes text not null default '' check (length(notes) <= 1000),
  assignment_status text not null default 'planned' check (assignment_status in ('planned', 'work_confirmed', 'cancelled')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1 check (revision > 0),
  worker_identity_key text generated always as (
    case when nullif(pg_catalog.regexp_replace(coalesce(mobile_number, ''), '[^0-9]', '', 'g'), '') is not null
      then case
        when length(pg_catalog.regexp_replace(mobile_number, '[^0-9]', '', 'g')) = 12
          and left(pg_catalog.regexp_replace(mobile_number, '[^0-9]', '', 'g'), 2) = '91'
          then right(pg_catalog.regexp_replace(mobile_number, '[^0-9]', '', 'g'), 10)
        else pg_catalog.regexp_replace(mobile_number, '[^0-9]', '', 'g')
      end
      else pg_catalog.lower(pg_catalog.btrim(worker_name)) end
  ) stored,
  unique (id, booking_id),
  unique (booking_id, work_date, worker_identity_key)
);
create index booking_staff_booking_date_idx on public.booking_staff(booking_id, work_date, worker_name);
create index booking_staff_status_date_idx on public.booking_staff(assignment_status, work_date);

create table public.booking_staff_sessions (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null,
  staff_assignment_id uuid not null,
  booking_session_id uuid not null,
  created_at timestamptz not null default now(),
  created_by uuid not null references public.profiles(id) on delete restrict,
  constraint booking_staff_sessions_assignment_booking_fk
    foreign key (staff_assignment_id, booking_id) references public.booking_staff(id, booking_id) on delete restrict,
  constraint booking_staff_sessions_session_booking_fk
    foreign key (booking_session_id, booking_id) references public.booking_sessions(id, booking_id) on delete restrict,
  unique (staff_assignment_id, booking_session_id)
);
create index booking_staff_sessions_session_idx on public.booking_staff_sessions(booking_session_id);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  expense_code text not null unique default ('SLA-E-' || lpad(nextval('private.expense_code_sequence')::text, 8, '0')),
  booking_id uuid references public.bookings(id) on delete restrict,
  source_type text not null check (source_type in ('booking_staff', 'manual', 'supplier_purchase')),
  source_id uuid not null,
  category text not null check (length(btrim(category)) between 1 and 80),
  incurred_date date not null,
  amount numeric(16,2) not null check (amount > 0),
  notes text not null default '' check (length(notes) <= 2000),
  status text not null default 'incurred' check (status in ('incurred', 'reversed')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (source_type <> 'booking_staff' or booking_id is not null)
);
create unique index expenses_one_active_staff_wage_uq
  on public.expenses(source_id) where source_type = 'booking_staff' and status = 'incurred';
create index expenses_booking_date_idx on public.expenses(booking_id, incurred_date desc) where status = 'incurred';
create index expenses_date_category_idx on public.expenses(incurred_date, category) where status = 'incurred';

create table public.expense_adjustments (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete restrict,
  amount_before numeric(16,2) not null check (amount_before > 0),
  amount_after numeric(16,2) not null check (amount_after > 0),
  reason text not null check (length(btrim(reason)) between 3 and 1000),
  changed_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (amount_before <> amount_after)
);

alter table public.money_movements add column expense_id uuid references public.expenses(id) on delete restrict;
alter table public.money_movements drop constraint if exists money_movements_movement_type_check;
alter table public.money_movements add constraint money_movements_movement_type_check check (movement_type in (
  'customer_advance', 'customer_payment', 'refund', 'reversal', 'opening_balance', 'staff_salary_payment'
));
alter table public.money_movements add constraint money_movements_staff_expense_check
  check (movement_type <> 'staff_salary_payment' or expense_id is not null);
create index money_movements_expense_date_idx on public.money_movements(expense_id, transaction_date desc) where expense_id is not null;

create table public.staff_salary_payment_details (
  money_movement_id uuid primary key references public.money_movements(id) on delete restrict,
  transaction_time time not null,
  recipient_upi_id text not null default '' check (length(recipient_upi_id) <= 255),
  recipient_details text not null default '' check (length(recipient_details) <= 500),
  transfer_method text check (transfer_method is null or transfer_method in ('neft', 'rtgs', 'imps', 'internal_bank_transfer', 'other')),
  proof_path text not null default '' check (length(proof_path) <= 500),
  notes text not null default '' check (length(notes) <= 1000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (recipient_upi_id = '' or recipient_upi_id ~* '^[a-z0-9._-]{2,128}@[a-z0-9.-]{2,128}$')
);

alter table public.booking_staff enable row level security;
alter table public.booking_staff_sessions enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_adjustments enable row level security;
alter table public.staff_salary_payment_details enable row level security;
revoke all on public.booking_staff, public.booking_staff_sessions, public.expenses,
  public.expense_adjustments, public.staff_salary_payment_details from public, anon, authenticated;
grant select on public.booking_staff, public.booking_staff_sessions, public.expenses,
  public.expense_adjustments, public.staff_salary_payment_details to authenticated;
create policy owner_read_booking_staff on public.booking_staff for select to authenticated
  using ((select private.active_owner()));
create policy owner_read_booking_staff_sessions on public.booking_staff_sessions for select to authenticated
  using ((select private.active_owner()));
create policy owner_read_expenses on public.expenses for select to authenticated
  using ((select private.active_owner()));
create policy owner_read_expense_adjustments on public.expense_adjustments for select to authenticated
  using ((select private.active_owner()));
create policy owner_read_staff_salary_payment_details on public.staff_salary_payment_details for select to authenticated
  using ((select private.active_owner()));

create table private.feature_gates (
  gate_name text primary key,
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete restrict
);
revoke all on private.feature_gates from public, anon, authenticated;
insert into private.feature_gates(gate_name, enabled) values ('phase4_financial_posting', false);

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
