-- Phase 3 schema. Financial posting is intentionally unavailable until the documented business policy gates are resolved.
create sequence private.customer_code_sequence start with 1;
create sequence private.booking_code_sequence start with 1;
create sequence private.transaction_code_sequence start with 1;

create function private.normalize_indian_mobile(p_mobile text)
returns text language plpgsql immutable set search_path = '' as $$
declare digits text;
begin
  digits := pg_catalog.regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g');
  if length(digits) = 12 and left(digits, 2) = '91' then digits := right(digits, 10); end if;
  if digits !~ '^[6-9][0-9]{9}$' then raise exception 'invalid Indian mobile number' using errcode = '22023'; end if;
  return digits;
end;
$$;
revoke all on function private.normalize_indian_mobile(text) from public, anon, authenticated;

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  customer_code text not null unique default ('SLA-C-' || lpad(nextval('private.customer_code_sequence')::text, 6, '0')),
  full_name text not null check (length(btrim(full_name)) between 1 and 120),
  mobile text not null check (length(btrim(mobile)) between 10 and 20),
  normalized_mobile text not null check (normalized_mobile ~ '^[6-9][0-9]{9}$'),
  alternate_mobile text check (alternate_mobile is null or length(btrim(alternate_mobile)) between 10 and 20),
  normalized_alternate_mobile text check (normalized_alternate_mobile is null or normalized_alternate_mobile ~ '^[6-9][0-9]{9}$'),
  address text not null default '' check (length(address) <= 1000),
  notes text not null default '' check (length(notes) <= 2000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  revision integer not null default 1 check (revision > 0)
);
create index customers_name_search_idx on public.customers using gin (to_tsvector('simple', full_name));
create index customers_mobile_search_idx on public.customers (normalized_mobile);
create index customers_code_search_idx on public.customers (customer_code);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  booking_code text not null unique default ('SLA-B-' || lpad(nextval('private.booking_code_sequence')::text, 6, '0')),
  customer_id uuid not null references public.customers(id) on delete restrict,
  booking_type text not null default 'regular' check (booking_type in ('regular', 'outside_vanta')),
  function_type text not null check (length(btrim(function_type)) between 1 and 100),
  default_venue text not null check (length(btrim(default_venue)) between 1 and 240),
  location_url text not null default '' check (length(location_url) <= 2048),
  vehicle_charge numeric(16,2) not null default 0 check (vehicle_charge >= 0),
  additional_charges numeric(16,2) not null default 0 check (additional_charges >= 0),
  discount numeric(16,2) not null default 0 check (discount >= 0),
  pricing_snapshot jsonb not null default '{"status":"not_assessed"}'::jsonb check (jsonb_typeof(pricing_snapshot) = 'object'),
  booking_status text not null default 'draft' check (booking_status in ('draft', 'confirmed', 'in_progress', 'completed', 'cancelled')),
  notes text not null default '' check (length(notes) <= 4000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1 check (revision > 0)
);
create index bookings_customer_date_idx on public.bookings (customer_id, created_at desc);
create index bookings_status_idx on public.bookings (booking_status, updated_at desc);
create index bookings_code_idx on public.bookings (booking_code);

create table public.booking_sessions (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  session_code text not null unique,
  meal_type text not null check (meal_type in ('breakfast', 'lunch', 'evening_snacks', 'dinner', 'other')),
  session_name text not null check (length(btrim(session_name)) between 1 and 80),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  venue_override text not null default '' check (length(venue_override) <= 240),
  expected_plates integer not null default 0 check (expected_plates between 0 and 1000000),
  billable_plates integer not null default 0 check (billable_plates between 0 and 1000000),
  served_plates integer not null default 0 check (served_plates between 0 and 1000000),
  pricing_mode text not null check (pricing_mode in ('per_plate', 'fixed_fee')),
  plate_rate numeric(16,2),
  fixed_fee numeric(16,2),
  menu_pending boolean not null default false,
  session_status text not null default 'scheduled' check (session_status in ('scheduled', 'completed', 'cancelled')),
  tax_snapshot jsonb not null default '{"status":"not_assessed"}'::jsonb check (jsonb_typeof(tax_snapshot) = 'object'),
  pricing_snapshot jsonb not null check (jsonb_typeof(pricing_snapshot) = 'object'),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1 check (revision > 0),
  check (ends_at > starts_at),
  check ((pricing_mode = 'per_plate' and plate_rate is not null and plate_rate >= 0 and fixed_fee is null)
      or (pricing_mode = 'fixed_fee' and fixed_fee is not null and fixed_fee >= 0 and plate_rate is null)),
  check ((session_status = 'completed' and completed_at is not null) or session_status <> 'completed')
);
create index booking_sessions_booking_start_idx on public.booking_sessions (booking_id, starts_at);
create index booking_sessions_start_status_idx on public.booking_sessions (starts_at, session_status);

create table public.booking_menu_items (
  id uuid primary key default gen_random_uuid(),
  booking_session_id uuid not null references public.booking_sessions(id) on delete restrict,
  dish_name text not null check (length(btrim(dish_name)) between 1 and 120),
  food_type text not null check (food_type in ('vegetarian', 'non_vegetarian')),
  category text not null default 'other' check (length(btrim(category)) between 1 and 60),
  notes text not null default '' check (length(notes) <= 500),
  display_order integer not null default 0 check (display_order >= 0),
  created_at timestamptz not null default now()
);
create index booking_menu_session_order_idx on public.booking_menu_items (booking_session_id, display_order);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  account_name text not null unique check (length(btrim(account_name)) between 1 and 100),
  account_type text not null check (account_type in ('cash', 'bank')),
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);
insert into public.accounts(account_name, account_type) values ('Cash', 'cash');

create table public.money_movements (
  id uuid primary key default gen_random_uuid(),
  transaction_code text not null unique default ('SLA-T-' || lpad(nextval('private.transaction_code_sequence')::text, 8, '0')),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  account_id uuid not null references public.accounts(id) on delete restrict,
  movement_type text not null check (movement_type in ('customer_advance', 'customer_payment', 'refund', 'reversal')),
  amount numeric(16,2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash', 'upi', 'bank_transfer', 'other')),
  transaction_date date not null,
  reference_number text not null default '' check (length(reference_number) <= 120),
  notes text not null default '' check (length(notes) <= 1000),
  original_transaction_id uuid references public.money_movements(id) on delete restrict,
  idempotency_key uuid not null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (created_by, idempotency_key),
  check ((movement_type = 'reversal' and original_transaction_id is not null) or movement_type <> 'reversal')
);
create index money_movements_booking_date_idx on public.money_movements (booking_id, transaction_date desc);
create index money_movements_account_date_idx on public.money_movements (account_id, transaction_date desc);

create table public.booking_status_history (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  previous_status text,
  new_status text not null,
  actor_id uuid not null references public.profiles(id) on delete restrict,
  reason text not null default '' check (length(reason) <= 1000),
  created_at timestamptz not null default now()
);
create index booking_status_history_booking_idx on public.booking_status_history (booking_id, created_at desc);

create table public.booking_adjustments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  adjustment_type text not null check (adjustment_type in ('discount', 'additional_charge', 'vehicle_charge', 'cancellation')),
  amount numeric(16,2) not null check (amount >= 0),
  reason text not null check (length(btrim(reason)) between 1 and 1000),
  calculation_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(calculation_snapshot) = 'object'),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index booking_adjustments_booking_idx on public.booking_adjustments (booking_id, created_at desc);

-- Read-only feature gate. Phase 3 posting remains disabled until the owner/accountant decisions are approved.
create table private.financial_posting_gate (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  policy_revision text not null default 'unresolved',
  updated_at timestamptz not null default now()
);
insert into private.financial_posting_gate(singleton, enabled, policy_revision) values (true, false, 'unresolved');
revoke all on private.financial_posting_gate from public, anon, authenticated;

alter table public.mutation_requests add column result jsonb;

alter table public.customers enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_sessions enable row level security;
alter table public.booking_menu_items enable row level security;
alter table public.accounts enable row level security;
alter table public.money_movements enable row level security;
alter table public.booking_status_history enable row level security;
alter table public.booking_adjustments enable row level security;

revoke all on public.customers, public.bookings, public.booking_sessions, public.booking_menu_items,
  public.accounts, public.money_movements, public.booking_status_history, public.booking_adjustments
  from public, anon, authenticated;
grant select on public.customers, public.bookings, public.booking_sessions, public.booking_menu_items,
  public.accounts, public.money_movements, public.booking_status_history, public.booking_adjustments to authenticated;

create policy owner_read_customers on public.customers for select to authenticated using ((select private.active_owner()));
create policy owner_read_bookings on public.bookings for select to authenticated using ((select private.active_owner()));
create policy owner_read_booking_sessions on public.booking_sessions for select to authenticated using ((select private.active_owner()));
create policy owner_read_booking_menu_items on public.booking_menu_items for select to authenticated using ((select private.active_owner()));
create policy owner_read_accounts on public.accounts for select to authenticated using ((select private.active_owner()));
create policy owner_read_money_movements on public.money_movements for select to authenticated using ((select private.active_owner()));
create policy owner_read_booking_status_history on public.booking_status_history for select to authenticated using ((select private.active_owner()));
create policy owner_read_booking_adjustments on public.booking_adjustments for select to authenticated using ((select private.active_owner()));

create function public.search_customers(p_query text default '', p_limit integer default 25, p_offset integer default 0, p_sort text default 'name')
returns table(id uuid, customer_code text, full_name text, mobile text, normalized_mobile text,
  alternate_mobile text, address text, notes text, created_at timestamptz, updated_at timestamptz, revision integer, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
declare term text := lower(btrim(coalesce(p_query, ''))); digits text := pg_catalog.regexp_replace(coalesce(p_query, ''), '[^0-9]', '', 'g');
begin
  if length(digits) = 12 and left(digits, 2) = '91' then digits := right(digits, 10); end if;
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_limit not between 1 and 100 or p_offset < 0 or length(term) > 120 or p_sort not in ('name', 'recent', 'code') then raise exception 'invalid search page' using errcode = '22023'; end if;
  return query select c.id, c.customer_code, c.full_name, c.mobile, c.normalized_mobile, c.alternate_mobile,
    c.address, c.notes, c.created_at, c.updated_at, c.revision, count(*) over()
  from public.customers c
  where c.archived_at is null and (term = '' or position(term in lower(c.full_name)) > 0 or position(term in lower(c.customer_code)) > 0
    or (digits <> '' and (position(digits in c.normalized_mobile) > 0 or position(digits in coalesce(c.normalized_alternate_mobile, '')) > 0)))
  order by case when p_sort = 'recent' then c.created_at end desc nulls last,
    case when p_sort = 'code' then c.customer_code end, lower(c.full_name), c.id limit p_limit offset p_offset;
end;
$$;
revoke all on function public.search_customers(text, integer, integer, text) from public, anon;
grant execute on function public.search_customers(text, integer, integer, text) to authenticated;

create function public.save_customer(
  p_customer_id uuid, p_expected_revision integer, p_full_name text, p_mobile text,
  p_alternate_mobile text, p_address text, p_notes text, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); customer_uuid uuid; existing_result jsonb; mobile_normalized text; alternate_normalized text;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not public.claim_mutation_request(p_request_key, 'save_customer', p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id = actor and operation = 'save_customer' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate request result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  if p_full_name is null or length(btrim(p_full_name)) not between 1 and 120 or length(coalesce(p_address, '')) > 1000 or length(coalesce(p_notes, '')) > 2000 then
    raise exception 'invalid customer details' using errcode = '22023';
  end if;
  mobile_normalized := private.normalize_indian_mobile(p_mobile);
  alternate_normalized := case when nullif(btrim(coalesce(p_alternate_mobile, '')), '') is null then null else private.normalize_indian_mobile(p_alternate_mobile) end;
  if p_customer_id is null then
    insert into public.customers(full_name, mobile, normalized_mobile, alternate_mobile, normalized_alternate_mobile, address, notes, created_by)
    values (btrim(p_full_name), btrim(p_mobile), mobile_normalized, nullif(btrim(coalesce(p_alternate_mobile, '')), ''), alternate_normalized, coalesce(p_address, ''), coalesce(p_notes, ''), actor)
    returning id into customer_uuid;
  else
    update public.customers set full_name = btrim(p_full_name), mobile = btrim(p_mobile), normalized_mobile = mobile_normalized,
      alternate_mobile = nullif(btrim(coalesce(p_alternate_mobile, '')), ''), normalized_alternate_mobile = alternate_normalized,
      address = coalesce(p_address, ''), notes = coalesce(p_notes, ''), revision = revision + 1, updated_at = now()
    where id = p_customer_id and archived_at is null and revision = p_expected_revision returning id into customer_uuid;
    if customer_uuid is null then raise exception 'customer changed or is unavailable' using errcode = '40001'; end if;
  end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id)
  values (actor, case when p_customer_id is null then 'customer.created' else 'customer.updated' end, 'customer', customer_uuid::text);
  existing_result := jsonb_build_object('customer_id', customer_uuid);
  update public.mutation_requests set result = existing_result where actor_id = actor and operation = 'save_customer' and request_key = p_request_key;
  return existing_result;
end;
$$;
revoke all on function public.save_customer(uuid, integer, text, text, text, text, text, uuid, text) from public, anon;
grant execute on function public.save_customer(uuid, integer, text, text, text, text, text, uuid, text) to authenticated;

create function public.archive_customer(p_customer_id uuid, p_expected_revision integer, p_request_key uuid, p_request_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); already_archived boolean; existing_result jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not public.claim_mutation_request(p_request_key, 'archive_customer', p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id = actor and operation = 'archive_customer' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate request result missing' using errcode = '23505'; end if;
    return true;
  end if;
  if exists (select 1 from public.bookings where customer_id = p_customer_id and booking_status not in ('cancelled', 'completed')) then
    raise exception 'customer has active bookings' using errcode = '23503';
  end if;
  update public.customers set archived_at = now(), updated_at = now(), revision = revision + 1
    where id = p_customer_id and archived_at is null and revision = p_expected_revision returning true into already_archived;
  if not coalesce(already_archived, false) then raise exception 'customer changed or is unavailable' using errcode = '40001'; end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id) values (actor, 'customer.archived', 'customer', p_customer_id::text);
  update public.mutation_requests set result = jsonb_build_object('archived', true) where actor_id = actor and operation = 'archive_customer' and request_key = p_request_key;
  return true;
end;
$$;
revoke all on function public.archive_customer(uuid, integer, uuid, text) from public, anon;
grant execute on function public.archive_customer(uuid, integer, uuid, text) to authenticated;

create function public.save_booking_draft(p_payload jsonb, p_request_key uuid, p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); booking_uuid uuid; customer_uuid uuid; booking_revision integer; existing_result jsonb;
  booking_code_value text; session_json jsonb; menu_json jsonb; session_uuid uuid; session_position integer := 0;
  session_start timestamptz; session_end timestamptz; pricing text; rate numeric(16,2); fee numeric(16,2);
  session_subtotal numeric(16,2); food_subtotal numeric(16,2) := 0; vehicle_value numeric(16,2);
  additional_value numeric(16,2); discount_value numeric(16,2); pretax_total numeric(16,2);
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

  booking_uuid := nullif(p_payload->>'bookingId', '')::uuid;
  if booking_uuid is null then
    insert into public.bookings(customer_id, booking_type, function_type, default_venue, location_url, vehicle_charge,
      additional_charges, discount, pricing_snapshot, notes, created_by)
    values (customer_uuid, coalesce(p_payload#>>'{booking,bookingType}', 'regular'), btrim(p_payload#>>'{booking,functionType}'),
      btrim(p_payload#>>'{booking,defaultVenue}'), coalesce(p_payload#>>'{booking,locationUrl}', ''),
      coalesce(nullif(p_payload#>>'{booking,vehicleCharge}', '')::numeric, 0),
      coalesce(nullif(p_payload#>>'{booking,additionalCharges}', '')::numeric, 0),
      coalesce(nullif(p_payload#>>'{booking,discount}', '')::numeric, 0), '{"status":"pre_tax_estimate","tax_status":"not_assessed"}'::jsonb,
      coalesce(p_payload#>>'{booking,notes}', ''), actor)
    returning id, booking_code, revision into booking_uuid, booking_code_value, booking_revision;
    insert into public.booking_status_history(booking_id, previous_status, new_status, actor_id) values (booking_uuid, null, 'draft', actor);
  else
    booking_revision := nullif(p_payload->>'revision', '')::integer;
    update public.bookings set customer_id = customer_uuid, booking_type = coalesce(p_payload#>>'{booking,bookingType}', 'regular'),
      function_type = btrim(p_payload#>>'{booking,functionType}'), default_venue = btrim(p_payload#>>'{booking,defaultVenue}'),
      location_url = coalesce(p_payload#>>'{booking,locationUrl}', ''), vehicle_charge = coalesce(nullif(p_payload#>>'{booking,vehicleCharge}', '')::numeric, 0),
      additional_charges = coalesce(nullif(p_payload#>>'{booking,additionalCharges}', '')::numeric, 0),
      discount = coalesce(nullif(p_payload#>>'{booking,discount}', '')::numeric, 0),
      pricing_snapshot = '{"status":"pre_tax_estimate","tax_status":"not_assessed"}'::jsonb, notes = coalesce(p_payload#>>'{booking,notes}', ''),
      revision = revision + 1, updated_at = now()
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
    session_subtotal := case when pricing = 'per_plate'
      then rate * coalesce((session_json->>'billablePlates')::integer, 0)
      else fee end;
    food_subtotal := food_subtotal + session_subtotal;
    session_start := (session_json->>'startsAt')::timestamptz;
    session_end := (session_json->>'endsAt')::timestamptz;
    if session_end <= session_start then raise exception 'session end must be after start' using errcode = '22023'; end if;
    insert into public.booking_sessions(booking_id, session_code, meal_type, session_name, starts_at, ends_at, venue_override,
      expected_plates, billable_plates, served_plates, pricing_mode, plate_rate, fixed_fee, menu_pending,
      pricing_snapshot, tax_snapshot)
    values (booking_uuid, booking_code_value || '-S' || lpad(session_position::text, 2, '0'), session_json->>'mealType',
      btrim(session_json->>'sessionName'), session_start, session_end, coalesce(session_json->>'venueOverride', ''),
      coalesce((session_json->>'expectedPlates')::integer, 0), coalesce((session_json->>'billablePlates')::integer, 0),
      coalesce((session_json->>'servedPlates')::integer, 0), pricing, rate, fee,
      coalesce((session_json->>'menuPending')::boolean, false),
      jsonb_build_object('status', 'pre_tax_estimate', 'tax_status', 'not_assessed', 'pricing_mode', pricing,
        'billable_plates', coalesce((session_json->>'billablePlates')::integer, 0), 'plate_rate', rate, 'fixed_fee', fee,
        'line_total', case when pricing = 'per_plate' then rate * coalesce((session_json->>'billablePlates')::integer, 0) else fee end),
      '{"status":"not_assessed"}'::jsonb)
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
  select vehicle_charge, additional_charges, discount
    into vehicle_value, additional_value, discount_value
    from public.bookings where id = booking_uuid;
  pretax_total := food_subtotal + vehicle_value + additional_value - discount_value;
  if pretax_total < 0 then raise exception 'discount exceeds the pre-tax booking amount' using errcode = '22023'; end if;
  update public.bookings set pricing_snapshot = jsonb_build_object(
    'status', 'pre_tax_estimate', 'tax_status', 'not_assessed',
    'food_subtotal', food_subtotal, 'vehicle_charge', vehicle_value,
    'additional_charges', additional_value, 'discount', discount_value,
    'grand_total_pre_tax', pretax_total
  ) where id = booking_uuid;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id)
    values (actor, 'booking.draft_saved', 'booking', booking_uuid::text);
  existing_result := jsonb_build_object('booking_id', booking_uuid, 'booking_code', booking_code_value, 'revision', booking_revision, 'status', 'draft', 'conflicts', conflict_rows);
  update public.mutation_requests set result = existing_result where actor_id = actor and operation = 'save_booking_draft' and request_key = p_request_key;
  return existing_result;
end;
$$;
revoke all on function public.save_booking_draft(jsonb, uuid, text) from public, anon;
grant execute on function public.save_booking_draft(jsonb, uuid, text) to authenticated;

-- Draft rows may be edited through save_booking_draft only. Posted movements and status history are append-only.
create function private.reject_immutable_financial_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'posted financial history is immutable' using errcode = '55000';
end;
$$;
revoke all on function private.reject_immutable_financial_change() from public, anon, authenticated;
create trigger money_movements_immutable before update or delete on public.money_movements
  for each row execute function private.reject_immutable_financial_change();
create trigger booking_status_history_immutable before update or delete on public.booking_status_history
  for each row execute function private.reject_immutable_financial_change();
create trigger booking_adjustments_immutable before update or delete on public.booking_adjustments
  for each row execute function private.reject_immutable_financial_change();

insert into public.app_schema_versions(version) values ('20261226001100');
