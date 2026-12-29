begin;

do $$ begin
  if exists(select 1 from public.app_schema_versions where version='20261227001700') or to_regprocedure('public.claim_notification_jobs(integer)') is not null then
    raise exception 'Phase 8 worker stage already exists; verify before continuing';
  end if;
  if to_regprocedure('public.notification_preferences_save(jsonb)') is null or to_regprocedure('public.register_push_subscription(jsonb,text)') is null or to_regprocedure('public.queue_test_push()') is null then
    raise exception 'Phase 8 notification RPC stage is incomplete; run the missing reviewed stage first';
  end if;
end; $$;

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
commit;
