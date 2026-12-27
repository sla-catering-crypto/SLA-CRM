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

commit;
