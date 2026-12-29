-- Phase 8: private notifications, scheduled delivery metadata, and owner budgets.
-- Apply only after Phase 7 marker 016 and its hosted verification pass.
begin;

do $$
begin
  if to_regclass('public.app_schema_versions') is null
     or to_regclass('public.profiles') is null
     or to_regclass('public.expenses') is null
     or to_regclass('public.expense_categories') is null
     or to_regclass('public.money_movements') is null
     or to_regclass('public.booking_sessions') is null
     or to_regclass('public.bookings') is null
     or to_regclass('public.notification_jobs') is not null
     or exists(select 1 from public.app_schema_versions where version='20261227001700') then
    raise exception 'Phase 8 prerequisites or objects differ; run the read-only Phase 8 preflight and review before installation';
  end if;
  if not exists(select 1 from public.app_schema_versions where version='20261227001600') then
    raise exception 'Phase 7 migration 016 must be installed and verified before Phase 8';
  end if;
  if to_regprocedure('private.active_owner(boolean)') is null
     or to_regprocedure('public.claim_mutation_request(uuid,text,text)') is null then
    raise exception 'Phase 2 authorization or idempotency prerequisites are missing';
  end if;
end;
$$;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  notification_type text not null check(notification_type in ('event_reminder','financial_reminder','budget_alert','monthly_summary','system')),
  title text not null check(length(btrim(title)) between 1 and 160),
  message text not null check(length(btrim(message)) between 1 and 2000),
  related_entity_type text check(related_entity_type is null or related_entity_type in ('booking','booking_session','expense','budget','account','system')),
  related_entity_id uuid,
  priority text not null default 'normal' check(priority in ('low','normal','high')),
  scheduled_at timestamptz,
  read_at timestamptz,
  dismissed_at timestamptz,
  dedupe_key text not null check(length(btrim(dedupe_key)) between 8 and 300),
  created_at timestamptz not null default now(),
  unique(user_id,dedupe_key)
);
create index notifications_owner_feed_idx on public.notifications(user_id,created_at desc,id desc);
create index notifications_owner_unread_idx on public.notifications(user_id,created_at desc) where read_at is null and dismissed_at is null;

create table public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  push_enabled boolean not null default false,
  event_reminders boolean not null default true,
  finance_reminders boolean not null default false,
  budget_alerts boolean not null default true,
  monthly_summary boolean not null default true,
  reminder_three_days boolean not null default true,
  reminder_one_day boolean not null default true,
  reminder_event_day boolean not null default true,
  preparation_time time,
  completion_delay_minutes integer check(completion_delay_minutes is null or completion_delay_minutes between 15 and 1440),
  updated_at timestamptz not null default now(),
  updated_by uuid not null references public.profiles(id) on delete restrict
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique check(length(endpoint) between 40 and 4096 and endpoint like 'https://%'),
  p256dh text not null check(length(p256dh) between 40 and 500),
  auth_secret text not null check(length(auth_secret) between 10 and 500),
  user_agent text not null default '' check(length(user_agent)<=500),
  active boolean not null default true,
  last_success_at timestamptz,
  last_failure_at timestamptz,
  failure_count integer not null default 0 check(failure_count>=0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id,id)
);
create index push_subscriptions_owner_active_idx on public.push_subscriptions(user_id,created_at desc) where active;

create table public.notification_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  job_type text not null check(job_type in ('event_reminder','financial_reminder','budget_alert','monthly_summary','system')),
  related_entity_type text check(related_entity_type is null or related_entity_type in ('booking','booking_session','expense','budget','account','system')),
  related_entity_id uuid,
  payload jsonb not null default '{}'::jsonb check(jsonb_typeof(payload)='object'),
  scheduled_at timestamptz not null,
  dedupe_key text not null unique check(length(btrim(dedupe_key)) between 8 and 300),
  status text not null default 'pending' check(status in ('pending','processing','delivered','failed','cancelled')),
  attempt_count integer not null default 0 check(attempt_count>=0),
  max_attempts integer not null default 5 check(max_attempts between 1 and 10),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notification_jobs_due_idx on public.notification_jobs(scheduled_at,id) where status='pending';
create index notification_jobs_stale_idx on public.notification_jobs(locked_at) where status='processing';

create table public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  push_subscription_id uuid references public.push_subscriptions(id) on delete set null,
  channel text not null check(channel in ('in_app','web_push')),
  status text not null check(status in ('pending','sent','failed','expired','skipped')),
  attempt_count integer not null default 0 check(attempt_count>=0),
  delivered_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique(notification_id,channel,push_subscription_id)
);

create table public.monthly_budgets (
  id uuid primary key default gen_random_uuid(),
  budget_year integer not null check(budget_year between 2000 and 2200),
  budget_month integer not null check(budget_month between 1 and 12),
  total_amount numeric(16,2) not null check(total_amount>=0),
  notes text not null default '' check(length(notes)<=2000),
  status text not null default 'draft' check(status in ('draft','approved','superseded')),
  revision integer not null default 1 check(revision>0),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  approved_by uuid references public.profiles(id) on delete restrict,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(budget_year,budget_month),
  check((status='approved')=(approved_by is not null and approved_at is not null))
);
create index monthly_budgets_period_idx on public.monthly_budgets(budget_year desc,budget_month desc);

create table public.budget_allocations (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references public.monthly_budgets(id) on delete restrict,
  category_id uuid not null references public.expense_categories(id) on delete restrict,
  allocated_amount numeric(16,2) not null check(allocated_amount>=0),
  created_at timestamptz not null default now(),
  unique(budget_id,category_id)
);

create table public.budget_revisions (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references public.monthly_budgets(id) on delete restrict,
  revision integer not null check(revision>0),
  reason text not null check(length(btrim(reason)) between 3 and 1000),
  snapshot jsonb not null check(jsonb_typeof(snapshot)='object'),
  changed_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(budget_id,revision)
);

create table public.budget_alerts (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references public.monthly_budgets(id) on delete restrict,
  budget_revision integer not null,
  scope_key text not null,
  category_id uuid references public.expense_categories(id) on delete restrict,
  threshold integer not null check(threshold in (80,90,100,101)),
  utilization_percent numeric(9,2) not null,
  incurred_amount numeric(16,2) not null,
  dedupe_key text not null unique,
  notification_id uuid references public.notifications(id) on delete set null,
  crossed_at timestamptz not null default now(),
  unique(budget_id,budget_revision,scope_key,threshold)
);
create index budget_alerts_period_idx on public.budget_alerts(budget_id,crossed_at desc);

alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_jobs enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.monthly_budgets enable row level security;
alter table public.budget_allocations enable row level security;
alter table public.budget_revisions enable row level security;
alter table public.budget_alerts enable row level security;

create policy owner_read_notifications on public.notifications for select to authenticated using(user_id=auth.uid() and (select private.active_owner()));
create policy owner_read_notification_preferences on public.notification_preferences for select to authenticated using(user_id=auth.uid() and (select private.active_owner()));
create policy owner_read_monthly_budgets on public.monthly_budgets for select to authenticated using((select private.active_owner()));
create policy owner_read_budget_allocations on public.budget_allocations for select to authenticated using((select private.active_owner()));
create policy owner_read_budget_revisions on public.budget_revisions for select to authenticated using((select private.active_owner()));
create policy owner_read_budget_alerts on public.budget_alerts for select to authenticated using((select private.active_owner()));

revoke all on public.notifications,public.notification_preferences,public.push_subscriptions,public.notification_jobs,public.notification_deliveries,
  public.monthly_budgets,public.budget_allocations,public.budget_revisions,public.budget_alerts from public,anon,authenticated;
grant select on public.notifications,public.notification_preferences,public.monthly_budgets,public.budget_allocations,public.budget_revisions,public.budget_alerts to authenticated;
grant select,insert,update,delete on public.notifications,public.notification_preferences,public.push_subscriptions,public.notification_jobs,public.notification_deliveries,
  public.monthly_budgets,public.budget_allocations,public.budget_revisions,public.budget_alerts to service_role;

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

create function public.notification_preferences_save(p_preferences jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); value_row public.notification_preferences%rowtype;
begin
  if not private.active_owner() or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'owner MFA required' using errcode='42501'; end if;
  insert into public.notification_preferences(user_id,push_enabled,event_reminders,finance_reminders,budget_alerts,monthly_summary,
    reminder_three_days,reminder_one_day,reminder_event_day,preparation_time,completion_delay_minutes,updated_by)
  values(actor,coalesce((p_preferences->>'push_enabled')::boolean,false),coalesce((p_preferences->>'event_reminders')::boolean,true),
    coalesce((p_preferences->>'finance_reminders')::boolean,false),coalesce((p_preferences->>'budget_alerts')::boolean,true),
    coalesce((p_preferences->>'monthly_summary')::boolean,true),coalesce((p_preferences->>'reminder_three_days')::boolean,true),
    coalesce((p_preferences->>'reminder_one_day')::boolean,true),coalesce((p_preferences->>'reminder_event_day')::boolean,true),
    nullif(p_preferences->>'preparation_time','')::time,nullif(p_preferences->>'completion_delay_minutes','')::integer,actor)
  on conflict(user_id) do update set event_reminders=excluded.event_reminders,finance_reminders=excluded.finance_reminders,
    budget_alerts=excluded.budget_alerts,monthly_summary=excluded.monthly_summary,reminder_three_days=excluded.reminder_three_days,
    reminder_one_day=excluded.reminder_one_day,reminder_event_day=excluded.reminder_event_day,preparation_time=excluded.preparation_time,
    completion_delay_minutes=excluded.completion_delay_minutes,updated_by=actor,updated_at=now() returning * into value_row;
  return to_jsonb(value_row)-'user_id';
end;
$$;
revoke all on function public.notification_preferences_save(jsonb) from public,anon;
grant execute on function public.notification_preferences_save(jsonb) to authenticated;

create function public.register_push_subscription(p_subscription jsonb,p_user_agent text)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); subscription_id uuid;
begin
  if not private.active_owner() or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'owner MFA required' using errcode='42501'; end if;
  if jsonb_typeof(p_subscription)<>'object' or coalesce(p_subscription->>'endpoint','') !~ '^https://.+' or
    length(coalesce(p_subscription#>>'{keys,p256dh}',''))<40 or length(coalesce(p_subscription#>>'{keys,auth}',''))<10 then
    raise exception 'push subscription is invalid' using errcode='22023'; end if;
  insert into public.push_subscriptions(user_id,endpoint,p256dh,auth_secret,user_agent,active,updated_at)
    values(actor,p_subscription->>'endpoint',p_subscription#>>'{keys,p256dh}',p_subscription#>>'{keys,auth}',left(coalesce(p_user_agent,''),500),true,now())
    on conflict(endpoint) do update set user_id=excluded.user_id,p256dh=excluded.p256dh,auth_secret=excluded.auth_secret,
      user_agent=excluded.user_agent,active=true,failure_count=0,updated_at=now() where public.push_subscriptions.user_id=actor or not public.push_subscriptions.active
    returning id into subscription_id;
  if subscription_id is null then raise exception 'this device subscription is associated with another account; sign out from that account first' using errcode='42501'; end if;
  insert into public.notification_preferences(user_id,push_enabled,updated_by) values(actor,true,actor)
    on conflict(user_id) do update set push_enabled=true,updated_by=actor,updated_at=now();
  return subscription_id;
end;
$$;
revoke all on function public.register_push_subscription(jsonb,text) from public,anon;
grant execute on function public.register_push_subscription(jsonb,text) to authenticated;

create function public.list_push_devices()
returns table(id uuid,device_label text,endpoint_host text,created_at timestamptz,last_success_at timestamptz,active boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.active_owner() or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'owner MFA required' using errcode='42501'; end if;
  return query select s.id,coalesce(nullif(s.user_agent,''),'Browser device'),split_part(split_part(s.endpoint,'://',2),'/',1),s.created_at,s.last_success_at,s.active
    from public.push_subscriptions s where s.user_id=auth.uid() order by s.created_at desc;
end;
$$;
revoke all on function public.list_push_devices() from public,anon;
grant execute on function public.list_push_devices() to authenticated;

create function public.deactivate_push_subscription(p_subscription_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.active_owner() or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'owner MFA required' using errcode='42501'; end if;
  update public.push_subscriptions set active=false,updated_at=now() where id=p_subscription_id and user_id=auth.uid();
  update public.notification_preferences set push_enabled=exists(select 1 from public.push_subscriptions where user_id=auth.uid() and active),updated_by=auth.uid(),updated_at=now() where user_id=auth.uid();
end;
$$;
revoke all on function public.deactivate_push_subscription(uuid) from public,anon;
grant execute on function public.deactivate_push_subscription(uuid) to authenticated;

create function public.deactivate_push_subscription_by_endpoint(p_endpoint text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.active_owner() then return; end if;
  update public.push_subscriptions set active=false,updated_at=now() where user_id=auth.uid() and endpoint=p_endpoint and active;
  update public.notification_preferences set push_enabled=exists(select 1 from public.push_subscriptions where user_id=auth.uid() and active),updated_by=auth.uid(),updated_at=now() where user_id=auth.uid();
end;
$$;
revoke all on function public.deactivate_push_subscription_by_endpoint(text) from public,anon;
grant execute on function public.deactivate_push_subscription_by_endpoint(text) to authenticated;

create function public.mark_notification(p_id uuid,p_action text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.active_owner() or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'owner MFA required' using errcode='42501'; end if;
  if p_action not in ('read','dismiss') then raise exception 'notification action is invalid' using errcode='22023'; end if;
  update public.notifications set read_at=case when p_action='read' then coalesce(read_at,now()) else read_at end,
    dismissed_at=case when p_action='dismiss' then coalesce(dismissed_at,now()) else dismissed_at end
    where id=p_id and user_id=auth.uid();
end;
$$;
revoke all on function public.mark_notification(uuid,text) from public,anon;
grant execute on function public.mark_notification(uuid,text) to authenticated;

create function public.mark_all_notifications_read()
returns integer language plpgsql security definer set search_path='' as $$
declare affected integer;
begin
  if not private.active_owner() or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'owner MFA required' using errcode='42501'; end if;
  update public.notifications set read_at=now() where user_id=auth.uid() and read_at is null and dismissed_at is null;
  get diagnostics affected=row_count; return affected;
end;
$$;
revoke all on function public.mark_all_notifications_read() from public,anon;
grant execute on function public.mark_all_notifications_read() to authenticated;

create function public.queue_test_push()
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); job_uuid uuid;
begin
  if not private.active_owner() or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'owner MFA required' using errcode='42501'; end if;
  if not exists(select 1 from public.push_subscriptions where user_id=actor and active) then raise exception 'subscribe this device before sending a test' using errcode='55000'; end if;
  insert into public.notification_jobs(user_id,job_type,payload,scheduled_at,dedupe_key)
    values(actor,'system','{"title":"SLA CRM test notification","message":"Your device can receive private SLA CRM alerts.","push_only":true}'::jsonb,now(),
      'test-push:'||gen_random_uuid()::text) returning id into job_uuid;
  return job_uuid;
end;
$$;
revoke all on function public.queue_test_push() from public,anon;
grant execute on function public.queue_test_push() to authenticated;

create function public.claim_notification_jobs(p_limit integer default 25)
returns setof public.notification_jobs language plpgsql security definer set search_path='' as $$
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'service role required' using errcode='42501'; end if;
  update public.notification_jobs set status='pending',locked_at=null,updated_at=now()
    where status='processing' and locked_at<now()-interval '15 minutes';
  return query with due as (
    select id from public.notification_jobs where status='pending' and scheduled_at<=now() and attempt_count<max_attempts
    order by scheduled_at,id for update skip locked limit greatest(1,least(p_limit,100))
  ) update public.notification_jobs j set status='processing',locked_at=now(),attempt_count=j.attempt_count+1,updated_at=now()
    from due where j.id=due.id returning j.*;
end;
$$;
revoke all on function public.claim_notification_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_notification_jobs(integer) to service_role;

create function public.complete_notification_job(p_job_id uuid,p_error text default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'service role required' using errcode='42501'; end if;
  update public.notification_jobs set status=case when p_error is null then 'delivered' when attempt_count>=max_attempts then 'failed' else 'pending' end,
    scheduled_at=case when p_error is null then scheduled_at else now()+least(interval '1 hour',make_interval(mins=>least(60,(2^least(attempt_count,6))::integer))) end,
    locked_at=null,last_error=case when p_error is null then null else left(regexp_replace(p_error,'(https?://)[^ ]+','[endpoint]','g'),500) end,updated_at=now()
    where id=p_job_id and status='processing';
end;
$$;
revoke all on function public.complete_notification_job(uuid,text) from public,anon,authenticated;
grant execute on function public.complete_notification_job(uuid,text) to service_role;

create function public.cleanup_phase8_stale_jobs()
returns integer language plpgsql security definer set search_path='' as $$
declare affected integer;
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'service role required' using errcode='42501'; end if;
  update public.notification_jobs set status='cancelled',locked_at=null,last_error='stale scheduled notification expired',updated_at=now()
    where status='pending' and scheduled_at<now()-interval '30 days';
  get diagnostics affected=row_count;
  update public.push_subscriptions set active=false,updated_at=now()
    where active and failure_count>=5;
  return affected;
end;
$$;
revoke all on function public.cleanup_phase8_stale_jobs() from public,anon,authenticated;
grant execute on function public.cleanup_phase8_stale_jobs() to service_role;

create function public.notification_job_is_current(p_job_id uuid)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare job_row public.notification_jobs%rowtype; session_row public.booking_sessions%rowtype; expense_row public.expenses%rowtype; booking_row public.bookings%rowtype; preference public.notification_preferences%rowtype; booking_status_value text; current_signature text; paid_value numeric(16,2); total_value numeric(16,2); work_date_value date;
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'service role required' using errcode='42501'; end if;
  select * into job_row from public.notification_jobs where id=p_job_id;
  if not found then return false; end if;
  select * into preference from public.notification_preferences where user_id=job_row.user_id;
  if job_row.job_type='event_reminder' and not coalesce(preference.event_reminders,true) then return false; end if;
  if job_row.job_type='financial_reminder' and not coalesce(preference.finance_reminders,false) then return false; end if;
  if job_row.job_type='budget_alert' and job_row.payload->>'kind'='missing_budget' and not coalesce(preference.monthly_summary,true) then return false; end if;
  if job_row.job_type='budget_alert' and coalesce(job_row.payload->>'kind','')<>'missing_budget' and not coalesce(preference.budget_alerts,true) then return false; end if;
  if job_row.job_type='monthly_summary' and not coalesce(preference.monthly_summary,true) then return false; end if;
  if job_row.job_type='event_reminder' and job_row.related_entity_type='booking_session' then
    select s.* into session_row from public.booking_sessions s where s.id=job_row.related_entity_id;
    if not found or session_row.session_status='cancelled' then return false; end if;
    select b.booking_status into booking_status_value from public.bookings b where b.id=session_row.booking_id;
    if booking_status_value='cancelled' then return false; end if;
    if job_row.payload->>'kind'='completion_review' then
      if session_row.session_status='completed' then return false; end if;
      if preference.completion_delay_minutes is null or job_row.scheduled_at<>session_row.ends_at+make_interval(mins=>preference.completion_delay_minutes) then return false; end if;
    elsif session_row.session_status not in ('scheduled','in_progress') then return false; end if;
    if job_row.payload->>'kind'='three_days' and not coalesce(preference.reminder_three_days,true) then return false; end if;
    if job_row.payload->>'kind'='one_day' and not coalesce(preference.reminder_one_day,true) then return false; end if;
    if job_row.payload->>'kind'='event_day' and not coalesce(preference.reminder_event_day,true) then return false; end if;
    if job_row.payload->>'kind'='preparation' and preference.preparation_time is null then return false; end if;
    current_signature:=encode(sha256(convert_to(session_row.starts_at::text||'|'||session_row.ends_at::text||'|'||session_row.session_status,'UTF8')),'hex');
    if job_row.payload->>'kind'='preparation' then
      if job_row.scheduled_at<>(((session_row.starts_at at time zone 'Asia/Kolkata')::date+preference.preparation_time)::timestamp at time zone 'Asia/Kolkata')
        and job_row.scheduled_at<>((((session_row.starts_at at time zone 'Asia/Kolkata')::date+preference.preparation_time)::timestamp at time zone 'Asia/Kolkata')-interval '1 day') then return false; end if;
    end if;
    return job_row.payload->>'schedule_signature'=current_signature;
  end if;
  if job_row.job_type='financial_reminder' and job_row.related_entity_type='expense' then
    select * into expense_row from public.expenses where id=job_row.related_entity_id and status='incurred';
    if not found then return false; end if;
    if expense_row.source_type='booking_staff' then
      select work_date into work_date_value from public.booking_staff where id=expense_row.source_id and assignment_status='work_confirmed';
      if not found then return false; end if;
      if job_row.payload->>'due_date' is not null and work_date_value::text<>job_row.payload->>'due_date' then return false; end if;
    elsif job_row.payload->>'due_date' is not null and expense_row.due_date::text<>job_row.payload->>'due_date' then return false; end if;
    select coalesce(sum(case when m.movement_type in ('supplier_payment','staff_salary_payment') then m.amount
      when m.movement_type='reversal' and original.movement_type in ('supplier_payment','staff_salary_payment') then -m.amount else 0 end),0)::numeric(16,2)
      into paid_value from public.money_movements m left join public.money_movements original on original.id=m.original_transaction_id
      where coalesce(m.expense_id,original.expense_id)=expense_row.id and m.movement_type in ('supplier_payment','staff_salary_payment','reversal');
    return greatest(paid_value,0)<expense_row.amount;
  end if;
  if job_row.job_type='financial_reminder' and job_row.related_entity_type='booking' then
    select * into booking_row from public.bookings where id=job_row.related_entity_id and booking_status='completed';
    if not found then return false; end if;
    total_value:=coalesce((booking_row.pricing_snapshot->>'grand_total_pre_tax')::numeric,0)::numeric(16,2);
    return private.booking_net_collections(booking_row.id)<total_value;
  end if;
  if job_row.job_type='budget_alert' and job_row.payload->>'kind'='missing_budget' then
    return not exists(select 1 from public.monthly_budgets b where b.budget_year=(job_row.payload->>'year')::integer and b.budget_month=(job_row.payload->>'month')::integer and b.status='approved');
  end if;
  return true;
end;
$$;
revoke all on function public.notification_job_is_current(uuid) from public,anon,authenticated;
grant execute on function public.notification_job_is_current(uuid) to service_role;

create function public.schedule_phase8_notifications()
returns integer language plpgsql security definer set search_path='' as $$
declare owner_id uuid; inserted_count integer:=0; current_day date:=(now() at time zone 'Asia/Kolkata')::date; session_row record; due_at timestamptz; schedule_sig text; job_kind text; job_count integer; preference public.notification_preferences%rowtype;
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'service role required' using errcode='42501'; end if;
  select id into owner_id from public.profiles where active and role_code='super_admin' order by created_at limit 1;
  if owner_id is null then return 0; end if;
  insert into public.notification_preferences(user_id,updated_by) values(owner_id,owner_id) on conflict(user_id) do nothing;
  select * into preference from public.notification_preferences where user_id=owner_id;
  update public.notification_jobs j set status='cancelled',updated_at=now()
    where j.status='pending' and j.job_type='event_reminder' and (j.payload->>'session_id') is not null
      and not exists(select 1 from public.booking_sessions s join public.bookings b on b.id=s.booking_id
        where s.id=(j.payload->>'session_id')::uuid and s.session_status in ('scheduled','in_progress') and b.booking_status<>'cancelled'
          and j.payload->>'schedule_signature'=encode(sha256(convert_to(s.starts_at::text||'|'||s.ends_at::text||'|'||s.session_status,'UTF8')),'hex'));
  for session_row in select s.id,s.booking_id,s.starts_at,s.ends_at,s.session_status,b.booking_status
    from public.booking_sessions s join public.bookings b on b.id=s.booking_id
    where (s.starts_at>now() or (preference.completion_delay_minutes is not null and s.ends_at<=now()
      and s.ends_at+make_interval(mins=>preference.completion_delay_minutes)>now()))
      and s.session_status in ('scheduled','in_progress') and b.booking_status<>'cancelled' loop
    schedule_sig:=encode(sha256(convert_to(session_row.starts_at::text||'|'||session_row.ends_at::text||'|'||session_row.session_status,'UTF8')),'hex');
    if preference.event_reminders then
      if preference.reminder_three_days then
        due_at:=session_row.starts_at-interval '3 days'; if due_at>now() then insert into public.notification_jobs(user_id,job_type,related_entity_type,related_entity_id,payload,scheduled_at,dedupe_key)
          values(owner_id,'event_reminder','booking_session',session_row.id,jsonb_build_object('session_id',session_row.id,'kind','three_days','title','Upcoming catering event','message','An upcoming catering event requires preparation.','schedule_signature',schedule_sig),due_at,'event:'||session_row.id||':three_days:'||schedule_sig) on conflict(dedupe_key) do nothing; get diagnostics job_count=row_count; inserted_count:=inserted_count+job_count; end if;
      end if;
      if preference.reminder_one_day then
        due_at:=session_row.starts_at-interval '1 day'; if due_at>now() then insert into public.notification_jobs(user_id,job_type,related_entity_type,related_entity_id,payload,scheduled_at,dedupe_key)
          values(owner_id,'event_reminder','booking_session',session_row.id,jsonb_build_object('session_id',session_row.id,'kind','one_day','title','Catering event tomorrow','message','A catering session is scheduled for tomorrow.','schedule_signature',schedule_sig),due_at,'event:'||session_row.id||':one_day:'||schedule_sig) on conflict(dedupe_key) do nothing; get diagnostics job_count=row_count; inserted_count:=inserted_count+job_count; end if;
      end if;
      due_at:=((session_row.starts_at at time zone 'Asia/Kolkata')::date::text||' 06:00:00 Asia/Kolkata')::timestamptz;
      if preference.reminder_event_day and due_at>now() and due_at<session_row.starts_at then insert into public.notification_jobs(user_id,job_type,related_entity_type,related_entity_id,payload,scheduled_at,dedupe_key)
        values(owner_id,'event_reminder','booking_session',session_row.id,jsonb_build_object('session_id',session_row.id,'kind','event_day','title','Catering event today','message','A catering session is scheduled for today.','schedule_signature',schedule_sig),due_at,'event:'||session_row.id||':event_day:'||schedule_sig) on conflict(dedupe_key) do nothing; get diagnostics job_count=row_count; inserted_count:=inserted_count+job_count; end if;
      if preference.preparation_time is not null then
        due_at:=(((session_row.starts_at at time zone 'Asia/Kolkata')::date+preference.preparation_time)::timestamp at time zone 'Asia/Kolkata');
        if due_at>=session_row.starts_at then due_at:=due_at-interval '1 day'; end if;
        if due_at>now() then insert into public.notification_jobs(user_id,job_type,related_entity_type,related_entity_id,payload,scheduled_at,dedupe_key)
          values(owner_id,'event_reminder','booking_session',session_row.id,jsonb_build_object('session_id',session_row.id,'kind','preparation','title','Catering preparation reminder','message','Review preparation for an upcoming catering session.','schedule_signature',schedule_sig),due_at,'event:'||session_row.id||':preparation:'||schedule_sig) on conflict(dedupe_key) do nothing; get diagnostics job_count=row_count; inserted_count:=inserted_count+job_count; end if;
      end if;
    end if;
    if preference.completion_delay_minutes is not null and session_row.ends_at+make_interval(mins=>preference.completion_delay_minutes)>now() then
      due_at:=session_row.ends_at+make_interval(mins=>preference.completion_delay_minutes);
      insert into public.notification_jobs(user_id,job_type,related_entity_type,related_entity_id,payload,scheduled_at,dedupe_key)
        values(owner_id,'event_reminder','booking_session',session_row.id,jsonb_build_object('session_id',session_row.id,'kind','completion_review','title','Session completion needs review','message','Review whether the catering session is complete.','schedule_signature',schedule_sig),due_at,'event:'||session_row.id||':completion:'||schedule_sig) on conflict(dedupe_key) do nothing; get diagnostics job_count=row_count; inserted_count:=inserted_count+job_count;
    end if;
  end loop;
  if preference.finance_reminders then
    with settlement as (
      select coalesce(m.expense_id,original.expense_id) as expense_id,
        sum(case when m.movement_type in ('supplier_payment','staff_salary_payment') then m.amount
          when m.movement_type='reversal' and original.movement_type in ('supplier_payment','staff_salary_payment') then -m.amount else 0 end)::numeric(16,2) as paid
      from public.money_movements m left join public.money_movements original on original.id=m.original_transaction_id
      where m.movement_type in ('supplier_payment','staff_salary_payment','reversal') group by coalesce(m.expense_id,original.expense_id)
    )
    insert into public.notification_jobs(user_id,job_type,related_entity_type,related_entity_id,payload,scheduled_at,dedupe_key)
      select owner_id,'financial_reminder','expense',e.id,jsonb_build_object('kind','supplier_due','due_date',e.due_date::text,'title','Supplier payment due','message','A supplier payment is due. Sign in to review the balance.'),
        greatest(((e.due_date::text||' 09:00:00 Asia/Kolkata')::timestamptz),now()),'supplier-due:'||e.id::text
      from public.expenses e left join settlement s on s.expense_id=e.id
      where e.source_type='supplier_purchase' and e.status='incurred' and e.due_date is not null and e.due_date>=current_day
        and greatest(coalesce(s.paid,0),0)<e.amount on conflict(dedupe_key) do nothing;
    get diagnostics job_count=row_count; inserted_count:=inserted_count+job_count;
    with settlement as (
      select coalesce(m.expense_id,original.expense_id) as expense_id,
        sum(case when m.movement_type in ('supplier_payment','staff_salary_payment') then m.amount
          when m.movement_type='reversal' and original.movement_type in ('supplier_payment','staff_salary_payment') then -m.amount else 0 end)::numeric(16,2) as paid
      from public.money_movements m left join public.money_movements original on original.id=m.original_transaction_id
      where m.movement_type in ('supplier_payment','staff_salary_payment','reversal') group by coalesce(m.expense_id,original.expense_id)
    )
    insert into public.notification_jobs(user_id,job_type,related_entity_type,related_entity_id,payload,scheduled_at,dedupe_key)
      select owner_id,'financial_reminder','expense',e.id,jsonb_build_object('kind','supplier_overdue','due_date',e.due_date::text,'title','Supplier payment overdue','message','A supplier balance is overdue. Sign in to review the balance.'),
        greatest((((e.due_date+1)::text||' 09:00:00 Asia/Kolkata')::timestamptz),now()),'supplier-overdue:'||e.id::text
      from public.expenses e left join settlement s on s.expense_id=e.id
      where e.source_type='supplier_purchase' and e.status='incurred' and e.due_date is not null and e.due_date<current_day
        and greatest(coalesce(s.paid,0),0)<e.amount on conflict(dedupe_key) do nothing;
    get diagnostics job_count=row_count; inserted_count:=inserted_count+job_count;
    with settlement as (
      select coalesce(m.expense_id,original.expense_id) as expense_id,
        sum(case when m.movement_type in ('supplier_payment','staff_salary_payment') then m.amount
          when m.movement_type='reversal' and original.movement_type in ('supplier_payment','staff_salary_payment') then -m.amount else 0 end)::numeric(16,2) as paid
      from public.money_movements m left join public.money_movements original on original.id=m.original_transaction_id
      where m.movement_type in ('supplier_payment','staff_salary_payment','reversal') group by coalesce(m.expense_id,original.expense_id)
    )
    insert into public.notification_jobs(user_id,job_type,related_entity_type,related_entity_id,payload,scheduled_at,dedupe_key)
      select owner_id,'financial_reminder','expense',e.id,jsonb_build_object('kind','staff_wage_due','due_date',staff.work_date::text,'title','Staff wage payment pending','message','A confirmed staff wage remains unpaid. Sign in to review it.'),
        greatest((((staff.work_date+1)::text||' 09:00:00 Asia/Kolkata')::timestamptz),now()),'staff-wage:'||e.id::text
      from public.expenses e join public.booking_staff staff on staff.id=e.source_id left join settlement s on s.expense_id=e.id
      where e.source_type='booking_staff' and e.status='incurred' and staff.assignment_status='work_confirmed' and staff.work_date<current_day
        and greatest(coalesce(s.paid,0),0)<e.amount on conflict(dedupe_key) do nothing;
    get diagnostics job_count=row_count; inserted_count:=inserted_count+job_count;
    insert into public.notification_jobs(user_id,job_type,related_entity_type,related_entity_id,payload,scheduled_at,dedupe_key)
      select owner_id,'financial_reminder','booking',b.id,jsonb_build_object('kind','customer_payment_pending','title','Customer payment pending','message','A completed booking has an outstanding balance. Sign in to review it.'),now(),'customer-payment:'||b.id::text
      from public.bookings b where b.booking_status='completed' and coalesce((b.pricing_snapshot->>'grand_total_pre_tax')::numeric,0)>private.booking_net_collections(b.id)
      on conflict(dedupe_key) do nothing;
    get diagnostics job_count=row_count; inserted_count:=inserted_count+job_count;
  end if;
  if extract(day from now() at time zone 'Asia/Kolkata')=1 and preference.monthly_summary then
    due_at:=date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
    insert into public.notification_jobs(user_id,job_type,payload,scheduled_at,dedupe_key)
      values(owner_id,'monthly_summary',jsonb_build_object('kind','month_start','title','Monthly business review','message','Review the previous month and plan the new monthly budget.'),due_at,
        'monthly-summary:'||to_char(now() at time zone 'Asia/Kolkata','YYYY-MM')) on conflict(dedupe_key) do nothing;
    get diagnostics job_count=row_count; inserted_count:=inserted_count+job_count;
    if not exists(select 1 from public.monthly_budgets where budget_year=extract(year from now() at time zone 'Asia/Kolkata')::integer and budget_month=extract(month from now() at time zone 'Asia/Kolkata')::integer and status='approved') then
      insert into public.notification_jobs(user_id,job_type,payload,scheduled_at,dedupe_key)
        values(owner_id,'budget_alert',jsonb_build_object('kind','missing_budget','year',extract(year from now() at time zone 'Asia/Kolkata')::integer,
          'month',extract(month from now() at time zone 'Asia/Kolkata')::integer,'title','Monthly budget not configured','message','Create and approve the operating budget for this month.'),due_at,
          'missing-budget:'||to_char(now() at time zone 'Asia/Kolkata','YYYY-MM')) on conflict(dedupe_key) do nothing;
      get diagnostics job_count=row_count; inserted_count:=inserted_count+job_count;
    end if;
  end if;
  return inserted_count;
end;
$$;
revoke all on function public.schedule_phase8_notifications() from public,anon,authenticated;
grant execute on function public.schedule_phase8_notifications() to service_role;

create function public.process_budget_alerts()
returns integer language plpgsql security definer set search_path='' as $$
declare b record; summary jsonb; scope_row record; thresholds integer[]:=array[80,90,100,101]; threshold_value integer; utilization numeric(9,2); inserted_alerts integer:=0; new_alerts integer; top_threshold integer; budget_highest integer; notice_id uuid;
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'service role required' using errcode='42501'; end if;
  for b in select mb.* from public.monthly_budgets mb left join public.notification_preferences np on np.user_id=mb.updated_by
    where mb.status='approved' and coalesce(np.budget_alerts,true) loop
    budget_highest:=null;
    summary:=public.get_monthly_budget_summary(b.budget_year,b.budget_month);
    for scope_row in select 'overall'::text as scope_key,null::uuid as category_id,(summary->>'budget_total')::numeric as limit_value,(summary->>'incurred_total')::numeric as actual_value
      union all select 'category:'||coalesce(x->>'category_id','unbudgeted'),nullif(x->>'category_id','')::uuid,(x->>'allocated')::numeric,(x->>'incurred')::numeric from jsonb_array_elements(coalesce(summary->'categories','[]'::jsonb)) x
      where (x->>'allocated')::numeric>0 loop
      if scope_row.limit_value<=0 or scope_row.actual_value<=0 then continue; end if;
      utilization:=round(scope_row.actual_value/scope_row.limit_value*100,2); new_alerts:=0; top_threshold:=null;
      foreach threshold_value in array thresholds loop
        if (threshold_value=101 and utilization>100) or (threshold_value<>101 and utilization>=threshold_value) then
          insert into public.budget_alerts(budget_id,budget_revision,scope_key,category_id,threshold,utilization_percent,incurred_amount,dedupe_key)
            values(b.id,b.revision,scope_row.scope_key,scope_row.category_id,threshold_value,utilization,scope_row.actual_value,
              'budget-alert:'||b.id||':'||b.revision||':'||scope_row.scope_key||':'||threshold_value) on conflict do nothing;
          get diagnostics new_alerts=row_count; inserted_alerts:=inserted_alerts+new_alerts;
          if new_alerts>0 then top_threshold:=greatest(coalesce(top_threshold,0),threshold_value); end if;
        end if;
      end loop;
      if top_threshold is not null then
        notice_id:=null;
        budget_highest:=greatest(coalesce(budget_highest,0),top_threshold);
      end if;
    end loop;
    if budget_highest is not null then
      insert into public.notifications(user_id,notification_type,title,message,related_entity_type,related_entity_id,priority,dedupe_key)
        values(b.updated_by,'budget_alert',case when budget_highest=101 then 'Budget overspent' when budget_highest=100 then 'Budget exhausted' when budget_highest=90 then 'Budget at critical level' else 'Budget approaching limit' end,
          'One or more monthly budget categories crossed an alert level. Sign in to review current spending.','budget',b.id,case when budget_highest>=90 then 'high' else 'normal' end,
          'budget-notice:'||b.id||':'||b.revision||':'||budget_highest) on conflict(user_id,dedupe_key) do nothing returning id into notice_id;
      if notice_id is not null then
        update public.budget_alerts set notification_id=notice_id where budget_id=b.id and budget_revision=b.revision and notification_id is null;
        insert into public.notification_jobs(user_id,job_type,related_entity_type,related_entity_id,payload,scheduled_at,dedupe_key)
          values(b.updated_by,'budget_alert','budget',b.id,jsonb_build_object('notification_id',notice_id,'title','SLA CRM budget alert','message','A monthly budget needs review.'),now(),
            'notification-dispatch:'||notice_id::text) on conflict(dedupe_key) do nothing;
      end if;
    end if;
  end loop;
  return inserted_alerts;
end;
$$;
revoke all on function public.process_budget_alerts() from public,anon,authenticated;
grant execute on function public.process_budget_alerts() to service_role;

do $$
begin
  if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in
    ('notifications','notification_preferences','push_subscriptions','notification_jobs','notification_deliveries','monthly_budgets','budget_allocations','budget_revisions','budget_alerts') and c.relrowsecurity)=9 then
    insert into public.app_schema_versions(version) values('20261227001700');
  else raise exception 'Phase 8 tables did not all enable RLS'; end if;
  if has_table_privilege('authenticated','public.monthly_budgets','insert') or has_table_privilege('authenticated','public.budget_allocations','update')
    or has_table_privilege('anon','public.notifications','select') then raise exception 'Phase 8 direct table privileges are broader than expected'; end if;
end;
$$;

notify pgrst,'reload schema';
commit;
