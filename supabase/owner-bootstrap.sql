-- Run in Supabase SQL Editor only after creating and verifying the owner's Auth user
-- in Dashboard. Confirm the UUID and email below before running.
-- Never paste a password into SQL. Run once after Phase 2 migrations.
begin;
do $$
declare
  owner_uuid uuid := 'a99233a6-e497-415c-a535-160622b84e28'; -- verified Dashboard Auth UUID
  owner_email text := 'srilakshmiammavaricatering@gmail.com'; -- authorized owner address
  matched boolean;
begin
  if owner_uuid = '00000000-0000-0000-0000-000000000000' then
    raise exception 'Replace owner UUID placeholder before execution';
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
