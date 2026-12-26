-- Read-only SQL Editor assertions. Run only after installation and owner bootstrap.
do $$
declare table_name text;
begin
  foreach table_name in array array[
    'profiles', 'business_settings', 'user_preferences', 'audit_logs',
    'mutation_requests', 'app_roles', 'app_permissions', 'app_role_permissions'
  ] loop
    if not exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = table_name and c.relrowsecurity
    ) then raise exception 'RLS missing on %', table_name; end if;
    if has_table_privilege('anon', 'public.' || table_name, 'SELECT') then
      raise exception 'Anonymous SELECT grant on %', table_name;
    end if;
  end loop;
  if has_table_privilege('authenticated', 'public.profiles', 'INSERT')
    or has_table_privilege('authenticated', 'public.profiles', 'UPDATE')
    or has_table_privilege('authenticated', 'public.audit_logs', 'INSERT')
    or has_table_privilege('authenticated', 'public.audit_logs', 'UPDATE')
    or has_table_privilege('authenticated', 'public.business_settings', 'UPDATE') then
    raise exception 'Protected table has direct mutation grant';
  end if;
  if has_schema_privilege('anon', 'private', 'USAGE') then
    raise exception 'Anonymous private-schema access';
  end if;
  if not exists (select 1 from storage.buckets where id = 'sla-private-bills' and not public) then
    raise exception 'Private bucket missing or public';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
    and (qual like '%sla-private-bills%' or with_check like '%sla-private-bills%')) then
    raise exception 'Phase 2 bill bucket unexpectedly has object policy';
  end if;
  if (select count(*) from public.profiles where role_code = 'super_admin' and active) <> 1 then
    raise exception 'Expected exactly one active Super Admin';
  end if;
end;
$$;
