-- Run in Supabase SQL Editor only after creating and verifying the owner's Auth user
-- in Dashboard. Replace BOTH placeholders with the verified UUID and exact email.
-- Never paste a password into SQL. Run once after Phase 2 migrations.
begin;
do $$
declare
  owner_uuid uuid := '00000000-0000-0000-0000-000000000000'; -- REPLACE
  owner_email text := 'REPLACE_WITH_VERIFIED_OWNER_EMAIL'; -- REPLACE
  matched boolean;
begin
  if owner_uuid = '00000000-0000-0000-0000-000000000000' or owner_email = 'REPLACE_WITH_VERIFIED_OWNER_EMAIL' then
    raise exception 'Replace both owner placeholders before execution';
  end if;
  select exists (
    select 1 from auth.users
    where id = owner_uuid and lower(email) = lower(owner_email) and email_confirmed_at is not null
  ) into matched;
  if not matched then raise exception 'Verified Auth user UUID/email mismatch'; end if;
  if exists (select 1 from public.profiles where role_code = 'super_admin' and active and id <> owner_uuid) then
    raise exception 'Another active Super Admin exists; inspect before proceeding';
  end if;
  insert into public.profiles(id, role_code, display_name)
  values (owner_uuid, 'super_admin', 'G. Harsha')
  on conflict (id) do nothing;
  if not exists (select 1 from public.profiles where id = owner_uuid and role_code = 'super_admin' and active) then
    raise exception 'Owner profile exists with unexpected role or state';
  end if;
  insert into public.business_settings(singleton, business_name, updated_by)
  values (true, 'Sri Lakshmi Ammavari Catering Services', owner_uuid)
  on conflict (singleton) do nothing;
  insert into public.user_preferences(profile_id) values (owner_uuid)
  on conflict (profile_id) do nothing;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id)
  values (owner_uuid, 'owner.bootstrap', 'profile', owner_uuid::text);
end;
$$;
commit;
