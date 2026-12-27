-- Phase 5 financial foundation. The private Phase 5 gate defaults closed.
-- This migration preserves existing bookings, expenses and money movements.
begin;

do $$
begin
  if to_regclass('public.app_schema_versions') is null
     or to_regclass('public.accounts') is null
     or to_regclass('public.money_movements') is null
     or to_regclass('public.expenses') is null
     or to_regclass('public.booking_sessions') is null
     or to_regclass('public.booking_staff') is null
     or to_regclass('public.booking_staff_sessions') is null
     or to_regclass('public.staff_salary_payment_details') is null
     or to_regclass('public.business_policy_versions') is null
     or to_regclass('public.upi_payment_accounts') is null
     or to_regclass('public.money_movement_payment_details') is null
     or to_regclass('public.audit_logs') is null
     or to_regclass('public.mutation_requests') is null
     or to_regclass('private.feature_gates') is null
     or to_regclass('private.expense_code_sequence') is null
     or to_regclass('private.transaction_code_sequence') is null
     or to_regprocedure('private.active_owner(boolean)') is null
     or to_regprocedure('private.validate_payment_submission(text,uuid,text,time,text,text,uuid,text)') is null
     or to_regprocedure('private.phase4_transactions_enabled()') is null then
    raise exception 'Phase 2 through Phase 4 database prerequisites are missing; install and verify them first';
  end if;
  if (select count(*) from information_schema.columns
      where table_schema='private' and table_name='feature_gates'
        and ((column_name='gate_name' and data_type='text')
          or (column_name='enabled' and data_type='boolean')
          or (column_name='updated_at' and data_type='timestamp with time zone')
          or (column_name='updated_by' and data_type='uuid'))) <> 4 then
    raise exception 'private.feature_gates has an unexpected shape; stop for manual schema review';
  end if;
  if exists (select 1 from public.app_schema_versions where version = '20261227001500') then
    raise exception 'Phase 5 marker already exists; inspect installed objects and do not rerun this migration';
  end if;
  if (select count(*) from public.app_schema_versions where version in
      ('20261226001100','20261226001200','20261226001300','20261226001400')) <> 4 then
    raise exception 'Phase 3 and Phase 4 markers must be reconciled before Phase 5';
  end if;
end;
$$;

create sequence private.supplier_code_sequence start with 1;
create sequence private.expense_item_revision_sequence start with 1;

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  supplier_code text not null unique default ('SLA-SUP-' || lpad(nextval('private.supplier_code_sequence')::text, 6, '0')),
  shop_name text not null check (length(btrim(shop_name)) between 1 and 160),
  contact_person text not null default '' check (length(contact_person) <= 120),
  mobile_number text not null default '' check (length(mobile_number) <= 20),
  alternate_mobile text not null default '' check (length(alternate_mobile) <= 20),
  address text not null default '' check (length(address) <= 1000),
  category text not null default 'other' check (length(btrim(category)) between 1 and 80),
  notes text not null default '' check (length(notes) <= 2000),
  active boolean not null default true,
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1 check (revision > 0)
);
create index suppliers_name_search_idx on public.suppliers using gin (to_tsvector('simple', shop_name || ' ' || contact_person));
create index suppliers_category_active_idx on public.suppliers(category, active, shop_name);

create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  category_key text not null unique check (category_key ~ '^[a-z][a-z0-9_]{1,63}$'),
  label text not null unique check (length(btrim(label)) between 1 and 80),
  cost_group text not null check (cost_group in ('direct', 'overhead', 'asset', 'staff', 'other')),
  active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);
insert into public.expense_categories(category_key,label,cost_group,display_order) values
 ('groceries','Groceries','direct',10),('vegetables','Vegetables','direct',20),
 ('meat_poultry','Meat and poultry','direct',30),('fuel','Fuel','direct',40),
 ('transportation','Transportation','direct',50),('rentals','Rentals','direct',60),
 ('staff','Staff','staff',70),('operating_overhead','Operating overhead','overhead',80),
 ('asset_purchase','Asset purchase','asset',90),('other','Other','other',100);

alter table public.expenses
  add column supplier_id uuid references public.suppliers(id) on delete restrict,
  add column purchase_date date,
  add column purchase_time time,
  add column service_date date,
  add column supplier_name_snapshot text not null default '' check (length(supplier_name_snapshot) <= 160),
  add column supplier_mobile_snapshot text not null default '' check (length(supplier_mobile_snapshot) <= 20),
  add column bill_number text not null default '' check (length(bill_number) <= 120),
  add column category_id uuid references public.expense_categories(id) on delete restrict,
  add column description text not null default '' check (length(description) <= 1000),
  add column expense_classification text not null default 'unallocated'
    check (expense_classification in ('direct_session','shared_booking','general_operating','asset_purchase','unallocated')),
  add column bill_discount numeric(16,2) not null default 0 check (bill_discount >= 0),
  add column additional_charges numeric(16,2) not null default 0 check (additional_charges >= 0),
  add column delivery_charges numeric(16,2) not null default 0 check (delivery_charges >= 0),
  add column rounding_adjustment numeric(16,2) not null default 0 check (abs(rounding_adjustment) <= 1000000),
  add column due_date date,
  add column bill_missing_reason text not null default '' check (length(bill_missing_reason) <= 500),
  add column revision integer not null default 1 check (revision > 0);
update public.expenses set purchase_date = incurred_date where purchase_date is null;
alter table public.expenses alter column expense_code set default ('SLA-EXP-' || lpad(nextval('private.expense_code_sequence')::text, 6, '0'));
create index expenses_supplier_date_idx on public.expenses(supplier_id, incurred_date desc) where status = 'incurred';
create index expenses_classification_date_idx on public.expenses(expense_classification, incurred_date desc) where status = 'incurred';
create index expenses_bill_number_idx on public.expenses(lower(bill_number)) where bill_number <> '';

create table public.expense_items (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete restrict,
  item_name text not null check (length(btrim(item_name)) between 1 and 160),
  quantity numeric(14,3) not null check (quantity > 0),
  unit text not null check (unit in ('kg','grams','litre','ml','pieces','packets','bags','boxes','dozen','cylinders','other')),
  unit_price numeric(16,2) not null check (unit_price >= 0),
  line_amount numeric(16,2) not null check (line_amount >= 0),
  notes text not null default '' check (length(notes) <= 500),
  display_order integer not null default 0 check (display_order >= 0),
  created_at timestamptz not null default now(),
  check (line_amount = round(quantity * unit_price, 2))
);
create index expense_items_expense_idx on public.expense_items(expense_id, display_order);

create table public.expense_attachments (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete restrict,
  bucket_id text not null default 'sla-private-bills' check (bucket_id = 'sla-private-bills'),
  object_path text not null unique check (length(object_path) between 10 and 500),
  original_name text not null check (length(original_name) between 1 and 255),
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp','application/pdf')),
  byte_size bigint not null check (byte_size between 1 and 10485760),
  content_sha256 text not null check (content_sha256 ~ '^[0-9a-f]{64}$'),
  revision integer not null default 1 check (revision > 0),
  replaced_attachment_id uuid references public.expense_attachments(id) on delete restrict,
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  uploaded_at timestamptz not null default now(),
  staged_until timestamptz,
  unique (expense_id, revision)
);
create index expense_attachments_expense_idx on public.expense_attachments(expense_id, uploaded_at desc);

create table public.expense_allocations (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete restrict,
  booking_id uuid not null references public.bookings(id) on delete restrict,
  booking_session_id uuid references public.booking_sessions(id) on delete restrict,
  allocation_type text not null check (allocation_type in ('session','booking_proportional','staff_session')),
  allocation_basis numeric(16,2) not null default 0 check (allocation_basis >= 0),
  amount numeric(16,2) not null check (amount > 0),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  check ((allocation_type = 'session' and booking_session_id is not null)
      or (allocation_type = 'staff_session' and booking_session_id is not null)
      or (allocation_type = 'booking_proportional' and booking_session_id is not null))
);
create index expense_allocations_booking_session_idx on public.expense_allocations(booking_id, booking_session_id);
create unique index expense_allocations_expense_session_uq on public.expense_allocations(expense_id, booking_session_id);
alter table public.expense_allocations add constraint expense_allocations_session_booking_fk
  foreign key (booking_session_id,booking_id) references public.booking_sessions(id,booking_id) on delete restrict;

create function private.allocate_staff_wage(p_expense_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare wage_row public.expenses%rowtype; base_total numeric(16,2); row_count integer; row_index integer:=0; running numeric(16,2):=0; session_row record; share numeric(16,2);
begin
  select * into wage_row from public.expenses where id=p_expense_id and source_type='booking_staff' and status='incurred';
  if not found then return; end if;
  select coalesce(sum(case when session.pricing_mode='per_plate' then round(session.plate_rate*session.billable_plates,2) else session.fixed_fee end),0)::numeric(16,2),count(*)
    into base_total,row_count from public.booking_staff_sessions link join public.booking_sessions session on session.id=link.booking_session_id
    where link.staff_assignment_id=wage_row.source_id and session.session_status<>'cancelled';
  if base_total<=0 or row_count=0 then return; end if;
  for session_row in select session.id,case when session.pricing_mode='per_plate' then round(session.plate_rate*session.billable_plates,2) else session.fixed_fee end::numeric(16,2) as base
    from public.booking_staff_sessions link join public.booking_sessions session on session.id=link.booking_session_id
    where link.staff_assignment_id=wage_row.source_id and session.session_status<>'cancelled' order by session.starts_at,session.id loop
    row_index:=row_index+1;
    if row_index=row_count then share:=wage_row.amount-running;
    else share:=round(wage_row.amount*session_row.base/base_total,2)::numeric(16,2); running:=running+share; end if;
    if share>0 then insert into public.expense_allocations(expense_id,booking_id,booking_session_id,allocation_type,allocation_basis,amount,created_by)
      values(wage_row.id,wage_row.booking_id,session_row.id,'staff_session',session_row.base,share,wage_row.created_by) on conflict(expense_id,booking_session_id) do nothing; end if;
  end loop;
end;
$$;
revoke all on function private.allocate_staff_wage(uuid) from public,anon,authenticated;

create function private.allocate_inserted_staff_wage()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.source_type='booking_staff' and new.status='incurred' then perform private.allocate_staff_wage(new.id); end if;
  return new;
end;
$$;
revoke all on function private.allocate_inserted_staff_wage() from public,anon,authenticated;
create trigger expenses_allocate_staff_wage after insert on public.expenses for each row execute function private.allocate_inserted_staff_wage();
select private.allocate_staff_wage(id) from public.expenses where source_type='booking_staff' and status='incurred';

create table public.account_reconciliations (
  id uuid primary key default gen_random_uuid(),
  reconciliation_code text not null unique default ('SLA-REC-' || lpad(nextval('private.transaction_code_sequence')::text, 8, '0')),
  account_id uuid not null references public.accounts(id) on delete restrict,
  as_of_date date not null,
  system_balance numeric(16,2) not null,
  actual_balance numeric(16,2) not null check (actual_balance >= 0),
  difference numeric(16,2) generated always as (actual_balance - system_balance) stored,
  notes text not null default '' check (length(notes) <= 1500),
  reconciled_by uuid not null references public.profiles(id) on delete restrict,
  reconciled_at timestamptz not null default now(),
  unique(account_id, as_of_date)
);
create index account_reconciliations_account_date_idx on public.account_reconciliations(account_id, as_of_date desc);
create table public.account_reconciliation_revisions (
  id uuid primary key default gen_random_uuid(),
  reconciliation_id uuid not null references public.account_reconciliations(id) on delete restrict,
  old_system_balance numeric(16,2) not null,
  old_actual_balance numeric(16,2) not null,
  new_system_balance numeric(16,2) not null,
  new_actual_balance numeric(16,2) not null,
  reason text not null check (length(btrim(reason)) between 3 and 1000),
  changed_by uuid not null references public.profiles(id) on delete restrict,
  changed_at timestamptz not null default now()
);

alter table public.money_movements alter column booking_id drop not null;
alter table public.money_movements alter column transaction_code set default ('SLA-TXN-' || lpad(nextval('private.transaction_code_sequence')::text, 6, '0'));
alter table public.money_movements drop constraint if exists money_movements_movement_type_check;
alter table public.money_movements add constraint money_movements_movement_type_check check (movement_type in (
  'customer_advance','customer_payment','refund','reversal','opening_balance','staff_salary_payment',
  'supplier_payment','owner_contribution','owner_withdrawal','internal_transfer_in','internal_transfer_out',
  'other_income','other_expense'
));
alter table public.money_movements drop constraint if exists money_movements_staff_expense_check;
alter table public.money_movements add constraint money_movements_expense_reference_check
  check (movement_type not in ('staff_salary_payment','supplier_payment') or expense_id is not null);
alter table public.money_movements add column transfer_group_id uuid;
alter table public.money_movements add column transaction_time time;
alter table public.money_movements add column supplier_id uuid references public.suppliers(id) on delete restrict;
alter table public.money_movements add column counterparty_name text not null default '' check (length(counterparty_name) <= 160);
create index money_movements_supplier_date_idx on public.money_movements(supplier_id, transaction_date desc) where supplier_id is not null;
create index money_movements_transfer_idx on public.money_movements(transfer_group_id) where transfer_group_id is not null;
create unique index money_movements_one_reversal_uq on public.money_movements(original_transaction_id)
  where movement_type = 'reversal';

revoke all on private.feature_gates from public, anon, authenticated;
do $$
begin
  if exists(select 1 from private.feature_gates where gate_name='phase5_financial_posting' and enabled) then
    raise exception 'Phase 5 gate is already enabled; inspect hosted gate and migration state before continuing';
  end if;
  insert into private.feature_gates(gate_name, enabled)
  values ('phase5_financial_posting', false)
  on conflict (gate_name) do nothing;
end;
$$;

create or replace function private.phase5_transactions_enabled()
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return private.phase4_transactions_enabled()
    and exists(select 1 from public.app_schema_versions where version = '20261227001500')
    and exists(select 1 from private.feature_gates where gate_name = 'phase5_financial_posting' and enabled);
exception when others then return false;
end;
$$;
revoke all on function private.phase5_transactions_enabled() from public, anon, authenticated;

create function private.finance_payment_method_allowed(p_method text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare policy_value jsonb;
begin
  policy_value:=public.get_business_policy_status();
  return coalesce(policy_value->>'verification_status','')='verified'
    and coalesce(policy_value->'allowed_payment_methods','[]'::jsonb) ? p_method;
exception when others then return false;
end;
$$;
revoke all on function private.finance_payment_method_allowed(text) from public,anon,authenticated;

create or replace function private.payment_account_balance(p_account_id uuid)
returns numeric(16,2) language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case
    when movement.movement_type in ('opening_balance','customer_advance','customer_payment','owner_contribution','other_income','internal_transfer_in') then movement.amount
    when movement.movement_type in ('staff_salary_payment','refund','supplier_payment','owner_withdrawal','other_expense','internal_transfer_out') then -movement.amount
    when movement.movement_type = 'reversal' and original.movement_type in ('opening_balance','customer_advance','customer_payment','owner_contribution','other_income','internal_transfer_in') then -movement.amount
    when movement.movement_type = 'reversal' and original.movement_type in ('staff_salary_payment','refund','supplier_payment','owner_withdrawal','other_expense','internal_transfer_out') then movement.amount
    else 0 end),0)::numeric(16,2)
  from public.money_movements movement
  left join public.money_movements original on original.id = movement.original_transaction_id
  where movement.account_id = p_account_id
$$;
revoke all on function private.payment_account_balance(uuid) from public, anon, authenticated;

create function private.payment_account_balance_as_of(p_account_id uuid,p_as_of_date date)
returns numeric(16,2) language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case
    when movement.movement_type in ('opening_balance','customer_advance','customer_payment','owner_contribution','other_income','internal_transfer_in') then movement.amount
    when movement.movement_type in ('staff_salary_payment','refund','supplier_payment','owner_withdrawal','other_expense','internal_transfer_out') then -movement.amount
    when movement.movement_type = 'reversal' and original.movement_type in ('opening_balance','customer_advance','customer_payment','owner_contribution','other_income','internal_transfer_in') then -movement.amount
    when movement.movement_type = 'reversal' and original.movement_type in ('staff_salary_payment','refund','supplier_payment','owner_withdrawal','other_expense','internal_transfer_out') then movement.amount
    else 0 end),0)::numeric(16,2)
  from public.money_movements movement
  left join public.money_movements original on original.id=movement.original_transaction_id
  where movement.account_id=p_account_id and movement.transaction_date<=p_as_of_date
$$;
revoke all on function private.payment_account_balance_as_of(uuid,date) from public,anon,authenticated;

create or replace function private.reject_duplicate_financial_reference()
returns trigger language plpgsql security definer set search_path = '' as $$
declare normalized_reference text := lower(btrim(coalesce(new.reference_number,'')));
begin
  if new.payment_method in ('upi','bank_transfer') and normalized_reference <> ''
     and new.movement_type in ('customer_advance','customer_payment','staff_salary_payment','supplier_payment','owner_contribution','owner_withdrawal') then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('payment-reference:' || normalized_reference,0));
    if exists(select 1 from public.money_movements movement where movement.id is distinct from new.id
      and movement.movement_type in ('customer_advance','customer_payment','staff_salary_payment','supplier_payment','owner_contribution','owner_withdrawal')
      and lower(btrim(movement.reference_number)) = normalized_reference) then
      raise exception 'duplicate transaction reference; review the existing movement' using errcode = '23505';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.reject_duplicate_financial_reference() from public, anon, authenticated;

alter table public.suppliers enable row level security;
alter table public.expense_categories enable row level security;
alter table public.expense_items enable row level security;
alter table public.expense_attachments enable row level security;
alter table public.expense_allocations enable row level security;
alter table public.account_reconciliations enable row level security;
alter table public.account_reconciliation_revisions enable row level security;
revoke all on public.suppliers,public.expense_categories,public.expense_items,public.expense_attachments,public.expense_allocations,public.account_reconciliations,public.account_reconciliation_revisions from public,anon,authenticated;
grant select on public.suppliers,public.expense_categories,public.expense_items,public.expense_attachments,public.expense_allocations,public.account_reconciliations,public.account_reconciliation_revisions to authenticated;
drop policy if exists owner_read_suppliers on public.suppliers;
create policy owner_read_suppliers on public.suppliers for select to authenticated using ((select private.active_owner()));
drop policy if exists authenticated_read_expense_categories on public.expense_categories;
create policy authenticated_read_expense_categories on public.expense_categories for select to authenticated using (active);
drop policy if exists owner_read_expense_items on public.expense_items;
create policy owner_read_expense_items on public.expense_items for select to authenticated using ((select private.active_owner()));
drop policy if exists owner_read_expense_attachments on public.expense_attachments;
create policy owner_read_expense_attachments on public.expense_attachments for select to authenticated using ((select private.active_owner()));
drop policy if exists owner_read_expense_allocations on public.expense_allocations;
create policy owner_read_expense_allocations on public.expense_allocations for select to authenticated using ((select private.active_owner()));
drop policy if exists owner_read_account_reconciliations on public.account_reconciliations;
create policy owner_read_account_reconciliations on public.account_reconciliations for select to authenticated using ((select private.active_owner()));
drop policy if exists owner_read_account_reconciliation_revisions on public.account_reconciliation_revisions;
create policy owner_read_account_reconciliation_revisions on public.account_reconciliation_revisions for select to authenticated using ((select private.active_owner()));

-- For Phase 5 bill images. The bucket is private and limits are enforced again by the upload route.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('sla-private-bills','sla-private-bills',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists sla_private_bills_owner_read on storage.objects;
create policy sla_private_bills_owner_read on storage.objects for select to authenticated
  using(bucket_id='sla-private-bills' and (select private.active_owner()) and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists sla_private_bills_owner_insert on storage.objects;
create policy sla_private_bills_owner_insert on storage.objects for insert to authenticated
  with check(bucket_id='sla-private-bills' and (select private.active_owner()) and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists sla_private_bills_owner_delete_unreferenced on storage.objects;
create policy sla_private_bills_owner_delete_unreferenced on storage.objects for delete to authenticated
  using(bucket_id='sla-private-bills' and (select private.active_owner()) and (storage.foldername(name))[1]=auth.uid()::text
    and not exists(select 1 from public.expense_attachments a where a.object_path=name));

create function public.save_finance_expense(
  p_expense jsonb,p_items jsonb,p_allocations jsonb,p_initial_payment jsonb,p_request_key uuid,p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); expense_uuid uuid; supplier_uuid uuid; account_uuid uuid; account_kind text;
  item jsonb; allocation jsonb; total_value numeric(16,2); subtotal_value numeric(16,2):=0; line_value numeric(16,2);
  paid_value numeric:=0; payment_method_value text; result_value jsonb; bill_missing text; movement_uuid uuid;
  upi_account_uuid uuid; transfer_method_value text; payment_time_value time;
  booking_uuid uuid; session_uuid uuid; classification_value text; base_total numeric(16,2); running_value numeric(16,2):=0;
  session_row record; session_base numeric(16,2); service_date_value date; allocation_value numeric(16,2); eligible_count integer; current_index integer:=0;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_expense is null or jsonb_typeof(p_expense)<>'object' or p_items is null or jsonb_typeof(p_items)<>'array' or p_allocations is null or jsonb_typeof(p_allocations)<>'array' then
    raise exception 'expense payload is invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'save_finance_expense',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='save_finance_expense' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate expense result missing' using errcode='23505'; end if; return result_value;
  end if;
  if jsonb_array_length(p_items)>100 or jsonb_array_length(p_allocations)>100 then raise exception 'too many expense rows' using errcode='22023'; end if;
  if coalesce((p_expense->>'quick_amount')::numeric,0)<>round(coalesce((p_expense->>'quick_amount')::numeric,0),2)
    or coalesce((p_expense->>'bill_discount')::numeric,0)<>round(coalesce((p_expense->>'bill_discount')::numeric,0),2)
    or coalesce((p_expense->>'additional_charges')::numeric,0)<>round(coalesce((p_expense->>'additional_charges')::numeric,0),2)
    or coalesce((p_expense->>'delivery_charges')::numeric,0)<>round(coalesce((p_expense->>'delivery_charges')::numeric,0),2)
    or coalesce((p_expense->>'rounding_adjustment')::numeric,0)<>round(coalesce((p_expense->>'rounding_adjustment')::numeric,0),2)
    or coalesce((p_expense->>'total_amount')::numeric,0)<>round(coalesce((p_expense->>'total_amount')::numeric,0),2) then
    raise exception 'expense money fields must use no more than two decimal places' using errcode='22023';
  end if;
  supplier_uuid:=nullif(p_expense->>'supplier_id','')::uuid;
  booking_uuid:=nullif(p_expense->>'booking_id','')::uuid;
  session_uuid:=nullif(p_expense->>'booking_session_id','')::uuid;
  classification_value:=coalesce(p_expense->>'classification','unallocated');
  if classification_value not in ('direct_session','shared_booking','general_operating','asset_purchase','unallocated') then raise exception 'expense classification is invalid' using errcode='22023'; end if;
  if classification_value in ('direct_session','shared_booking') and booking_uuid is null then raise exception 'event costs require a booking' using errcode='22023'; end if;
  if classification_value='direct_session' and (session_uuid is null or not exists(select 1 from public.booking_sessions where id=session_uuid and booking_id=booking_uuid and session_status<>'cancelled')) then raise exception 'select an active meal session in this booking' using errcode='22023'; end if;
  if classification_value='shared_booking' and not exists(select 1 from public.booking_sessions where booking_id=booking_uuid and session_status<>'cancelled') then raise exception 'booking has no eligible meal sessions' using errcode='22023'; end if;
  if supplier_uuid is not null and not exists(select 1 from public.suppliers where id=supplier_uuid and active) then raise exception 'active supplier was not found' using errcode='P0002'; end if;
  for item in select value from jsonb_array_elements(p_items) loop
    if coalesce(length(btrim(item->>'item_name')),0) not between 1 and 160
      or (item->>'quantity')::numeric<=0 or (item->>'quantity')::numeric<>round((item->>'quantity')::numeric,3)
      or (item->>'unit_price')::numeric<0 or (item->>'unit_price')::numeric<>round((item->>'unit_price')::numeric,2)
      or item->>'unit' not in ('kg','grams','litre','ml','pieces','packets','bags','boxes','dozen','cylinders','other') then
      raise exception 'purchase item is invalid' using errcode='22023'; end if;
    line_value:=round((item->>'quantity')::numeric*(item->>'unit_price')::numeric,2)::numeric(16,2);
    subtotal_value:=subtotal_value+line_value;
  end loop;
  if jsonb_array_length(p_items)=0 then
    subtotal_value:=coalesce((p_expense->>'quick_amount')::numeric,0)::numeric(16,2);
    if subtotal_value<=0 or coalesce(length(btrim(p_expense->>'description')),0)<1 then raise exception 'quick expense needs a description and positive amount' using errcode='22023'; end if;
  end if;
  total_value:=round(subtotal_value-coalesce((p_expense->>'bill_discount')::numeric,0)
    +coalesce((p_expense->>'additional_charges')::numeric,0)+coalesce((p_expense->>'delivery_charges')::numeric,0)
    +coalesce((p_expense->>'rounding_adjustment')::numeric,0),2)::numeric(16,2);
  if total_value<=0 or total_value>99999999999999.99 or total_value<>round(total_value,2)
    or (p_expense->>'total_amount')::numeric<>total_value then raise exception 'expense total does not match the validated line amounts' using errcode='22023'; end if;
  paid_value:=coalesce((p_initial_payment->>'amount')::numeric,0);
  if paid_value<0 or paid_value>total_value or paid_value<>round(paid_value,2) then raise exception 'initial payment must be between zero and the expense total' using errcode='22023'; end if;
  paid_value:=paid_value::numeric(16,2);
  if paid_value>0 then
    account_uuid:=nullif(p_initial_payment->>'account_id','')::uuid;
    payment_method_value:=p_initial_payment->>'payment_method';
    upi_account_uuid:=nullif(p_initial_payment->>'upi_account_id','')::uuid;
    transfer_method_value:=nullif(p_initial_payment->>'transfer_method','');
    payment_time_value:=nullif(p_initial_payment->>'transaction_time','')::time;
    if account_uuid is null or payment_method_value not in ('cash','upi','bank_transfer') or nullif(p_initial_payment->>'transaction_date','') is null or payment_time_value is null then raise exception 'payment details are required for a positive payment' using errcode='22023'; end if;
    select account_type into account_kind from public.accounts where id=account_uuid and active for update;
    if not found then raise exception 'active paying account does not match the payment method' using errcode='22023'; end if;
    if (payment_method_value='cash' and account_kind<>'cash') or (payment_method_value in ('upi','bank_transfer') and account_kind<>'bank') then
      raise exception 'active paying account does not match the payment method' using errcode='22023';
    end if;
    if not private.finance_payment_method_allowed(payment_method_value) then raise exception 'payment method is not enabled by the verified business policy' using errcode='22023'; end if;
    perform private.validate_payment_submission(payment_method_value,account_uuid,coalesce(p_initial_payment->>'reference_number',''),payment_time_value,'',transfer_method_value,upi_account_uuid,'');
    if private.payment_account_balance(account_uuid)<paid_value then raise exception 'initial payment exceeds the available account balance' using errcode='22023'; end if;
  end if;
  bill_missing:=coalesce(btrim(p_expense->>'bill_missing_reason'),'');
  if bill_missing='' then raise exception 'attach a bill after saving or record why the bill is unavailable' using errcode='22023'; end if;
  insert into public.expenses(booking_id,source_type,source_id,category,incurred_date,amount,notes,status,created_by,updated_by,
    supplier_id,purchase_date,purchase_time,service_date,supplier_name_snapshot,supplier_mobile_snapshot,bill_number,category_id,description,
    expense_classification,bill_discount,additional_charges,delivery_charges,rounding_adjustment,due_date,bill_missing_reason)
  values(booking_uuid,'supplier_purchase',gen_random_uuid(),coalesce(nullif(p_expense->>'category',''),'other'),
    (p_expense->>'incurred_date')::date,total_value,coalesce(p_expense->>'notes',''),'incurred',actor,actor,supplier_uuid,
    (p_expense->>'purchase_date')::date,nullif(p_expense->>'purchase_time','')::time,nullif(p_expense->>'service_date','')::date,
    coalesce(p_expense->>'supplier_name',''),coalesce(p_expense->>'supplier_mobile',''),coalesce(p_expense->>'bill_number',''),
    nullif(p_expense->>'category_id','')::uuid,coalesce(p_expense->>'description',''),coalesce(p_expense->>'classification','unallocated'),
    coalesce((p_expense->>'bill_discount')::numeric,0),coalesce((p_expense->>'additional_charges')::numeric,0),
    coalesce((p_expense->>'delivery_charges')::numeric,0),coalesce((p_expense->>'rounding_adjustment')::numeric,0),
    nullif(p_expense->>'due_date','')::date,bill_missing) returning id into expense_uuid;
  update public.expenses set source_id=expense_uuid where id=expense_uuid;
  for item in select value from jsonb_array_elements(p_items) loop
    line_value:=round((item->>'quantity')::numeric*(item->>'unit_price')::numeric,2)::numeric(16,2);
    insert into public.expense_items(expense_id,item_name,quantity,unit,unit_price,line_amount,notes,display_order)
    values(expense_uuid,btrim(item->>'item_name'),(item->>'quantity')::numeric,item->>'unit',(item->>'unit_price')::numeric,line_value,coalesce(item->>'notes',''),coalesce((item->>'display_order')::integer,0));
  end loop;
  if classification_value='direct_session' then
    select case when pricing_mode='per_plate' then round(plate_rate*billable_plates,2) else fixed_fee end::numeric(16,2),
      (starts_at at time zone 'Asia/Kolkata')::date into session_base,service_date_value
      from public.booking_sessions where id=session_uuid and booking_id=booking_uuid;
    insert into public.expense_allocations(expense_id,booking_id,booking_session_id,allocation_type,allocation_basis,amount,created_by)
    values(expense_uuid,booking_uuid,session_uuid,'session',coalesce(session_base,0),total_value,actor);
    update public.expenses set service_date=service_date_value where id=expense_uuid;
  elsif classification_value='shared_booking' then
    select coalesce(sum(case when pricing_mode='per_plate' then round(plate_rate*billable_plates,2) else fixed_fee end),0)::numeric(16,2),count(*)
      into base_total,eligible_count from public.booking_sessions where booking_id=booking_uuid and session_status<>'cancelled';
    if base_total<=0 then raise exception 'sessions need positive base charges before a shared cost can be allocated' using errcode='22023'; end if;
    for session_row in select id,starts_at,case when pricing_mode='per_plate' then round(plate_rate*billable_plates,2) else fixed_fee end::numeric(16,2) as base
      from public.booking_sessions where booking_id=booking_uuid and session_status<>'cancelled' order by starts_at,id loop
      current_index:=current_index+1; session_base:=session_row.base;
      if current_index=eligible_count then allocation_value:=total_value-running_value;
      else allocation_value:=round(total_value*session_base/base_total,2)::numeric(16,2); running_value:=running_value+allocation_value; end if;
      if allocation_value>0 then insert into public.expense_allocations(expense_id,booking_id,booking_session_id,allocation_type,allocation_basis,amount,created_by)
        values(expense_uuid,booking_uuid,session_row.id,'booking_proportional',session_base,allocation_value,actor); end if;
    end loop;
    update public.expenses set service_date=null where id=expense_uuid;
  elsif classification_value='asset_purchase' then
    update public.expenses set category='asset_purchase' where id=expense_uuid;
  end if;
  if (select coalesce(sum(amount),0) from public.expense_allocations where expense_id=expense_uuid) not in (0,total_value) then
    raise exception 'expense allocation amounts do not equal the source expense' using errcode='22023'; end if;
  if paid_value>0 then
    insert into public.money_movements(booking_id,account_id,movement_type,amount,payment_method,transaction_date,transaction_time,reference_number,notes,
      idempotency_key,created_by,expense_id,supplier_id,counterparty_name)
    values(nullif(p_expense->>'booking_id','')::uuid,account_uuid,'supplier_payment',paid_value,payment_method_value,(p_initial_payment->>'transaction_date')::date,
      nullif(p_initial_payment->>'transaction_time','')::time,coalesce(p_initial_payment->>'reference_number',''),coalesce(p_initial_payment->>'notes',''),
      gen_random_uuid(),actor,expense_uuid,supplier_uuid,coalesce(p_expense->>'supplier_name','')) returning id into movement_uuid;
    insert into public.money_movement_payment_details(money_movement_id,payment_method,upi_account_id,transaction_time,transfer_method,created_by)
    values(movement_uuid,payment_method_value,upi_account_uuid,payment_time_value,transfer_method_value,actor);
  end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(actor,'expense.created','expense',expense_uuid::text,jsonb_build_object('amount',total_value,'supplier_id',supplier_uuid,'classification',p_expense->>'classification','initial_payment',paid_value));
  result_value:=jsonb_build_object('expense_id',expense_uuid,'expense_code',(select expense_code from public.expenses where id=expense_uuid),'amount',total_value::text,'paid',paid_value::text,'due',(total_value-paid_value)::text);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='save_finance_expense' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text) from public,anon;
grant execute on function public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text) to authenticated;

create function public.save_supplier(p_supplier jsonb,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); supplier_uuid uuid; result_value jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if p_supplier is null or jsonb_typeof(p_supplier)<>'object' or length(btrim(coalesce(p_supplier->>'shop_name','')))<1 then raise exception 'supplier details are invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'save_supplier',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='save_supplier' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate supplier result missing' using errcode='23505'; end if; return result_value;
  end if;
  insert into public.suppliers(shop_name,contact_person,mobile_number,alternate_mobile,address,category,notes,created_by,updated_by)
  values(btrim(p_supplier->>'shop_name'),coalesce(p_supplier->>'contact_person',''),coalesce(p_supplier->>'mobile_number',''),coalesce(p_supplier->>'alternate_mobile',''),
    coalesce(p_supplier->>'address',''),coalesce(p_supplier->>'category','other'),coalesce(p_supplier->>'notes',''),actor,actor) returning id into supplier_uuid;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'supplier.created','supplier',supplier_uuid::text,jsonb_build_object('shop_name',p_supplier->>'shop_name','category',p_supplier->>'category'));
  result_value:=jsonb_build_object('supplier_id',supplier_uuid,'supplier_code',(select supplier_code from public.suppliers where id=supplier_uuid));
  update public.mutation_requests set result=result_value where actor_id=actor and operation='save_supplier' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.save_supplier(jsonb,uuid,text) from public,anon;
grant execute on function public.save_supplier(jsonb,uuid,text) to authenticated;

create function public.set_supplier_active(p_supplier_id uuid,p_active boolean,p_reason text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); result_value jsonb; supplier_row public.suppliers%rowtype;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if length(btrim(coalesce(p_reason,'')))<3 then raise exception 'an audit reason is required' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'set_supplier_active',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='set_supplier_active' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate supplier update result missing' using errcode='23505'; end if; return result_value;
  end if;
  select * into supplier_row from public.suppliers where id=p_supplier_id for update;
  if not found then raise exception 'supplier was not found' using errcode='P0002'; end if;
  update public.suppliers set active=p_active,updated_by=actor,updated_at=now(),revision=revision+1 where id=p_supplier_id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'supplier.status_changed','supplier',p_supplier_id::text,jsonb_build_object('old_active',supplier_row.active,'new_active',p_active,'reason',btrim(p_reason)));
  result_value:=jsonb_build_object('supplier_id',p_supplier_id,'active',p_active);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='set_supplier_active' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.set_supplier_active(uuid,boolean,text,uuid,text) from public,anon;
grant execute on function public.set_supplier_active(uuid,boolean,text,uuid,text) to authenticated;

create function public.record_supplier_payment(p_expense_id uuid,p_amount numeric,p_account_id uuid,p_payment_method text,p_transaction_date date,
  p_transaction_time time,p_reference text,p_notes text,p_upi_account_id uuid,p_transfer_method text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); expense_row public.expenses%rowtype; account_kind text; paid numeric(16,2); movement_uuid uuid; result_value jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) or p_payment_method not in ('cash','upi','bank_transfer') or p_transaction_date is null or p_transaction_time is null then raise exception 'supplier payment details are invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'record_supplier_payment',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='record_supplier_payment' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate supplier payment result missing' using errcode='23505'; end if; return result_value;
  end if;
  select * into expense_row from public.expenses where id=p_expense_id and source_type='supplier_purchase' and status='incurred' for update;
  if not found then raise exception 'supplier purchase was not found' using errcode='P0002'; end if;
  select account_type into account_kind from public.accounts where id=p_account_id and active for update;
  if not found then raise exception 'active paying account does not match the payment method' using errcode='22023'; end if;
  if (p_payment_method='cash' and account_kind<>'cash') or (p_payment_method in ('upi','bank_transfer') and account_kind<>'bank') then
    raise exception 'active paying account does not match the payment method' using errcode='22023';
  end if;
  if not private.finance_payment_method_allowed(p_payment_method) then raise exception 'payment method is not enabled by the verified business policy' using errcode='22023'; end if;
  perform private.validate_payment_submission(p_payment_method,p_account_id,coalesce(p_reference,''),p_transaction_time,'',p_transfer_method,p_upi_account_id,'');
  if private.payment_account_balance(p_account_id)<p_amount then raise exception 'supplier settlement exceeds the available account balance' using errcode='22023'; end if;
  select coalesce(sum(case when movement.movement_type='supplier_payment' then movement.amount when movement.movement_type='reversal' and original.movement_type='supplier_payment' then -movement.amount else 0 end),0)::numeric(16,2)
    into paid from public.money_movements movement left join public.money_movements original on original.id=movement.original_transaction_id where movement.expense_id=expense_row.id;
  if p_amount>expense_row.amount-paid then raise exception 'supplier payment exceeds the remaining payable' using errcode='22023'; end if;
  insert into public.money_movements(booking_id,account_id,movement_type,amount,payment_method,transaction_date,transaction_time,reference_number,notes,idempotency_key,created_by,expense_id,supplier_id,counterparty_name)
  values(expense_row.booking_id,p_account_id,'supplier_payment',p_amount,p_payment_method,p_transaction_date,p_transaction_time,coalesce(p_reference,''),coalesce(p_notes,''),p_request_key,actor,expense_row.id,expense_row.supplier_id,expense_row.supplier_name_snapshot)
  returning id into movement_uuid;
  insert into public.money_movement_payment_details(money_movement_id,payment_method,upi_account_id,transaction_time,transfer_method,created_by)
  values(movement_uuid,p_payment_method,p_upi_account_id,p_transaction_time,p_transfer_method,actor);
  result_value:=jsonb_build_object('movement_id',movement_uuid,'expense_id',expense_row.id,'paid',(paid+p_amount)::text,'due',(expense_row.amount-paid-p_amount)::text);
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'supplier.payment_recorded','money_movement',movement_uuid::text,jsonb_build_object('expense_id',expense_row.id,'amount',p_amount,'account_id',p_account_id));
  update public.mutation_requests set result=result_value where actor_id=actor and operation='record_supplier_payment' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text) from public,anon;
grant execute on function public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text) to authenticated;

create function public.adjust_supplier_expense_amount(p_expense_id uuid,p_new_amount numeric,p_reason text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); expense_row public.expenses%rowtype; paid numeric(16,2); result_value jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_new_amount is null or p_new_amount<=0 or p_new_amount<>round(p_new_amount,2) or length(btrim(coalesce(p_reason,'')))<3 then raise exception 'expense adjustment requires a positive amount and reason' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'adjust_supplier_expense_amount',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='adjust_supplier_expense_amount' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate expense adjustment result missing' using errcode='23505'; end if; return result_value;
  end if;
  select * into expense_row from public.expenses where id=p_expense_id and source_type='supplier_purchase' and status='incurred' for update;
  if not found then raise exception 'supplier expense was not found' using errcode='P0002'; end if;
  select coalesce(sum(case when movement.movement_type='supplier_payment' then movement.amount when movement.movement_type='reversal' and original.movement_type='supplier_payment' then -movement.amount else 0 end),0)::numeric(16,2)
    into paid from public.money_movements movement left join public.money_movements original on original.id=movement.original_transaction_id where movement.expense_id=expense_row.id;
  if p_new_amount<paid then raise exception 'new expense amount cannot be lower than net supplier payments' using errcode='22023'; end if;
  if p_new_amount=expense_row.amount then raise exception 'new expense amount must differ from the current amount' using errcode='22023'; end if;
  insert into public.expense_adjustments(expense_id,amount_before,amount_after,reason,changed_by) values(expense_row.id,expense_row.amount,p_new_amount,btrim(p_reason),actor);
  update public.expenses set amount=p_new_amount,revision=revision+1,updated_by=actor,updated_at=now() where id=expense_row.id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'expense.amount_adjusted','expense',expense_row.id::text,jsonb_build_object('old_amount',expense_row.amount,'new_amount',p_new_amount,'paid_amount',paid,'reason',btrim(p_reason)));
  result_value:=jsonb_build_object('expense_id',expense_row.id,'old_amount',expense_row.amount::text,'new_amount',p_new_amount::text,'paid',paid::text);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='adjust_supplier_expense_amount' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.adjust_supplier_expense_amount(uuid,numeric,text,uuid,text) from public,anon;
grant execute on function public.adjust_supplier_expense_amount(uuid,numeric,text,uuid,text) to authenticated;

create function public.register_expense_attachment(p_expense_id uuid,p_object_path text,p_original_name text,p_mime_type text,
  p_byte_size bigint,p_sha256 text,p_replaces uuid,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); attachment_uuid uuid; next_revision integer; result_value jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_object_path is null or split_part(p_object_path,'/',1)<>actor::text or split_part(p_object_path,'/',2)<>p_expense_id::text
    or p_mime_type not in ('image/jpeg','image/png','image/webp','application/pdf') or p_byte_size not between 1 and 10485760
    or p_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'expense attachment metadata is invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'register_expense_attachment',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='register_expense_attachment' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate attachment result missing' using errcode='23505'; end if; return result_value;
  end if;
  perform 1 from public.expenses where id=p_expense_id and status='incurred' for update;
  if not found then raise exception 'expense was not found' using errcode='P0002'; end if;
  if p_replaces is null and (select count(*) from public.expense_attachments where expense_id=p_expense_id)>=5 then raise exception 'an expense can have at most five bill files' using errcode='22023'; end if;
  if not exists(select 1 from storage.objects where bucket_id='sla-private-bills' and name=p_object_path) then raise exception 'uploaded private object was not found for this owner' using errcode='42501'; end if;
  select coalesce(max(revision),0)+1 into next_revision from public.expense_attachments where expense_id=p_expense_id;
  if p_replaces is not null and not exists(select 1 from public.expense_attachments where id=p_replaces and expense_id=p_expense_id) then raise exception 'replacement attachment does not belong to this expense' using errcode='42501'; end if;
  insert into public.expense_attachments(expense_id,object_path,original_name,mime_type,byte_size,content_sha256,revision,replaced_attachment_id,uploaded_by)
  values(p_expense_id,p_object_path,left(p_original_name,255),p_mime_type,p_byte_size,p_sha256,next_revision,p_replaces,actor) returning id into attachment_uuid;
  update public.expenses set bill_missing_reason='',revision=revision+1,updated_by=actor,updated_at=now() where id=p_expense_id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'expense.bill_attached','expense_attachment',attachment_uuid::text,jsonb_build_object('expense_id',p_expense_id,'revision',next_revision,'mime_type',p_mime_type,'byte_size',p_byte_size));
  result_value:=jsonb_build_object('attachment_id',attachment_uuid,'revision',next_revision);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='register_expense_attachment' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text) from public,anon;
grant execute on function public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text) to authenticated;

create function public.record_owner_transaction(p_kind text,p_amount numeric,p_account_id uuid,p_payment_method text,p_transaction_date date,
  p_transaction_time time,p_reference text,p_purpose text,p_notes text,p_upi_account_id uuid,p_transfer_method text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); account_kind text; movement_uuid uuid; movement_kind text; result_value jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_kind not in ('contribution','withdrawal') or p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) or p_transaction_date is null or p_transaction_time is null
    or p_payment_method not in ('cash','upi','bank_transfer') or length(btrim(coalesce(p_purpose,'')))<3
    or (p_payment_method in ('upi','bank_transfer') and coalesce(btrim(p_reference),'')='') then raise exception 'owner movement details are invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'record_owner_transaction',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='record_owner_transaction' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate owner movement result missing' using errcode='23505'; end if; return result_value;
  end if;
  select account_type into account_kind from public.accounts where id=p_account_id and active for update;
  if not found then raise exception 'active account does not match the payment method' using errcode='22023'; end if;
  if (p_payment_method='cash' and account_kind<>'cash') or (p_payment_method in ('upi','bank_transfer') and account_kind<>'bank') then
    raise exception 'active account does not match the payment method' using errcode='22023';
  end if;
  if not private.finance_payment_method_allowed(p_payment_method) then raise exception 'payment method is not enabled by the verified business policy' using errcode='22023'; end if;
  perform private.validate_payment_submission(p_payment_method,p_account_id,coalesce(p_reference,''),p_transaction_time,'',p_transfer_method,p_upi_account_id,'');
  if p_kind='withdrawal' and private.payment_account_balance(p_account_id)<p_amount then raise exception 'withdrawal exceeds the available account balance' using errcode='22023'; end if;
  movement_kind:=case when p_kind='contribution' then 'owner_contribution' else 'owner_withdrawal' end;
  insert into public.money_movements(account_id,movement_type,amount,payment_method,transaction_date,transaction_time,reference_number,notes,idempotency_key,created_by,counterparty_name)
  values(p_account_id,movement_kind,p_amount,p_payment_method,p_transaction_date,p_transaction_time,coalesce(p_reference,''),left(p_purpose||case when coalesce(p_notes,'')<>'' then E'\n'||p_notes else '' end,1000),p_request_key,actor,'Owner') returning id into movement_uuid;
  insert into public.money_movement_payment_details(money_movement_id,payment_method,upi_account_id,transaction_time,transfer_method,created_by)
  values(movement_uuid,p_payment_method,p_upi_account_id,p_transaction_time,p_transfer_method,actor);
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'owner.'||p_kind,'money_movement',movement_uuid::text,jsonb_build_object('amount',p_amount,'account_id',p_account_id,'purpose',p_purpose));
  result_value:=jsonb_build_object('movement_id',movement_uuid,'transaction_code',(select transaction_code from public.money_movements where id=movement_uuid));
  update public.mutation_requests set result=result_value where actor_id=actor and operation='record_owner_transaction' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text) from public,anon;
grant execute on function public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text) to authenticated;

create function public.transfer_funds(p_source_account_id uuid,p_destination_account_id uuid,p_amount numeric,p_transaction_date date,p_transaction_time time,
  p_reference text,p_notes text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); transfer_uuid uuid:=gen_random_uuid(); source_balance numeric(16,2); outgoing_uuid uuid; incoming_uuid uuid; result_value jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_source_account_id=p_destination_account_id or p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) or p_transaction_date is null then raise exception 'transfer details are invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'transfer_funds',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='transfer_funds' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate transfer result missing' using errcode='23505'; end if; return result_value;
  end if;
  perform 1 from public.accounts where id in (p_source_account_id,p_destination_account_id) and active order by id for update;
  if (select count(*) from public.accounts where id in (p_source_account_id,p_destination_account_id) and active)<>2 then raise exception 'both transfer accounts must be active' using errcode='P0002'; end if;
  source_balance:=private.payment_account_balance(p_source_account_id);
  if source_balance<p_amount then raise exception 'transfer exceeds available source balance' using errcode='22023'; end if;
  insert into public.money_movements(account_id,movement_type,amount,payment_method,transaction_date,transaction_time,reference_number,notes,idempotency_key,created_by,transfer_group_id,counterparty_name)
  values(p_source_account_id,'internal_transfer_out',p_amount,'other',p_transaction_date,p_transaction_time,coalesce(p_reference,''),coalesce(p_notes,''),p_request_key,actor,transfer_uuid,'Internal transfer') returning id into outgoing_uuid;
  insert into public.money_movements(account_id,movement_type,amount,payment_method,transaction_date,transaction_time,reference_number,notes,idempotency_key,created_by,transfer_group_id,counterparty_name)
  values(p_destination_account_id,'internal_transfer_in',p_amount,'other',p_transaction_date,p_transaction_time,coalesce(p_reference,''),coalesce(p_notes,''),gen_random_uuid(),actor,transfer_uuid,coalesce((select account_name from public.accounts where id=p_source_account_id),'')) returning id into incoming_uuid;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'account.transfer','money_movement',transfer_uuid::text,jsonb_build_object('from',p_source_account_id,'to',p_destination_account_id,'amount',p_amount,'outgoing_id',outgoing_uuid,'incoming_id',incoming_uuid));
  result_value:=jsonb_build_object('transfer_group_id',transfer_uuid,'outgoing_movement_id',outgoing_uuid,'incoming_movement_id',incoming_uuid);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='transfer_funds' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text) from public,anon;
grant execute on function public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text) to authenticated;

create function public.save_account_reconciliation(p_account_id uuid,p_as_of_date date,p_actual_balance numeric,p_notes text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); system_value numeric(16,2); reconciliation_uuid uuid; result_value jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if p_actual_balance is null or p_actual_balance<0 or p_actual_balance<>round(p_actual_balance,2) or p_as_of_date is null then raise exception 'reconciliation values are invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'save_account_reconciliation',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='save_account_reconciliation' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate reconciliation result missing' using errcode='23505'; end if; return result_value;
  end if;
  perform 1 from public.accounts where id=p_account_id and active for update;
  if not found then raise exception 'active account was not found' using errcode='P0002'; end if;
  system_value:=private.payment_account_balance_as_of(p_account_id,p_as_of_date);
  select id into reconciliation_uuid from public.account_reconciliations where account_id=p_account_id and as_of_date=p_as_of_date for update;
  if reconciliation_uuid is not null then
    if length(btrim(coalesce(p_notes,'')))<3 then raise exception 'a reason is required to revise a reconciliation' using errcode='22023'; end if;
    insert into public.account_reconciliation_revisions(reconciliation_id,old_system_balance,old_actual_balance,new_system_balance,new_actual_balance,reason,changed_by)
    select id,system_balance,actual_balance,system_value,p_actual_balance,left(coalesce(p_notes,''),1000),actor from public.account_reconciliations where id=reconciliation_uuid;
    update public.account_reconciliations set system_balance=system_value,actual_balance=p_actual_balance,notes=coalesce(p_notes,''),reconciled_by=actor,reconciled_at=now() where id=reconciliation_uuid;
  else
    insert into public.account_reconciliations(account_id,as_of_date,system_balance,actual_balance,notes,reconciled_by)
    values(p_account_id,p_as_of_date,system_value,p_actual_balance,coalesce(p_notes,''),actor) returning id into reconciliation_uuid;
  end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'account.reconciled','account_reconciliation',reconciliation_uuid::text,jsonb_build_object('system_balance',system_value,'actual_balance',p_actual_balance,'difference',p_actual_balance-system_value));
  result_value:=jsonb_build_object('reconciliation_id',reconciliation_uuid,'system_balance',system_value::text,'actual_balance',p_actual_balance::text,'difference',(p_actual_balance-system_value)::text);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='save_account_reconciliation' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.save_account_reconciliation(uuid,date,numeric,text,uuid,text) from public,anon;
grant execute on function public.save_account_reconciliation(uuid,date,numeric,text,uuid,text) to authenticated;

create function public.reverse_finance_movement(p_movement_id uuid,p_transaction_date date,p_reason text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); original_row public.money_movements%rowtype; reverse_uuid uuid; result_value jsonb; pair_row public.money_movements%rowtype; pair_reverse_uuid uuid;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_transaction_date is null or length(btrim(coalesce(p_reason,'')))<3 then raise exception 'a reversal date and reason are required' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'reverse_finance_movement',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='reverse_finance_movement' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate reversal result missing' using errcode='23505'; end if; return result_value;
  end if;
  select * into original_row from public.money_movements where id=p_movement_id and movement_type<>'reversal' for update;
  if not found then raise exception 'movement was not found' using errcode='P0002'; end if;
  if original_row.movement_type in ('opening_balance') then raise exception 'use the opening balance correction workflow to reverse an opening balance' using errcode='55000'; end if;
  if original_row.movement_type in ('staff_salary_payment') then raise exception 'use the staff payment reversal workflow' using errcode='55000'; end if;
  if exists(select 1 from public.money_movements where movement_type='reversal' and original_transaction_id=original_row.id) then raise exception 'movement was already reversed' using errcode='23505'; end if;
  insert into public.money_movements(booking_id,account_id,movement_type,amount,payment_method,transaction_date,reference_number,notes,original_transaction_id,idempotency_key,created_by,expense_id,supplier_id,transfer_group_id)
  values(original_row.booking_id,original_row.account_id,'reversal',original_row.amount,original_row.payment_method,p_transaction_date,'','Reversal: '||btrim(p_reason),original_row.id,p_request_key,actor,original_row.expense_id,original_row.supplier_id,original_row.transfer_group_id) returning id into reverse_uuid;
  if original_row.movement_type in ('internal_transfer_in','internal_transfer_out') then
    select * into pair_row from public.money_movements where transfer_group_id=original_row.transfer_group_id and id<>original_row.id and movement_type<>'reversal' for update;
    if not found or exists(select 1 from public.money_movements where movement_type='reversal' and original_transaction_id=pair_row.id) then raise exception 'paired transfer cannot be safely reversed' using errcode='55000'; end if;
    insert into public.money_movements(booking_id,account_id,movement_type,amount,payment_method,transaction_date,reference_number,notes,original_transaction_id,idempotency_key,created_by,transfer_group_id)
    values(pair_row.booking_id,pair_row.account_id,'reversal',pair_row.amount,pair_row.payment_method,p_transaction_date,'','Paired transfer reversal: '||btrim(p_reason),pair_row.id,gen_random_uuid(),actor,pair_row.transfer_group_id) returning id into pair_reverse_uuid;
  end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'finance.movement_reversed','money_movement',reverse_uuid::text,jsonb_build_object('original_movement_id',original_row.id,'paired_reversal_id',pair_reverse_uuid,'reason',btrim(p_reason)));
  result_value:=jsonb_build_object('reversal_id',reverse_uuid,'paired_reversal_id',pair_reverse_uuid,'original_movement_id',original_row.id);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='reverse_finance_movement' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.reverse_finance_movement(uuid,date,text,uuid,text) from public,anon;
grant execute on function public.reverse_finance_movement(uuid,date,text,uuid,text) to authenticated;

create function public.get_finance_readiness()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  return jsonb_build_object('phase3_verified',coalesce((public.get_business_policy_status()->>'verification_status')='verified',false),
    'phase4_enabled',private.phase4_transactions_enabled(),'phase5_enabled',private.phase5_transactions_enabled(),
    'bill_bucket_exists',exists(select 1 from storage.buckets where id='sla-private-bills' and not public),
    'unallocated_expense_count',(select count(*) from public.expenses where status='incurred' and expense_classification='unallocated'));
end;
$$;
revoke all on function public.get_finance_readiness() from public,anon;
grant execute on function public.get_finance_readiness() to authenticated;

drop trigger if exists money_movements_no_duplicate_reference on public.money_movements;
create trigger money_movements_no_duplicate_reference before insert on public.money_movements
  for each row execute function private.reject_duplicate_financial_reference();

do $$
begin
  if to_regclass('public.suppliers') is null or to_regclass('public.expense_categories') is null
    or to_regclass('public.expense_items') is null or to_regclass('public.expense_attachments') is null
    or to_regclass('public.expense_allocations') is null or to_regclass('public.account_reconciliations') is null
    or to_regclass('public.account_reconciliation_revisions') is null then
    raise exception 'Phase 5 tables are incomplete; the migration marker was not written';
  end if;
  if to_regprocedure('public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)') is null
    or to_regprocedure('public.save_supplier(jsonb,uuid,text)') is null
    or to_regprocedure('public.set_supplier_active(uuid,boolean,text,uuid,text)') is null
    or to_regprocedure('public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)') is null
    or to_regprocedure('public.adjust_supplier_expense_amount(uuid,numeric,text,uuid,text)') is null
    or to_regprocedure('public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text)') is null
    or to_regprocedure('public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text)') is null
    or to_regprocedure('public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text)') is null
    or to_regprocedure('public.save_account_reconciliation(uuid,date,numeric,text,uuid,text)') is null
    or to_regprocedure('public.reverse_finance_movement(uuid,date,text,uuid,text)') is null
    or to_regprocedure('public.get_finance_readiness()') is null then
    raise exception 'Phase 5 RPCs are incomplete; the migration marker was not written';
  end if;
  if exists(select 1 from pg_class where oid in ('public.suppliers'::regclass,'public.expense_categories'::regclass,
    'public.expense_items'::regclass,'public.expense_attachments'::regclass,'public.expense_allocations'::regclass,
    'public.account_reconciliations'::regclass,'public.account_reconciliation_revisions'::regclass) and not relrowsecurity) then
    raise exception 'A Phase 5 table is missing RLS; the migration marker was not written';
  end if;
  if exists(
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname in ('suppliers','expense_categories','expense_items','expense_attachments','expense_allocations','account_reconciliations','account_reconciliation_revisions')
      and (has_table_privilege('anon',c.oid,'select') or has_table_privilege('anon',c.oid,'insert') or has_table_privilege('anon',c.oid,'update') or has_table_privilege('anon',c.oid,'delete')
        or has_table_privilege('authenticated',c.oid,'insert') or has_table_privilege('authenticated',c.oid,'update') or has_table_privilege('authenticated',c.oid,'delete'))
  ) then raise exception 'Phase 5 direct table privileges are too broad; the migration marker was not written'; end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='suppliers' and policyname='owner_read_suppliers' and roles=array['authenticated']::name[] and cmd='SELECT')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='expense_categories' and policyname='authenticated_read_expense_categories' and roles=array['authenticated']::name[] and cmd='SELECT')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='expense_items' and policyname='owner_read_expense_items' and roles=array['authenticated']::name[] and cmd='SELECT')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='expense_attachments' and policyname='owner_read_expense_attachments' and roles=array['authenticated']::name[] and cmd='SELECT')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='expense_allocations' and policyname='owner_read_expense_allocations' and roles=array['authenticated']::name[] and cmd='SELECT')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='account_reconciliations' and policyname='owner_read_account_reconciliations' and roles=array['authenticated']::name[] and cmd='SELECT')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='account_reconciliation_revisions' and policyname='owner_read_account_reconciliation_revisions' and roles=array['authenticated']::name[] and cmd='SELECT') then
    raise exception 'One or more Phase 5 RLS policies are missing; the migration marker was not written';
  end if;
  if exists(select 1 from (values
      ('public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)'),('public.save_supplier(jsonb,uuid,text)'),
      ('public.set_supplier_active(uuid,boolean,text,uuid,text)'),('public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)'),
      ('public.adjust_supplier_expense_amount(uuid,numeric,text,uuid,text)'),('public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text)'),
      ('public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text)'),
      ('public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text)'),('public.save_account_reconciliation(uuid,date,numeric,text,uuid,text)'),
      ('public.reverse_finance_movement(uuid,date,text,uuid,text)'),('public.get_finance_readiness()')
    ) as required(signature)
    where to_regprocedure(signature) is null or has_function_privilege('anon',signature,'execute')
      or not has_function_privilege('authenticated',signature,'execute')) then
    raise exception 'Phase 5 RPC permissions are invalid; the migration marker was not written';
  end if;
  if exists(select 1 from (values
      ('private.phase5_transactions_enabled()'),('private.payment_account_balance(uuid)'),('private.payment_account_balance_as_of(uuid,date)'),
      ('private.finance_payment_method_allowed(text)'),('private.reject_duplicate_financial_reference()'),('private.allocate_staff_wage(uuid)')
    ) as private_helpers(signature)
    where to_regprocedure(signature) is null or has_function_privilege('anon',signature,'execute') or has_function_privilege('authenticated',signature,'execute')) then
    raise exception 'A Phase 5 private helper is missing or executable by API roles; the migration marker was not written';
  end if;
  if not exists(select 1 from storage.buckets where id='sla-private-bills' and public=false and file_size_limit=10485760) then
    raise exception 'The private bill bucket is missing or incorrectly configured; the migration marker was not written';
  end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='sla_private_bills_owner_read' and cmd='SELECT')
    or not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='sla_private_bills_owner_insert' and cmd='INSERT')
    or not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='sla_private_bills_owner_delete_unreferenced' and cmd='DELETE') then
    raise exception 'Phase 5 Storage policies are incomplete; the migration marker was not written';
  end if;
  if not exists(select 1 from private.feature_gates where gate_name='phase5_financial_posting' and not enabled) then
    raise exception 'Phase 5 posting must remain disabled until owner acceptance; the migration marker was not written';
  end if;
end;
$$;

insert into public.app_schema_versions(version) values('20261227001500');
notify pgrst,'reload schema';
commit;
