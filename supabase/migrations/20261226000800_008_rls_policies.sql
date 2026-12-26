-- Read own active profile at AAL1 so MFA enrollment can precede workspace entry.
grant select on public.profiles to authenticated;
create policy read_active_own_profile on public.profiles for select to authenticated
  using (id = (select auth.uid()) and active);

create function private.active_owner(require_mfa boolean default true)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role_code = 'super_admin' and p.active
  ) and (not require_mfa or coalesce(auth.jwt()->>'aal', '') = 'aal2');
$$;
revoke all on function private.active_owner(boolean) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.active_owner(boolean) to authenticated;

grant select on public.business_settings, public.user_preferences, public.audit_logs, public.mutation_requests to authenticated;
grant insert, update on public.user_preferences to authenticated;

create policy owner_read_business_settings on public.business_settings for select to authenticated
  using ((select private.active_owner()));
create policy owner_read_preferences on public.user_preferences for select to authenticated
  using (profile_id = (select auth.uid()) and (select private.active_owner()));
create policy owner_insert_preferences on public.user_preferences for insert to authenticated
  with check (profile_id = (select auth.uid()) and (select private.active_owner()));
create policy owner_update_preferences on public.user_preferences for update to authenticated
  using (profile_id = (select auth.uid()) and (select private.active_owner()))
  with check (profile_id = (select auth.uid()) and (select private.active_owner()));

create policy owner_read_audit on public.audit_logs for select to authenticated
  using ((select private.active_owner()));
create policy owner_read_mutation_requests on public.mutation_requests for select to authenticated
  using (actor_id = (select auth.uid()) and (select private.active_owner()));

insert into public.app_schema_versions(version) values ('20261226000800');
