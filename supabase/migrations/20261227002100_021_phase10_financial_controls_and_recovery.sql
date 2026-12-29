begin;

do $$
begin
  if not exists (select 1 from public.app_schema_versions where version = '20261227001900')
    or not exists (select 1 from public.app_schema_versions where version = '20261227002000') then
    raise exception 'Phase 8 repair marker 020 must be installed and verified before Phase 10';
  end if;
  if not exists (select 1 from public.app_schema_versions where version = '20261227001800') then
    raise exception 'Phase 9 marker 018 is required before Phase 10';
  end if;
  if not exists (select 1 from public.app_schema_versions where version = '20261227001600')
    or not exists (select 1 from public.app_schema_versions where version = '20261227001500') then
    raise exception 'Phase 5 and Phase 7 markers are required before Phase 10';
  end if;
  if exists (select 1 from public.app_schema_versions where version = '20261227002100') then
    raise exception 'Phase 10 marker 021 already exists; run verify_phase10.sql instead of reinstalling';
  end if;
  if to_regclass('public.financial_period_closures') is not null
    or to_regclass('public.expense_booking_allocation_sets') is not null
    or to_regclass('public.expense_booking_allocations') is not null
    or to_regprocedure('public.restore_archived_customer(uuid,integer,uuid,text)') is not null
    or to_regprocedure('public.close_financial_period(date,jsonb,jsonb,uuid,text)') is not null
    or to_regprocedure('public.reopen_financial_period(date,text,uuid,text)') is not null
    or to_regprocedure('public.allocate_expense_across_bookings(uuid,jsonb,text,uuid,text)') is not null
    or to_regprocedure('public.get_owner_movement_summary(date,date)') is not null
    or to_regprocedure('private.financial_period_is_closed(date)') is not null then
    raise exception 'Phase 10 objects exist without marker 021; stop for manual schema review';
  end if;
  if to_regclass('public.expenses') is null or to_regclass('public.expense_allocations') is null
    or to_regclass('public.accounts') is null or to_regclass('public.account_reconciliations') is null
    or to_regclass('public.customer_documents') is null or to_regclass('public.mutation_requests') is null
    or to_regclass('public.audit_logs') is null or to_regprocedure('private.active_owner(boolean)') is null
    or to_regprocedure('private.phase5_transactions_enabled()') is null then
    raise exception 'Phase 10 dependencies are incomplete; do not install';
  end if;
end;
$$;

create table public.financial_period_closures (
  id uuid primary key default gen_random_uuid(),
  period_start date not null check (extract(day from period_start) = 1),
  revision integer not null check (revision > 0),
  event_type text not null check (event_type in ('closed','reopened')),
  reconciliation_snapshot jsonb not null check (jsonb_typeof(reconciliation_snapshot) = 'object'),
  review_checklist jsonb not null check (jsonb_typeof(review_checklist) = 'object'),
  reason text not null default '' check (length(reason) <= 1000),
  request_key uuid not null,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  actor_id uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (period_start, revision),
  unique (actor_id, request_key),
  check (event_type <> 'reopened' or length(btrim(reason)) >= 5)
);
create index financial_period_closures_latest_idx on public.financial_period_closures(period_start, revision desc);
alter table public.financial_period_closures enable row level security;
revoke all on public.financial_period_closures from public, anon, authenticated;
grant select on public.financial_period_closures to authenticated;
create policy owner_read_financial_period_closures on public.financial_period_closures
  for select to authenticated using ((select private.active_owner()));

create table public.expense_booking_allocation_sets (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete restrict,
  revision integer not null check (revision > 0),
  total_amount numeric(16,2) not null check (total_amount > 0),
  allocation_reason text not null check (length(btrim(allocation_reason)) between 3 and 1000),
  request_key uuid not null,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (expense_id, revision),
  unique (created_by, request_key)
);
create index expense_booking_allocation_sets_latest_idx on public.expense_booking_allocation_sets(expense_id, revision desc);
create table public.expense_booking_allocations (
  id uuid primary key default gen_random_uuid(),
  allocation_set_id uuid not null references public.expense_booking_allocation_sets(id) on delete restrict,
  booking_id uuid not null references public.bookings(id) on delete restrict,
  amount numeric(16,2) not null check (amount > 0),
  allocation_basis text not null default 'owner-entered amount' check (allocation_basis = 'owner-entered amount'),
  created_at timestamptz not null default now(),
  unique (allocation_set_id, booking_id)
);
create index expense_booking_allocations_booking_idx on public.expense_booking_allocations(booking_id, allocation_set_id);
alter table public.expense_booking_allocation_sets enable row level security;
alter table public.expense_booking_allocations enable row level security;
revoke all on public.expense_booking_allocation_sets, public.expense_booking_allocations from public, anon, authenticated;
grant select on public.expense_booking_allocation_sets, public.expense_booking_allocations to authenticated;
create policy owner_read_expense_booking_allocation_sets on public.expense_booking_allocation_sets
  for select to authenticated using ((select private.active_owner()));
create policy owner_read_expense_booking_allocations on public.expense_booking_allocations
  for select to authenticated using ((select private.active_owner()));

create function private.financial_period_is_closed(p_business_date date)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select event_type = 'closed' from public.financial_period_closures
    where period_start = date_trunc('month', p_business_date)::date order by revision desc limit 1), false)
$$;
revoke all on function private.financial_period_is_closed(date) from public, anon, authenticated;

create function private.guard_closed_financial_period()
returns trigger language plpgsql security definer set search_path = '' as $$
declare old_value jsonb; new_value jsonb; business_date date; column_name text := tg_argv[1];
begin
  if tg_op in ('UPDATE','DELETE') then
    old_value := to_jsonb(old);
    if tg_argv[0] = 'timestamp_ist' then
      business_date := ((old_value ->> column_name)::timestamptz at time zone 'Asia/Kolkata')::date;
    else business_date := (old_value ->> column_name)::date; end if;
    if private.financial_period_is_closed(business_date) then
      raise exception 'financial period is closed; reopen it with an audited reason before changing records' using errcode = '55000';
    end if;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    new_value := to_jsonb(new);
    if tg_argv[0] = 'timestamp_ist' then
      business_date := ((new_value ->> column_name)::timestamptz at time zone 'Asia/Kolkata')::date;
    else business_date := (new_value ->> column_name)::date; end if;
    if private.financial_period_is_closed(business_date) then
      raise exception 'financial period is closed; reopen it with an audited reason before changing records' using errcode = '55000';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;
revoke all on function private.guard_closed_financial_period() from public, anon, authenticated;
create trigger expenses_closed_period_guard before insert or update or delete on public.expenses
  for each row execute function private.guard_closed_financial_period('date','incurred_date');
create trigger money_movements_closed_period_guard before insert or update or delete on public.money_movements
  for each row execute function private.guard_closed_financial_period('date','transaction_date');
create trigger booking_sessions_closed_period_guard before insert or update or delete on public.booking_sessions
  for each row execute function private.guard_closed_financial_period('timestamp_ist','starts_at');

create function private.guard_closed_reconciliation_period()
returns trigger language plpgsql security definer set search_path = '' as $$
declare old_period date; new_period date; first_period date; second_period date;
begin
  if tg_op <> 'INSERT' then old_period:=date_trunc('month',old.as_of_date)::date; end if;
  if tg_op <> 'DELETE' then new_period:=date_trunc('month',new.as_of_date)::date; end if;
  first_period:=case when old_period is null then new_period when new_period is null then old_period else least(old_period,new_period) end;
  second_period:=case when old_period is null or new_period is null or old_period=new_period then null else greatest(old_period,new_period) end;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(first_period::text,0));
  if second_period is not null then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(second_period::text,0)); end if;
  if (old_period is not null and private.financial_period_is_closed(old.as_of_date))
    or (new_period is not null and private.financial_period_is_closed(new.as_of_date)) then
    raise exception 'financial period is closed; reopen it with an audited reason before changing reconciliations' using errcode='55000';
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end;
$$;
revoke all on function private.guard_closed_reconciliation_period() from public, anon, authenticated;
create trigger account_reconciliations_closed_period_guard before insert or update or delete on public.account_reconciliations
  for each row execute function private.guard_closed_reconciliation_period();

create function private.guard_closed_booking_period()
returns trigger language plpgsql security definer set search_path = '' as $$
declare booking_uuid uuid;
begin
  booking_uuid:=case when tg_op='DELETE' then old.id else new.id end;
  if exists(select 1 from public.booking_sessions session where session.booking_id=booking_uuid
    and private.financial_period_is_closed((session.starts_at at time zone 'Asia/Kolkata')::date)) then
    raise exception 'booking has a session in a closed financial period; reopen it with an audited reason before changing the booking' using errcode='55000';
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end;
$$;
revoke all on function private.guard_closed_booking_period() from public, anon, authenticated;
create trigger bookings_closed_period_guard before update or delete on public.bookings
  for each row execute function private.guard_closed_booking_period();

create function private.reject_phase10_history_mutation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'Phase 10 allocation and closure history is append-only' using errcode = '55000';
end;
$$;
revoke all on function private.reject_phase10_history_mutation() from public, anon, authenticated;
create trigger financial_period_closures_append_only before update or delete on public.financial_period_closures
  for each row execute function private.reject_phase10_history_mutation();
create trigger expense_booking_allocation_sets_append_only before update or delete on public.expense_booking_allocation_sets
  for each row execute function private.reject_phase10_history_mutation();
create trigger expense_booking_allocations_append_only before update or delete on public.expense_booking_allocations
  for each row execute function private.reject_phase10_history_mutation();

create function public.close_financial_period(
  p_period_start date, p_reconciliation_snapshot jsonb, p_review_checklist jsonb,
  p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); prior public.financial_period_closures%rowtype; revision_value integer; result_value jsonb;
  current_month date := date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date;
  period_end date; authoritative_snapshot jsonb; active_account_count integer; reconciled_account_count integer; all_zero boolean;
begin
  if not private.active_owner() or coalesce(auth.jwt()->>'aal','') <> 'aal2' then raise exception 'Super Admin MFA is required' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 acceptance must pass before financial periods can be closed' using errcode='55000'; end if;
  if p_period_start is null or p_period_start <> date_trunc('month',p_period_start)::date or p_period_start >= current_month
    or jsonb_typeof(p_reconciliation_snapshot) is distinct from 'object' or jsonb_typeof(p_review_checklist) is distinct from 'object'
    or (p_review_checklist->>'accounts_reconciled') is distinct from 'true'
    or (p_review_checklist->>'missing_receipts_reviewed') is distinct from 'true'
    or (p_review_checklist->>'unpaid_obligations_reviewed') is distinct from 'true'
    or (p_review_checklist->>'unallocated_costs_reviewed') is distinct from 'true'
    or p_request_key is null or p_request_hash is null or p_request_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'month-end reconciliation, review acknowledgements, and a valid request are required' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_period_start::text,0));
  period_end := (p_period_start + interval '1 month')::date - 1;
  select count(account.id)::integer, count(reconciliation.id)::integer,
    coalesce(bool_and(reconciliation.id is not null and reconciliation.difference = 0
      and reconciliation.actual_balance = reconciliation.system_balance),false),
    jsonb_build_object('period_end',period_end,'accounts',coalesce(jsonb_agg(jsonb_build_object(
      'account_id',account.id,'reconciliation_code',reconciliation.reconciliation_code,
      'system_balance',reconciliation.system_balance::text,'actual_balance',reconciliation.actual_balance::text,
      'difference',reconciliation.difference::text) order by account.id) filter (where account.id is not null),'[]'::jsonb))
    into active_account_count,reconciled_account_count,all_zero,authoritative_snapshot
    from public.accounts account
    left join public.account_reconciliations reconciliation
      on reconciliation.account_id=account.id and reconciliation.as_of_date=period_end
    where account.active;
  if active_account_count = 0 or reconciled_account_count <> active_account_count or not all_zero
    or p_reconciliation_snapshot is distinct from authoritative_snapshot then
    raise exception 'every active account must have a matching zero-difference month-end reconciliation snapshot' using errcode='22023';
  end if;
  p_reconciliation_snapshot := authoritative_snapshot;
  select * into prior from public.financial_period_closures where actor_id=actor and request_key=p_request_key;
  if found then
    if prior.request_hash <> p_request_hash or prior.event_type <> 'closed' then raise exception 'idempotency key was used for a different financial period request' using errcode='23505'; end if;
    return jsonb_build_object('period_start',prior.period_start,'revision',prior.revision,'event_type',prior.event_type);
  end if;
  if (select event_type from public.financial_period_closures where period_start=p_period_start order by revision desc limit 1) = 'closed' then
    raise exception 'financial period is already closed' using errcode='55000';
  end if;
  select coalesce(max(revision),0)+1 into revision_value from public.financial_period_closures where period_start=p_period_start;
  insert into public.financial_period_closures(period_start,revision,event_type,reconciliation_snapshot,review_checklist,request_key,request_hash,actor_id)
    values(p_period_start,revision_value,'closed',p_reconciliation_snapshot,p_review_checklist,p_request_key,p_request_hash,actor);
  result_value:=jsonb_build_object('period_start',p_period_start,'revision',revision_value,'event_type','closed');
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(actor,'finance.period_closed','financial_period',p_period_start::text,result_value || jsonb_build_object('review_checklist',p_review_checklist));
  return result_value;
end;
$$;
revoke all on function public.close_financial_period(date,jsonb,jsonb,uuid,text) from public, anon;
grant execute on function public.close_financial_period(date,jsonb,jsonb,uuid,text) to authenticated;

create function public.reopen_financial_period(p_period_start date,p_reason text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); prior public.financial_period_closures%rowtype; revision_value integer; result_value jsonb;
begin
  if not private.active_owner() or coalesce(auth.jwt()->>'aal','') <> 'aal2' then raise exception 'Super Admin MFA is required' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 acceptance must pass before financial periods can be reopened' using errcode='55000'; end if;
  if p_period_start is null or p_period_start <> date_trunc('month',p_period_start)::date or length(btrim(coalesce(p_reason,''))) not between 5 and 1000
    or p_request_key is null or p_request_hash is null or p_request_hash !~ '^[0-9a-f]{64}$' then raise exception 'a closed month, reason, and valid request are required' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_period_start::text,0));
  select * into prior from public.financial_period_closures where actor_id=actor and request_key=p_request_key;
  if found then
    if prior.request_hash <> p_request_hash or prior.event_type <> 'reopened' then raise exception 'idempotency key was used for a different financial period request' using errcode='23505'; end if;
    return jsonb_build_object('period_start',prior.period_start,'revision',prior.revision,'event_type',prior.event_type);
  end if;
  if (select event_type from public.financial_period_closures where period_start=p_period_start order by revision desc limit 1) is distinct from 'closed' then
    raise exception 'financial period is not currently closed' using errcode='55000';
  end if;
  select coalesce(max(revision),0)+1 into revision_value from public.financial_period_closures where period_start=p_period_start;
  insert into public.financial_period_closures(period_start,revision,event_type,reconciliation_snapshot,review_checklist,reason,request_key,request_hash,actor_id)
    values(p_period_start,revision_value,'reopened','{}'::jsonb,'{}'::jsonb,btrim(p_reason),p_request_key,p_request_hash,actor);
  result_value:=jsonb_build_object('period_start',p_period_start,'revision',revision_value,'event_type','reopened');
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(actor,'finance.period_reopened','financial_period',p_period_start::text,result_value || jsonb_build_object('reason',btrim(p_reason)));
  return result_value;
end;
$$;
revoke all on function public.reopen_financial_period(date,text,uuid,text) from public, anon;
grant execute on function public.reopen_financial_period(date,text,uuid,text) to authenticated;

create function public.allocate_expense_across_bookings(
  p_expense_id uuid,p_allocations jsonb,p_reason text,p_request_key uuid,p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); expense_row public.expenses%rowtype; existing_set public.expense_booking_allocation_sets%rowtype;
  set_uuid uuid:=gen_random_uuid(); revision_value integer; total_value numeric(16,2); row_value jsonb; booking_uuid uuid;
begin
  if not private.active_owner() or coalesce(auth.jwt()->>'aal','') <> 'aal2' then raise exception 'Super Admin MFA is required' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 acceptance must pass before expense allocation' using errcode='55000'; end if;
  if p_allocations is null or jsonb_typeof(p_allocations) is distinct from 'array'
    or length(btrim(coalesce(p_reason,''))) not between 3 and 1000 or p_request_key is null or p_request_hash is null or p_request_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'two or more booking amounts, an allocation reason, and a valid request are required' using errcode='22023';
  end if;
  if jsonb_array_length(p_allocations) not between 2 and 100 then
    raise exception 'two or more booking amounts, an allocation reason, and a valid request are required' using errcode='22023';
  end if;
  select * into expense_row from public.expenses where id=p_expense_id and status='incurred' for update;
  if not found or expense_row.booking_id is not null or expense_row.expense_classification <> 'unallocated' then
    raise exception 'only an incurred, unallocated bill without an existing booking can be split across bookings' using errcode='22023';
  end if;
  if private.financial_period_is_closed(expense_row.incurred_date) then raise exception 'reopen the incurred month before changing its allocation' using errcode='55000'; end if;
  select * into existing_set from public.expense_booking_allocation_sets where created_by=actor and request_key=p_request_key;
  if found then
    if existing_set.request_hash <> p_request_hash then raise exception 'retry payload differs from the original allocation request' using errcode='23505'; end if;
    return jsonb_build_object('allocation_set_id',existing_set.id,'revision',existing_set.revision,'amount',existing_set.total_amount::text);
  end if;
  if exists(select 1 from jsonb_array_elements(p_allocations) as allocation_row(item)
      group by item->>'booking_id' having count(*)>1) then
    raise exception 'each booking can appear only once in an allocation' using errcode='22023';
  end if;
  total_value:=0;
  for row_value in select value from jsonb_array_elements(p_allocations) loop
    if coalesce(row_value->>'booking_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or coalesce(row_value->>'amount','') !~ '^[0-9]+(\.[0-9]{1,2})?$' then
      raise exception 'allocation booking IDs and positive paise amounts are invalid' using errcode='22023';
    end if;
    if (row_value->>'amount')::numeric<=0 or (row_value->>'amount')::numeric>99999999999999.99
      or (row_value->>'amount')::numeric<>round((row_value->>'amount')::numeric,2) then
      raise exception 'allocation booking IDs and positive paise amounts are invalid' using errcode='22023';
    end if;
    if not exists(select 1 from public.bookings where id=(row_value->>'booking_id')::uuid) then
      raise exception 'one or more booking records are unavailable' using errcode='22023';
    end if;
    total_value:=total_value+(row_value->>'amount')::numeric;
  end loop;
  total_value:=total_value::numeric(16,2);
  if total_value <> expense_row.amount then raise exception 'booking allocation amounts must equal the source bill exactly' using errcode='22023'; end if;
  select coalesce(max(revision),0)+1 into revision_value from public.expense_booking_allocation_sets where expense_id=p_expense_id;
  insert into public.expense_booking_allocation_sets(id,expense_id,revision,total_amount,allocation_reason,request_key,request_hash,created_by)
    values(set_uuid,p_expense_id,revision_value,total_value,btrim(p_reason),p_request_key,p_request_hash,actor);
  for row_value in select value from jsonb_array_elements(p_allocations) loop
    booking_uuid:=(row_value->>'booking_id')::uuid;
    insert into public.expense_booking_allocations(allocation_set_id,booking_id,amount)
      values(set_uuid,booking_uuid,(row_value->>'amount')::numeric(16,2));
  end loop;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(actor,'expense.allocated_across_bookings','expense',p_expense_id::text,jsonb_build_object('revision',revision_value,'total_amount',total_value,'booking_count',jsonb_array_length(p_allocations),'reason',btrim(p_reason)));
  return jsonb_build_object('allocation_set_id',set_uuid,'revision',revision_value,'amount',total_value::text);
end;
$$;
revoke all on function public.allocate_expense_across_bookings(uuid,jsonb,text,uuid,text) from public, anon;
grant execute on function public.allocate_expense_across_bookings(uuid,jsonb,text,uuid,text) to authenticated;

create function public.get_owner_movement_summary(p_from_date date,p_to_date date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare contribution_total numeric; withdrawal_total numeric; monthly_value jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if coalesce(auth.jwt()->>'aal','') <> 'aal2' then raise exception 'Super Admin MFA is required' using errcode='42501'; end if;
  if p_from_date is null or p_to_date is null or p_from_date>p_to_date or p_to_date-p_from_date>3660 then
    raise exception 'a valid owner movement date range is required' using errcode='22023';
  end if;
  with movement_rows as (
    select movement.transaction_date,
      case when movement.movement_type='owner_contribution' then movement.amount
        when movement.movement_type='reversal' and original.movement_type='owner_contribution' then -movement.amount else 0 end as contribution,
      case when movement.movement_type='owner_withdrawal' then movement.amount
        when movement.movement_type='reversal' and original.movement_type='owner_withdrawal' then -movement.amount else 0 end as withdrawal
    from public.money_movements movement
    left join public.money_movements original on original.id=movement.original_transaction_id
    where movement.transaction_date between p_from_date and p_to_date
      and (movement.movement_type in ('owner_contribution','owner_withdrawal')
        or (movement.movement_type='reversal' and original.movement_type in ('owner_contribution','owner_withdrawal')))
  )
  select coalesce(sum(contribution),0),coalesce(sum(withdrawal),0) into contribution_total,withdrawal_total from movement_rows;
  with movement_rows as (
    select date_trunc('month',movement.transaction_date)::date as month_start,
      case when movement.movement_type='owner_contribution' then movement.amount
        when movement.movement_type='reversal' and original.movement_type='owner_contribution' then -movement.amount else 0 end as contribution,
      case when movement.movement_type='owner_withdrawal' then movement.amount
        when movement.movement_type='reversal' and original.movement_type='owner_withdrawal' then -movement.amount else 0 end as withdrawal
    from public.money_movements movement
    left join public.money_movements original on original.id=movement.original_transaction_id
    where movement.transaction_date between p_from_date and p_to_date
      and (movement.movement_type in ('owner_contribution','owner_withdrawal')
        or (movement.movement_type='reversal' and original.movement_type in ('owner_contribution','owner_withdrawal')))
  ), monthly as (
    select month_start,sum(contribution) as contributions,sum(withdrawal) as withdrawals
    from movement_rows group by month_start
  )
  select coalesce(jsonb_agg(jsonb_build_object('month',month_start,'contributions',contributions::text,
      'withdrawals',withdrawals::text,'net',(contributions-withdrawals)::text) order by month_start),'[]'::jsonb)
    into monthly_value from monthly;
  return jsonb_build_object('period_start',p_from_date,'period_end',p_to_date,'contributions',contribution_total::text,
    'withdrawals',withdrawal_total::text,'net',(contribution_total-withdrawal_total)::text,'months',monthly_value);
end;
$$;
revoke all on function public.get_owner_movement_summary(date,date) from public, anon;
grant execute on function public.get_owner_movement_summary(date,date) to authenticated;

create function public.restore_archived_customer(p_customer_id uuid,p_expected_revision integer,p_request_key uuid,p_request_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); restored boolean; prior jsonb;
begin
  if not private.active_owner() or coalesce(auth.jwt()->>'aal','') <> 'aal2' then raise exception 'Super Admin MFA is required' using errcode='42501'; end if;
  if p_request_key is null or p_request_hash is null or p_request_hash !~ '^[0-9a-f]{64}$' then raise exception 'restore request is invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'restore_archived_customer',p_request_hash) then
    select result into prior from public.mutation_requests where actor_id=actor and operation='restore_archived_customer' and request_key=p_request_key;
    if prior is null then raise exception 'duplicate restore result is unavailable' using errcode='23505'; end if;
    return true;
  end if;
  update public.customers set archived_at=null,updated_at=now(),revision=revision+1
    where id=p_customer_id and archived_at is not null and revision=p_expected_revision returning true into restored;
  if not coalesce(restored,false) then raise exception 'customer changed or is unavailable' using errcode='40001'; end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id) values(actor,'customer.restored','customer',p_customer_id::text);
  update public.mutation_requests set result=jsonb_build_object('restored',true)
    where actor_id=actor and operation='restore_archived_customer' and request_key=p_request_key;
  return true;
end;
$$;
revoke all on function public.restore_archived_customer(uuid,integer,uuid,text) from public, anon;
grant execute on function public.restore_archived_customer(uuid,integer,uuid,text) to authenticated;

create or replace function public.begin_customer_document_issue(
  p_document_type text, p_customer_id uuid, p_booking_id uuid, p_transaction_id uuid,
  p_request_key uuid, p_request_hash text, p_customer_snapshot jsonb, p_data_snapshot jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); existing_row public.customer_documents%rowtype; booking_status_value text; movement_booking_id uuid; actual_customer_id uuid;
  prefix text; number_value text; document_uuid uuid; business_value jsonb; next_revision integer;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_document_type is null or p_document_type not in ('quotation','confirmation','receipt') or p_request_key is null
    or p_request_hash is null or p_request_hash !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(p_customer_snapshot) is distinct from 'object' or jsonb_typeof(p_data_snapshot) is distinct from 'object' then
    raise exception 'invalid customer document request' using errcode = '22023';
  end if;
  select * into existing_row from public.customer_documents where generated_by = actor and request_key = p_request_key;
  if found then
    if existing_row.request_hash <> p_request_hash then raise exception 'document retry payload does not match the original request' using errcode = '23505'; end if;
    return jsonb_build_object('id',existing_row.id,'document_number',existing_row.document_number,'object_path',existing_row.object_path,'status',existing_row.status,
      'customer_snapshot',existing_row.customer_snapshot,'business_snapshot',existing_row.business_snapshot,'data_snapshot',existing_row.data_snapshot);
  end if;
  if p_document_type = 'receipt' then
    select movement.booking_id, booking.customer_id into movement_booking_id, actual_customer_id
      from public.money_movements movement join public.bookings booking on booking.id=movement.booking_id
      where movement.id=p_transaction_id and movement.movement_type in ('customer_advance','customer_payment','refund');
    if not found or movement_booking_id is distinct from p_booking_id or actual_customer_id is distinct from p_customer_id then
      raise exception 'receipt source is not a posted customer transaction for this booking' using errcode='22023';
    end if;
    select * into existing_row from public.customer_documents where transaction_id=p_transaction_id and document_type='receipt';
    if found then return jsonb_build_object('id',existing_row.id,'document_number',existing_row.document_number,'object_path',existing_row.object_path,'status',existing_row.status,
      'customer_snapshot',existing_row.customer_snapshot,'business_snapshot',existing_row.business_snapshot,'data_snapshot',existing_row.data_snapshot); end if;
    prefix:='SLA-RCP-';
  else
    select booking.booking_status,booking.customer_id into booking_status_value,actual_customer_id from public.bookings booking where booking.id=p_booking_id for update;
    if not found or actual_customer_id is distinct from p_customer_id
      or not exists(select 1 from public.booking_sessions session where session.booking_id=p_booking_id) then
      raise exception 'document source booking or customer is unavailable' using errcode='22023';
    end if;
    if p_document_type='quotation' and exists(select 1 from public.bookings booking where booking.id=p_booking_id and booking.pricing_snapshot->>'status'='incomplete_draft') then
      raise exception 'quotation requires complete session and pricing information' using errcode='22023';
    end if;
    if p_document_type='confirmation' and booking_status_value not in ('confirmed','in_progress','completed') then
      raise exception 'booking confirmation document requires an eligible confirmed booking' using errcode='22023';
    end if;
    prefix:=case when p_document_type='quotation' then 'SLA-QTN-' else 'SLA-BCF-' end;
  end if;
  select jsonb_build_object('business_name',business_name,'owner_name',owner_name,'phone_primary',phone_primary,
    'phone_secondary',phone_secondary,'website',website,'tagline',tagline,'logo_object_path',logo_object_path,
    'timezone',timezone,'currency',currency,'quotation_valid_days',quotation_valid_days,'customer_terms',customer_terms)
    into business_value from public.business_settings where singleton;
  if business_value is null then raise exception 'business document settings are unavailable' using errcode='55000'; end if;
  if p_document_type in ('quotation','confirmation') then
    select coalesce(max(revision),0)+1 into next_revision from public.customer_documents where booking_id=p_booking_id and document_type=p_document_type;
  else next_revision:=1; end if;
  document_uuid:=gen_random_uuid();
  number_value:=prefix||lpad(nextval('private.customer_document_number_sequence')::text,6,'0');
  insert into public.customer_documents(id,document_type,document_number,revision,customer_id,booking_id,transaction_id,
    request_key,request_hash,customer_snapshot,business_snapshot,data_snapshot,object_path,generated_by)
  values(document_uuid,p_document_type,number_value,next_revision,p_customer_id,p_booking_id,p_transaction_id,
    p_request_key,p_request_hash,p_customer_snapshot,business_value,p_data_snapshot,actor::text||'/'||document_uuid::text||'.pdf',actor);
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(actor,'customer_document.issued','customer_document',document_uuid::text,jsonb_build_object('document_type',p_document_type,'revision',next_revision));
  return jsonb_build_object('id',document_uuid,'document_number',number_value,'object_path',actor::text||'/'||document_uuid::text||'.pdf','status','pending',
    'customer_snapshot',p_customer_snapshot,'business_snapshot',business_value,'data_snapshot',p_data_snapshot);
end;
$$;
revoke all on function public.begin_customer_document_issue(text,uuid,uuid,uuid,uuid,text,jsonb,jsonb) from public, anon;
grant execute on function public.begin_customer_document_issue(text,uuid,uuid,uuid,uuid,text,jsonb,jsonb) to authenticated;

do $$
begin
  if not (select relrowsecurity from pg_class where oid='public.financial_period_closures'::regclass)
    or not (select relrowsecurity from pg_class where oid='public.expense_booking_allocation_sets'::regclass)
    or not (select relrowsecurity from pg_class where oid='public.expense_booking_allocations'::regclass) then
    raise exception 'Phase 10 RLS is incomplete; marker 021 was not written';
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='financial_period_closures'
      and policyname='owner_read_financial_period_closures' and roles=array['authenticated']::name[] and cmd='SELECT'
      and qual like '%private.active_owner%')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='expense_booking_allocation_sets'
      and policyname='owner_read_expense_booking_allocation_sets' and roles=array['authenticated']::name[] and cmd='SELECT'
      and qual like '%private.active_owner%')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='expense_booking_allocations'
      and policyname='owner_read_expense_booking_allocations' and roles=array['authenticated']::name[] and cmd='SELECT'
      and qual like '%private.active_owner%') then
    raise exception 'Phase 10 owner read policies are incomplete; marker 021 was not written';
  end if;
  if exists(select 1 from unnest(array[
      'expenses_closed_period_guard','money_movements_closed_period_guard','booking_sessions_closed_period_guard',
      'bookings_closed_period_guard','account_reconciliations_closed_period_guard',
      'financial_period_closures_append_only','expense_booking_allocation_sets_append_only','expense_booking_allocations_append_only'
    ]) required(name) where not exists(
      select 1 from pg_trigger trigger_row join pg_class relation_row on relation_row.oid=trigger_row.tgrelid
      join pg_namespace schema_row on schema_row.oid=relation_row.relnamespace
      where not trigger_row.tgisinternal and schema_row.nspname='public' and trigger_row.tgname=required.name and trigger_row.tgenabled='O')) then
    raise exception 'Phase 10 period guards or append-only triggers are incomplete; marker 021 was not written';
  end if;
  if has_table_privilege('anon','public.financial_period_closures','select')
    or has_table_privilege('authenticated','public.financial_period_closures','insert')
    or has_table_privilege('authenticated','public.expense_booking_allocation_sets','insert')
    or has_table_privilege('authenticated','public.expense_booking_allocations','insert') then
    raise exception 'Phase 10 direct table privileges are too broad; marker 021 was not written';
  end if;
  if has_function_privilege('anon','public.close_financial_period(date,jsonb,jsonb,uuid,text)','execute')
    or not has_function_privilege('authenticated','public.close_financial_period(date,jsonb,jsonb,uuid,text)','execute')
    or has_function_privilege('anon','public.reopen_financial_period(date,text,uuid,text)','execute')
    or not has_function_privilege('authenticated','public.reopen_financial_period(date,text,uuid,text)','execute')
    or has_function_privilege('anon','public.allocate_expense_across_bookings(uuid,jsonb,text,uuid,text)','execute')
    or not has_function_privilege('authenticated','public.allocate_expense_across_bookings(uuid,jsonb,text,uuid,text)','execute')
    or has_function_privilege('anon','public.get_owner_movement_summary(date,date)','execute')
    or not has_function_privilege('authenticated','public.get_owner_movement_summary(date,date)','execute')
    or has_function_privilege('anon','public.restore_archived_customer(uuid,integer,uuid,text)','execute')
    or not has_function_privilege('authenticated','public.restore_archived_customer(uuid,integer,uuid,text)','execute') then
    raise exception 'Phase 10 function permissions are invalid; marker 021 was not written';
  end if;
  insert into public.app_schema_versions(version) values ('20261227002100');
end;
$$;

notify pgrst, 'reload schema';
commit;
