begin;

do $$
begin
  if to_regclass('public.app_schema_versions') is null
    or not exists (select 1 from public.app_schema_versions where version = '20261227001500') then
    raise exception 'Phase 5 marker 015 is required before the Phase 11 dashboard summary';
  end if;
  if not exists (select 1 from public.app_schema_versions where version = '20261228002200') then
    raise exception 'Performance migration 022 is required before dashboard summary migration 023';
  end if;
  if exists (select 1 from public.app_schema_versions where version = '20261228002300') then
    raise exception 'Performance migration 023 is already marked; run performance_verify.sql instead';
  end if;
  if to_regprocedure('public.get_dashboard_finance_summary(date,date)') is not null then
    raise exception 'Dashboard summary RPC already exists without marker 023; review its definition before continuing';
  end if;
  if to_regclass('public.bookings') is null or to_regclass('public.booking_sessions') is null
    or to_regclass('public.money_movements') is null or to_regclass('public.expenses') is null
    or to_regclass('public.expense_allocations') is null then
    raise exception 'A dashboard finance summary dependency is missing; run performance_preflight.sql';
  end if;
  if to_regprocedure('private.active_owner(boolean)') is null then
    raise exception 'private.active_owner(boolean) is missing; stop for hosted security review';
  end if;
  if exists (
    select 1
    from (values
      ('bookings','id'),('bookings','booking_status'),('bookings','pricing_snapshot'),
      ('booking_sessions','id'),('booking_sessions','booking_id'),('booking_sessions','session_status'),
      ('booking_sessions','starts_at'),('booking_sessions','pricing_mode'),('booking_sessions','billable_plates'),
      ('booking_sessions','plate_rate'),('booking_sessions','fixed_fee'),
      ('money_movements','id'),('money_movements','booking_id'),('money_movements','expense_id'),
      ('money_movements','movement_type'),('money_movements','transaction_code'),('money_movements','transaction_date'),
      ('money_movements','amount'),('money_movements','original_transaction_id'),('money_movements','counterparty_name'),
      ('expenses','id'),('expenses','amount'),('expenses','incurred_date'),('expenses','source_type'),
      ('expenses','expense_classification'),('expenses','status'),
      ('expense_allocations','booking_session_id'),('expense_allocations','amount')
    ) required(table_name, column_name)
    where not exists (
      select 1 from pg_attribute column_row
      where column_row.attrelid = to_regclass('public.' || required.table_name)
        and column_row.attname = required.column_name
        and column_row.attnum > 0 and not column_row.attisdropped
    )
  ) then
    raise exception 'A dashboard finance summary column is missing; stop for hosted schema review';
  end if;
end;
$$;

create function public.get_dashboard_finance_summary(p_start_date date, p_end_date date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare summary jsonb;
begin
  -- This is a private dashboard read model. It returns summaries and five recent
  -- movements only; owner MFA is rechecked by the database on every invocation.
  if not private.active_owner(true) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_start_date is null or p_end_date is null or p_start_date > p_end_date then
    raise exception 'invalid reporting period' using errcode = '22023';
  end if;

  with signed_movements as (
    select movement.id, coalesce(movement.booking_id, original.booking_id) as booking_id,
      movement.expense_id, movement.movement_type,
      movement.transaction_code, movement.transaction_date, movement.amount,
      original.movement_type as original_movement_type,
      case
        when movement.movement_type in ('opening_balance','customer_advance','customer_payment','owner_contribution','other_income','internal_transfer_in') then movement.amount
        when movement.movement_type in ('refund','staff_salary_payment','supplier_payment','owner_withdrawal','other_expense','internal_transfer_out') then -movement.amount
        when movement.movement_type = 'reversal' and original.movement_type in ('opening_balance','customer_advance','customer_payment','owner_contribution','other_income','internal_transfer_in') then -movement.amount
        when movement.movement_type = 'reversal' and original.movement_type in ('refund','staff_salary_payment','supplier_payment','owner_withdrawal','other_expense','internal_transfer_out') then movement.amount
        else 0::numeric
      end as signed_amount
    from public.money_movements movement
    left join public.money_movements original on original.id = movement.original_transaction_id
    where movement.transaction_date <= p_end_date
  ),
  period_sessions as (
    select session.id, session.booking_id,
      case when session.pricing_mode = 'per_plate'
        then session.plate_rate * session.billable_plates
        else session.fixed_fee end as earned_amount
    from public.booking_sessions session
    where session.session_status = 'completed'
      and (session.starts_at at time zone 'Asia/Kolkata')::date between p_start_date and p_end_date
  ),
  customer_balances as (
    select booking.id,
      greatest(coalesce(nullif(booking.pricing_snapshot ->> 'grand_total_pre_tax', '')::numeric, 0)
        - coalesce(sum(movement.signed_amount) filter (
          where movement.movement_type in ('customer_advance','customer_payment','refund')
             or (movement.movement_type = 'reversal' and movement.original_movement_type in ('customer_advance','customer_payment','refund'))
        ), 0), 0) as outstanding
    from public.bookings booking
    left join signed_movements movement on movement.booking_id = booking.id
    where booking.booking_status in ('confirmed','in_progress','completed')
    group by booking.id, booking.pricing_snapshot
  ),
  expense_payments as (
    select movement.expense_id,
      sum(case
        when movement.movement_type = 'supplier_payment' then movement.amount
        when movement.movement_type = 'reversal' and movement.original_movement_type = 'supplier_payment' then -movement.amount
        else 0::numeric end) as supplier_paid,
      sum(case
        when movement.movement_type = 'staff_salary_payment' then movement.amount
        when movement.movement_type = 'reversal' and movement.original_movement_type = 'staff_salary_payment' then -movement.amount
        else 0::numeric end) as staff_paid
    from signed_movements movement
    where movement.expense_id is not null
    group by movement.expense_id
  ),
  period_expenses as (
    select expense.id, expense.amount, expense.incurred_date, expense.source_type,
      expense.expense_classification, expense.due_date, expense.supplier_name_snapshot,
      coalesce(payment.supplier_paid, 0) as supplier_paid,
      coalesce(payment.staff_paid, 0) as staff_paid
    from public.expenses expense
    left join expense_payments payment on payment.expense_id = expense.id
    where expense.status = 'incurred' and expense.incurred_date <= p_end_date
  ),
  recent_movements as (
    select movement.id, movement.transaction_code, movement.transaction_date, movement.movement_type,
      movement.amount, movement.counterparty_name
    from public.money_movements movement
    where movement.transaction_date between p_start_date and p_end_date
    order by movement.transaction_date desc, movement.id desc
    limit 5
  )
  select pg_catalog.jsonb_build_object(
    'earned_revenue', coalesce((select sum(session.earned_amount) from period_sessions session), 0)::text,
    'incurred_expenses', coalesce((select sum(expense.amount) from period_expenses expense where expense.incurred_date between p_start_date and p_end_date), 0)::text,
    'operating_result', (
      coalesce((select sum(session.earned_amount) from period_sessions session), 0)
      - coalesce((
        select sum(allocation.amount)
        from public.expense_allocations allocation
        join period_sessions session on session.id = allocation.booking_session_id
      ), 0)
      - coalesce((select sum(expense.amount) from period_expenses expense
        where expense.expense_classification = 'general_operating'
          and expense.incurred_date between p_start_date and p_end_date), 0)
    )::text,
    'customer_outstanding', coalesce((select sum(balance.outstanding) from customer_balances balance), 0)::text,
    'supplier_outstanding', coalesce((select sum(greatest(expense.amount - expense.supplier_paid, 0))
      from period_expenses expense where expense.source_type = 'supplier_purchase'), 0)::text,
    'staff_outstanding', coalesce((select sum(greatest(expense.amount - expense.staff_paid, 0))
      from period_expenses expense where expense.source_type = 'booking_staff'), 0)::text,
    'movements', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', movement.id,
      'transaction_code', movement.transaction_code,
      'transaction_date', movement.transaction_date,
      'movement_type', movement.movement_type,
      'amount', movement.amount::text,
      'counterparty_name', movement.counterparty_name
    ) order by movement.transaction_date desc, movement.id desc) from recent_movements movement), '[]'::jsonb)
  ) into summary;

  return summary;
end;
$$;

revoke all on function public.get_dashboard_finance_summary(date,date) from public, anon;
grant execute on function public.get_dashboard_finance_summary(date,date) to authenticated;

do $$
begin
  if has_function_privilege('anon', 'public.get_dashboard_finance_summary(date,date)', 'execute')
    or not has_function_privilege('authenticated', 'public.get_dashboard_finance_summary(date,date)', 'execute') then
    raise exception 'Dashboard finance summary RPC permissions are invalid; migration marker was not written';
  end if;
  insert into public.app_schema_versions(version) values ('20261228002300');
end;
$$;

notify pgrst, 'reload schema';
commit;
