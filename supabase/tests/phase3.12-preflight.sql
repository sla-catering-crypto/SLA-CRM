-- Read-only hosted preflight. Run this before executing any new Phase 3 installer stage.
-- Preserve the results for the owner review. No query in this file writes to the database.

select object_name, to_regclass(object_name) as resolved_object
from (values
  ('public.app_schema_versions'),
  ('public.customers'),
  ('public.bookings'),
  ('public.booking_sessions'),
  ('public.money_movements'),
  ('public.business_policy_versions')
) as required(object_name);

-- These dynamic read-only checks remain safe when earlier phase tables are absent.
do $$
declare version_list text; booking_counts text;
begin
  if to_regclass('public.app_schema_versions') is not null then
    execute 'select string_agg(version::text, '', '' order by version) from public.app_schema_versions' into version_list;
    raise notice 'Hosted app_schema_versions: %', coalesce(version_list, '(empty)');
  else
    raise notice 'public.app_schema_versions is missing; stop and review Phase 2 installation.';
  end if;
  if to_regclass('public.bookings') is not null then
    execute 'select string_agg(status_count, '', '' order by status_count) from (select booking_status || '':'' || count(*)::text as status_count from public.bookings group by booking_status) counts' into booking_counts;
    raise notice 'Existing booking counts by status: %', coalesce(booking_counts, '(empty)');
  else
    raise notice 'public.bookings is missing; Phase 3 part 1 may be required after schema review.';
  end if;
end;
$$;

-- Inspect current columns, RLS status and policies relevant to the additive migration.
select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name in ('bookings', 'booking_sessions', 'money_movements', 'accounts', 'business_policy_versions')
order by table_name, ordinal_position;

select schemaname, tablename, rowsecurity
from pg_catalog.pg_tables
where schemaname = 'public'
  and tablename in ('bookings', 'booking_sessions', 'money_movements', 'accounts', 'business_policy_versions')
order by tablename;

select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_catalog.pg_policies
where schemaname = 'public'
  and tablename in ('bookings', 'booking_sessions', 'money_movements', 'accounts', 'business_policy_versions')
order by tablename, policyname;
