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


commit;
