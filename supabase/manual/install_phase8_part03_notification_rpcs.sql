begin;

do $$ begin
  if exists(select 1 from public.app_schema_versions where version='20261227001700') or to_regprocedure('public.notification_preferences_save(jsonb)') is not null then
    raise exception 'Phase 8 notification RPC stage already exists; verify before continuing';
  end if;
  if to_regprocedure('public.get_monthly_budget_summary(integer,integer)') is null or to_regprocedure('public.save_monthly_budget(jsonb,uuid,text)') is null or to_regprocedure('public.approve_monthly_budget(uuid,integer,uuid,text)') is null then
    raise exception 'Phase 8 budget RPC stage is incomplete; run the missing reviewed stage first';
  end if;
end; $$;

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
commit;
