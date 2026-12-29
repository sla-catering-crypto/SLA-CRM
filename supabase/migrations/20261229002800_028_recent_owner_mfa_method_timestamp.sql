-- Phase 13 forward security repair: require a recent verified TOTP AMR entry.
-- Migration 026 used auth_time, which can describe the earlier password session.
begin;

do $$
begin
  if not exists(select 1 from public.app_schema_versions where version='20261229002600') then
    raise exception 'Phase 12.4 migration 026 must be installed before this repair';
  end if;
  if exists(select 1 from public.app_schema_versions where version='20261229002800') then
    raise exception 'Phase 13 recent-MFA repair 028 is already installed; run its verifier';
  end if;
  if to_regprocedure('private.phase12_4_recent_owner_mfa()') is null then
    raise exception 'Phase 12.4 recent-MFA helper is missing';
  end if;
end;
$$;

create or replace function private.phase12_4_recent_owner_mfa()
returns boolean
language sql stable security definer set search_path='' as $$
  select private.active_owner(false)
    and coalesce(auth.jwt()->>'aal','')='aal2'
    and exists (
      select 1
      from jsonb_array_elements(
        case
          when jsonb_typeof(auth.jwt()->'amr')='array' then auth.jwt()->'amr'
          else '[]'::jsonb
        end
      ) as auth_method(value)
      where auth_method.value->>'method'='totp'
        and case
          when auth_method.value->>'timestamp' ~ '^[0-9]{1,12}$' then
            (auth_method.value->>'timestamp')::bigint between
              floor(extract(epoch from now()))::bigint - 300 and
              floor(extract(epoch from now()))::bigint + 30
          else false
        end
    )
$$;
revoke all on function private.phase12_4_recent_owner_mfa() from public,anon,authenticated;
grant execute on function private.phase12_4_recent_owner_mfa() to authenticated;

do $$
declare function_source text;
begin
  function_source:=lower(pg_get_functiondef('private.phase12_4_recent_owner_mfa()'::regprocedure));
  if position('amr' in function_source)=0 or position('totp' in function_source)=0
    or position('timestamp' in function_source)=0 or position('auth_time' in function_source)>0 then
    raise exception 'Recent owner MFA helper does not validate a TOTP authentication-method timestamp';
  end if;
  if has_function_privilege('anon','private.phase12_4_recent_owner_mfa()','execute')
    or not has_function_privilege('authenticated','private.phase12_4_recent_owner_mfa()','execute') then
    raise exception 'Recent owner MFA helper execute grants are unsafe';
  end if;
  insert into public.app_schema_versions(version) values ('20261229002800');
end;
$$;

commit;
notify pgrst,'reload schema';
