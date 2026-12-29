-- Phase 12.4 forward repair: qualify the lifecycle sort column for the UNION query.
-- Migration 026 is already installed; this migration replaces only the read RPC.
begin;

do $$
begin
  if not exists(select 1 from public.app_schema_versions where version='20261229002600') then
    raise exception 'Phase 12.4 migration 026 must be installed before this repair';
  end if;
  if exists(select 1 from public.app_schema_versions where version='20261229002700') then
    raise exception 'Phase 12.4 Recycle Bin repair 027 is already installed';
  end if;
  if to_regprocedure('public.get_record_lifecycle(text,text,date,date,integer)') is null then
    raise exception 'Phase 12.4 Recycle Bin RPC is missing';
  end if;
end;
$$;

create or replace function public.get_record_lifecycle(
  p_entity_type text default null,
  p_query text default null,
  p_from date default null,
  p_to date default null,
  p_limit integer default 500
)
returns table(
  entity_type text,
  entity_id uuid,
  current_state text,
  record_label text,
  removed_at timestamptz,
  removed_by text,
  reason text,
  dependencies jsonb,
  permanent_delete_eligible boolean,
  protected_reason text
)
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.active_owner(false) then
    raise exception 'Super Admin access is required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'invalid Recycle Bin page size' using errcode='22023';
  end if;

  return query
    select lifecycle_rows.entity_type,
      lifecycle_rows.entity_id,
      lifecycle_rows.current_state,
      lifecycle_rows.record_label,
      lifecycle_rows.removed_at,
      lifecycle_rows.removed_by,
      lifecycle_rows.reason,
      lifecycle_rows.dependencies,
      lifecycle_rows.permanent_delete_eligible,
      lifecycle_rows.protected_reason
    from (
      select l.entity_type,
        l.entity_id,
        l.current_state,
        l.record_label,
        l.updated_at as removed_at,
        coalesce(p.display_name,'Super Admin') as removed_by,
        l.reason,
        l.dependencies,
        coalesce((preview.info->>'permanent_delete_eligible')::boolean,false) as permanent_delete_eligible,
        coalesce(preview.info->>'protected_reason','') as protected_reason
      from public.record_lifecycle l
      left join public.profiles p on p.id=l.actor_id
      cross join lateral(select public.preview_record_lifecycle(l.entity_type,l.entity_id) as info) preview
      where l.current_state in ('archived','recycle_bin')
        and (p_entity_type is null or l.entity_type=p_entity_type)
        and (p_query is null or l.record_label ilike '%'||left(p_query,120)||'%')
        and (p_from is null or l.updated_at::date>=p_from)
        and (p_to is null or l.updated_at::date<=p_to)

      union all

      select 'customer',
        c.id,
        'archived',
        c.customer_code||' · '||c.full_name,
        c.archived_at as removed_at,
        coalesce(p.display_name,'Super Admin'),
        coalesce(nullif(c.archive_reason,''),'Archived before Phase 12.4'),
        jsonb_build_object(
          'bookings',(select count(*) from public.bookings b where b.customer_id=c.id),
          'payments',(select count(*) from public.money_movements m join public.bookings b on b.id=m.booking_id where b.customer_id=c.id),
          'documents',(select count(*) from public.customer_documents d where d.customer_id=c.id)
        ),
        coalesce((preview.info->>'permanent_delete_eligible')::boolean,false),
        coalesce(preview.info->>'protected_reason','')
      from public.customers c
      left join public.profiles p on p.id=c.archived_by
      cross join lateral(select public.preview_record_lifecycle('customer',c.id) as info) preview
      where c.archived_at is not null
        and not exists(
          select 1 from public.record_lifecycle l
          where l.entity_type='customer' and l.entity_id=c.id
        )
        and (p_entity_type is null or p_entity_type='customer')
        and (p_query is null or (c.customer_code||' '||c.full_name) ilike '%'||left(p_query,120)||'%')
        and (p_from is null or c.archived_at::date>=p_from)
        and (p_to is null or c.archived_at::date<=p_to)
    ) as lifecycle_rows
    order by lifecycle_rows.removed_at desc
    limit p_limit;
end;
$$;

revoke all on function public.get_record_lifecycle(text,text,date,date,integer) from public,anon;
grant execute on function public.get_record_lifecycle(text,text,date,date,integer) to authenticated;

do $$
begin
  if position('lifecycle_rows.removed_at' in lower(pg_get_functiondef(
    'public.get_record_lifecycle(text,text,date,date,integer)'::regprocedure
  )))=0 then
    raise exception 'Phase 12.4 Recycle Bin ordering repair is not present';
  end if;
  if has_function_privilege('anon','public.get_record_lifecycle(text,text,date,date,integer)','execute')
    or not has_function_privilege('authenticated','public.get_record_lifecycle(text,text,date,date,integer)','execute') then
    raise exception 'Phase 12.4 Recycle Bin RPC grants are incorrect';
  end if;
  insert into public.app_schema_versions(version) values('20261229002700');
end;
$$;

notify pgrst,'reload schema';
commit;
