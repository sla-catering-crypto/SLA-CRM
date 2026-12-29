-- Phase 8 hotfix: repair the invalid monthly budget end-date interval.
-- Replaces only the summary RPC; budget and financial records are untouched.
begin;

do $$
begin
  if not exists(select 1 from public.app_schema_versions where version='20261227001700')
     or not exists(select 1 from public.app_schema_versions where version='20261227001800') then
    raise exception 'Phase 8 marker 017 and Phase 9 marker 018 must be present before this repair';
  end if;
  if exists(select 1 from public.app_schema_versions where version='20261227001900') then
    raise exception 'Budget summary repair marker 019 already exists; run the read-only verifier';
  end if;
  if to_regprocedure('public.get_monthly_budget_summary(integer,integer)') is null then
    raise exception 'Budget summary RPC is missing; stop and review Phase 8 migration state';
  end if;
  if position('interval ''1 month-1 day''' in pg_get_functiondef('public.get_monthly_budget_summary(integer,integer)'::regprocedure))=0 then
    raise exception 'Budget summary RPC does not match the known broken definition; stop for schema review';
  end if;
end;
$$;
create or replace function public.get_monthly_budget_summary(p_year integer,p_month integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); budget_row public.monthly_budgets%rowtype; start_day date; end_day date; total numeric(16,2):=0; paid numeric(16,2):=0; allocated numeric(16,2):=0; category_json jsonb; actual numeric(16,2):=0;
begin
  if coalesce(auth.role(),'')<>'service_role' and (not private.active_owner() or coalesce(auth.jwt()->>'aal','')<>'aal2') then raise exception 'owner MFA required' using errcode='42501'; end if;
  if p_year not between 2000 and 2200 or p_month not between 1 and 12 then raise exception 'budget month is invalid' using errcode='22023'; end if;
  start_day:=make_date(p_year,p_month,1); end_day:=((start_day + interval '1 month')::date - 1);
  select * into budget_row from public.monthly_budgets where budget_year=p_year and budget_month=p_month;
  with eligible as (
    select e.id,e.amount,e.category_id,coalesce(nullif(e.category,''),'Uncategorized') as category_label,
      case when e.source_type='supplier_purchase' then coalesce(e.purchase_date,e.incurred_date)
        when e.source_type='booking_staff' then coalesce(staff.work_date,e.incurred_date)
        else e.incurred_date end as budget_date
    from public.expenses e left join public.booking_staff staff on e.source_type='booking_staff' and staff.id=e.source_id
    where e.status='incurred' and coalesce(e.expense_classification,'')<>'asset_purchase'
  ), month_expenses as (
    select * from eligible where budget_date between start_day and end_day
  ), settlement as (
    select coalesce(m.expense_id,original.expense_id) as expense_id,
      sum(case when m.movement_type in ('supplier_payment','staff_salary_payment') then m.amount
        when m.movement_type='reversal' and original.movement_type in ('supplier_payment','staff_salary_payment') then -m.amount else 0 end)::numeric(16,2) as paid
    from public.money_movements m left join public.money_movements original on original.id=m.original_transaction_id
    where m.movement_type in ('supplier_payment','staff_salary_payment','reversal') group by coalesce(m.expense_id,original.expense_id)
  )
  select coalesce(sum(e.amount),0)::numeric(16,2),coalesce(sum(least(e.amount,greatest(coalesce(s.paid,0),0))),0)::numeric(16,2)
    into total,paid from month_expenses e left join settlement s on s.expense_id=e.id;
  select coalesce(sum(allocated_amount),0)::numeric(16,2) into allocated from public.budget_allocations where budget_id=budget_row.id;
  with eligible as (
    select e.id,e.amount,e.category_id,coalesce(c.label,nullif(e.category,''),'Uncategorized') as category_label,
      case when e.source_type='supplier_purchase' then coalesce(e.purchase_date,e.incurred_date)
        when e.source_type='booking_staff' then coalesce(staff.work_date,e.incurred_date) else e.incurred_date end as budget_date
    from public.expenses e left join public.expense_categories c on c.id=e.category_id
      left join public.booking_staff staff on e.source_type='booking_staff' and staff.id=e.source_id
    where e.status='incurred' and coalesce(e.expense_classification,'')<>'asset_purchase'
  ), month_expenses as (select * from eligible where budget_date between start_day and end_day),
  settlement as (
    select coalesce(m.expense_id,original.expense_id) as expense_id,
      sum(case when m.movement_type in ('supplier_payment','staff_salary_payment') then m.amount
        when m.movement_type='reversal' and original.movement_type in ('supplier_payment','staff_salary_payment') then -m.amount else 0 end)::numeric(16,2) as paid
    from public.money_movements m left join public.money_movements original on original.id=m.original_transaction_id
    where m.movement_type in ('supplier_payment','staff_salary_payment','reversal') group by coalesce(m.expense_id,original.expense_id)
  ), grouped as (
    select e.category_id,e.category_label,sum(e.amount)::numeric(16,2) as incurred,
      sum(least(e.amount,greatest(coalesce(s.paid,0),0)))::numeric(16,2) as paid
    from month_expenses e left join settlement s on s.expense_id=e.id group by e.category_id,e.category_label
  ), categories as (
    select coalesce(g.category_id,a.category_id) as category_id,coalesce(g.category_label,c.label,'Unbudgeted category') as label,
      coalesce(a.allocated_amount,0)::numeric(16,2) as allocated,coalesce(g.incurred,0)::numeric(16,2) as incurred,
      coalesce(g.paid,0)::numeric(16,2) as paid
    from grouped g full join public.budget_allocations a on a.budget_id=budget_row.id and a.category_id=g.category_id
      left join public.expense_categories c on c.id=a.category_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('category_id',category_id,'label',label,'allocated',allocated::text,'incurred',incurred::text,
    'paid',paid::text,'pending',greatest(incurred-paid,0)::text,'remaining',(allocated-incurred)::text,
    'utilization_percent',case when allocated=0 and incurred>0 then null when allocated=0 then null else round(incurred/allocated*100,2) end)
    order by label),'[]'::jsonb) into category_json from categories;
  return jsonb_build_object('configured',budget_row.id is not null,'budget_id',budget_row.id,'year',p_year,'month',p_month,
    'status',budget_row.status,'revision',budget_row.revision,'budget_total',case when budget_row.id is null then null else budget_row.total_amount::text end,
    'allocated_total',allocated::text,'unallocated_planned',case when budget_row.id is null then null else (budget_row.total_amount-allocated)::text end,
    'incurred_total',total::text,'paid_total',paid::text,'pending_total',greatest(total-paid,0)::text,
    'remaining',case when budget_row.id is null then null else (budget_row.total_amount-total)::text end,
    'overspending',case when budget_row.id is null then null else greatest(total-budget_row.total_amount,0)::text end,
    'utilization_percent',case when budget_row.id is null or budget_row.total_amount=0 then null else round(total/budget_row.total_amount*100,2) end,
    'categories',category_json);
end;
$$;
revoke all on function public.get_monthly_budget_summary(integer,integer) from public,anon;
grant execute on function public.get_monthly_budget_summary(integer,integer) to authenticated;


do $$
begin
  if position('interval ''1 month-1 day''' in pg_get_functiondef('public.get_monthly_budget_summary(integer,integer)'::regprocedure))>0
     or has_function_privilege('anon','public.get_monthly_budget_summary(integer,integer)','execute')
     or not has_function_privilege('authenticated','public.get_monthly_budget_summary(integer,integer)','execute') then
    raise exception 'Budget summary repair verification failed; marker was not written';
  end if;
end;
$$;

insert into public.app_schema_versions(version) values('20261227001900');
notify pgrst,'reload schema';
commit;