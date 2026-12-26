create function public.claim_mutation_request(p_key uuid, p_operation text, p_request_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare existing_hash text;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_key is null or p_operation !~ '^[a-z][a-z0-9_]{2,79}$' or p_request_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid mutation request' using errcode = '22023';
  end if;
  insert into public.mutation_requests(actor_id, request_key, operation, request_hash)
  values (auth.uid(), p_key, p_operation, p_request_hash)
  on conflict (actor_id, operation, request_key) do nothing;
  if found then return true; end if;
  select request_hash into existing_hash from public.mutation_requests
    where actor_id = auth.uid() and request_key = p_key and operation = p_operation;
  if existing_hash is distinct from p_request_hash then
    raise exception 'idempotency key reused with different request' using errcode = '23505';
  end if;
  return false;
end;
$$;
revoke all on function public.claim_mutation_request(uuid, text, text) from public, anon;
grant execute on function public.claim_mutation_request(uuid, text, text) to authenticated;

create function public.append_audit_event(p_action text, p_entity_type text, p_entity_id text default null, p_details jsonb default '{}'::jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare new_id bigint;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_action !~ '^[a-z][a-z0-9_.]{2,79}$' or p_entity_type !~ '^[a-z][a-z0-9_]{2,79}$'
      or jsonb_typeof(p_details) <> 'object' or length(p_details::text) > 4096 then
    raise exception 'invalid audit event' using errcode = '22023';
  end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), p_action, p_entity_type, p_entity_id, p_details) returning id into new_id;
  return new_id;
end;
$$;
revoke all on function public.append_audit_event(text, text, text, jsonb) from public, anon;
grant execute on function public.append_audit_event(text, text, text, jsonb) to authenticated;

create function public.set_business_name(p_business_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_business_name is null or length(btrim(p_business_name)) not between 1 and 160 then
    raise exception 'invalid business name' using errcode = '22023';
  end if;
  update public.business_settings set business_name = btrim(p_business_name),
    updated_at = now(), updated_by = auth.uid() where singleton;
  if not found then raise exception 'business settings not initialized' using errcode = 'P0002'; end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id)
  values (auth.uid(), 'business_settings.updated', 'business_settings', 'singleton');
end;
$$;
revoke all on function public.set_business_name(text) from public, anon;
grant execute on function public.set_business_name(text) to authenticated;

insert into public.app_schema_versions(version) values ('20261226001000');
