begin;

do $$ begin
  if exists(select 1 from public.app_schema_versions where version='20261227001700') or to_regprocedure('public.get_monthly_budget_summary(integer,integer)') is not null then
    raise exception 'Phase 8 budget RPC stage already exists; verify before continuing';
  end if;
  if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('notifications','notification_preferences','push_subscriptions','notification_jobs','notification_deliveries','monthly_budgets','budget_allocations','budget_revisions','budget_alerts') and c.relrowsecurity)=9 then null;
    else raise exception 'Phase 8 table stage is incomplete; verify before continuing'; end if;
end; $$;

create function public.get_monthly_budget_summary(p_year integer,p_month integer)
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
  select coalesce(jsonb_agg(jsonb_build_object(
    'category_id',category_row.category_id,'label',category_row.label,'allocated',category_row.allocated::text,'incurred',category_row.incurred::text,
    'paid',category_row.paid::text,'pending',greatest(category_row.incurred-category_row.paid,0)::text,'remaining',(category_row.allocated-category_row.incurred)::text,
    'utilization_percent',case when category_row.allocated=0 and category_row.incurred>0 then null when category_row.allocated=0 then null else round(category_row.incurred/category_row.allocated*100,2) end)
    order by category_row.label),'[]'::jsonb) into category_json from categories category_row;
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

create function public.save_monthly_budget(p_budget jsonb,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); target_id uuid; budget_row public.monthly_budgets%rowtype; current_revision integer; amount_text text; amount_value numeric(16,2); year_value integer; month_value integer; note_value text; reason_value text; allocation_total numeric(16,2); result_value jsonb; allocations_value jsonb; row_value jsonb; category_uuid uuid; allocation_amount numeric(16,2);
begin
  if not private.active_owner() or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'owner MFA required' using errcode='42501'; end if;
  if not public.claim_mutation_request(p_request_key,'save_monthly_budget',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='save_monthly_budget' and request_key=p_request_key;
    if result_value is null then raise exception 'budget request result is unavailable' using errcode='23505'; end if; return result_value;
  end if;
  year_value:=(p_budget->>'year')::integer; month_value:=(p_budget->>'month')::integer; amount_text:=coalesce(p_budget->>'total_amount','');
  if amount_text !~ '^(0|[1-9][0-9]{0,13})(\.[0-9]{1,2})?$' then raise exception 'budget total must be a non-negative INR amount with at most two decimal places' using errcode='22023'; end if;
  amount_value:=amount_text::numeric(16,2);
  note_value:=coalesce(p_budget->>'notes',''); reason_value:=btrim(coalesce(p_budget->>'reason','')); allocations_value:=coalesce(p_budget->'allocations','[]'::jsonb);
  if year_value not between 2000 and 2200 or month_value not between 1 and 12 or amount_value<0
    or length(note_value)>2000 or length(reason_value)<3 or jsonb_typeof(allocations_value)<>'array' then raise exception 'budget details are invalid' using errcode='22023'; end if;
  if p_budget ? 'id' then
    target_id:=(p_budget->>'id')::uuid;
    select * into budget_row from public.monthly_budgets where id=target_id for update;
    if not found then raise exception 'budget was not found' using errcode='P0002'; end if;
    current_revision:=(p_budget->>'expected_revision')::integer;
    if budget_row.revision<>current_revision then raise exception 'budget changed; reload it before saving' using errcode='40001'; end if;
    if budget_row.status='superseded' then raise exception 'superseded budgets cannot be edited' using errcode='55000'; end if;
  else
    insert into public.monthly_budgets(budget_year,budget_month,total_amount,notes,created_by,updated_by)
      values(year_value,month_value,amount_value,note_value,actor,actor) returning * into budget_row;
    target_id:=budget_row.id; current_revision:=0;
  end if;
  if exists(select 1 from jsonb_array_elements(allocations_value) x where coalesce(x->>'category_id','') !~* '^[0-9a-f-]{36}$'
    or coalesce(x->>'amount','') !~ '^(0|[1-9][0-9]{0,13})(\.[0-9]{1,2})?$') then raise exception 'category allocation is invalid' using errcode='22023'; end if;
  if (select count(*) from jsonb_array_elements(allocations_value))<>(select count(distinct value->>'category_id') from jsonb_array_elements(allocations_value)) then
    raise exception 'a category can appear only once in a budget' using errcode='22023'; end if;
  select coalesce(sum((value->>'amount')::numeric),0)::numeric(16,2) into allocation_total from jsonb_array_elements(allocations_value);
  if allocation_total>amount_value then raise exception 'category allocations exceed the approved total budget' using errcode='22023'; end if;
  if exists(select 1 from jsonb_array_elements(allocations_value) x left join public.expense_categories c on c.id=(x->>'category_id')::uuid where c.id is null or not c.active) then
    raise exception 'budget category is unavailable' using errcode='22023'; end if;
  if current_revision>0 then
    insert into public.budget_revisions(budget_id,revision,reason,snapshot,changed_by)
      values(target_id,current_revision+1,btrim(reason_value),jsonb_build_object('year',year_value,'month',month_value,
        'total_amount',amount_value::text,'notes',note_value,'status','draft','allocations',allocations_value),actor);
  end if;
  delete from public.budget_allocations where budget_id=target_id;
  for row_value in select value from jsonb_array_elements(allocations_value) loop
    category_uuid:=(row_value->>'category_id')::uuid; allocation_amount:=(row_value->>'amount')::numeric(16,2);
    insert into public.budget_allocations(budget_id,category_id,allocated_amount) values(target_id,category_uuid,allocation_amount);
  end loop;
  update public.monthly_budgets set budget_year=year_value,budget_month=month_value,total_amount=amount_value,notes=note_value,
    status=case when current_revision=0 then 'draft' else 'draft' end,approved_by=null,approved_at=null,
    revision=revision+case when current_revision=0 then 0 else 1 end,updated_by=actor,updated_at=now() where id=target_id returning * into budget_row;
  if current_revision=0 then
    insert into public.budget_revisions(budget_id,revision,reason,snapshot,changed_by) values(target_id,1,btrim(reason_value),
      jsonb_build_object('year',year_value,'month',month_value,'total_amount',amount_value::text,'notes',note_value,'allocations',allocations_value),actor);
  end if;
  result_value:=jsonb_build_object('budget_id',target_id,'revision',budget_row.revision,'status',budget_row.status);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='save_monthly_budget' and request_key=p_request_key;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,case when current_revision=0 then 'budget.created' else 'budget.revised' end,'monthly_budget',target_id::text,
    jsonb_build_object('year',year_value,'month',month_value,'revision',budget_row.revision,'reason',reason_value));
  return result_value;
end;
$$;
revoke all on function public.save_monthly_budget(jsonb,uuid,text) from public,anon;
grant execute on function public.save_monthly_budget(jsonb,uuid,text) to authenticated;

create function public.approve_monthly_budget(p_budget_id uuid,p_expected_revision integer,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); row_value public.monthly_budgets%rowtype; result_value jsonb;
begin
  if not private.active_owner() or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'owner MFA required' using errcode='42501'; end if;
  if not public.claim_mutation_request(p_request_key,'approve_monthly_budget',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='approve_monthly_budget' and request_key=p_request_key;
    if result_value is null then raise exception 'budget approval result is unavailable' using errcode='23505'; end if; return result_value;
  end if;
  select * into row_value from public.monthly_budgets where id=p_budget_id for update;
  if not found or row_value.revision<>p_expected_revision then raise exception 'budget changed or was not found' using errcode='40001'; end if;
  if row_value.status<>'draft' then raise exception 'only a draft budget can be approved' using errcode='55000'; end if;
  update public.monthly_budgets set status='approved',approved_by=actor,approved_at=now(),updated_by=actor,updated_at=now() where id=p_budget_id;
  result_value:=jsonb_build_object('budget_id',p_budget_id,'revision',row_value.revision,'status','approved');
  update public.mutation_requests set result=result_value where actor_id=actor and operation='approve_monthly_budget' and request_key=p_request_key;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'budget.approved','monthly_budget',p_budget_id::text,jsonb_build_object('revision',row_value.revision));
  return result_value;
end;
$$;
revoke all on function public.approve_monthly_budget(uuid,integer,uuid,text) from public,anon;
grant execute on function public.approve_monthly_budget(uuid,integer,uuid,text) to authenticated;
commit;
