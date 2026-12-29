begin;

do $$ begin
  if exists(select 1 from public.app_schema_versions where version='20261227001700') or to_regprocedure('public.process_budget_alerts()') is not null then
    raise exception 'Phase 8 alert and marker stage already exists; verify before continuing';
  end if;
  if to_regprocedure('public.claim_notification_jobs(integer)') is null or to_regprocedure('public.notification_job_is_current(uuid)') is null or to_regprocedure('public.schedule_phase8_notifications()') is null then
    raise exception 'Phase 8 worker stage is incomplete; run the missing reviewed stage first';
  end if;
end; $$;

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
