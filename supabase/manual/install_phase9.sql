-- Phase 9: multi-user identity, permission registry, invitations and scoped reads.
-- Existing owner-only financial RPCs and policies are intentionally retained.
begin;

do $$
begin
  if to_regclass('public.app_schema_versions') is null
     or to_regclass('public.profiles') is null
     or to_regclass('public.app_roles') is null
     or to_regclass('public.app_permissions') is null
     or to_regclass('public.app_role_permissions') is null
     or to_regclass('public.audit_logs') is null
     or to_regclass('public.booking_staff') is null
     or to_regclass('public.booking_staff_sessions') is null
     or to_regclass('public.push_subscriptions') is null
     or to_regclass('public.bookings') is null
     or to_regclass('public.customers') is null
     or to_regclass('public.booking_sessions') is null
     or to_regclass('public.booking_menu_items') is null
     or to_regclass('public.accounts') is null
     or to_regclass('public.money_movements') is null
     or to_regclass('public.expenses') is null
     or to_regclass('public.suppliers') is null
     or to_regclass('public.monthly_budgets') is null
     or to_regclass('public.budget_allocations') is null
     or to_regclass('public.budget_revisions') is null
     or to_regclass('public.budget_alerts') is null
     or to_regprocedure('private.active_owner(boolean)') is null then
    raise exception 'Phase 9 prerequisites are missing; review Phases 2, 4 and 8 before installation';
  end if;
  if not exists(select 1 from public.app_schema_versions where version='20261227001700') then
    raise exception 'Phase 8 marker 017 must be present before Phase 9 installation';
  end if;
  if exists (select 1 from public.app_schema_versions where version = '20261227001800') then
    raise exception 'Phase 9 migration marker already exists; run the read-only verifier instead of reinstalling';
  end if;
  if to_regclass('public.user_invitations') is not null or to_regclass('public.user_permission_overrides') is not null
     or to_regclass('public.worker_profile_links') is not null or to_regclass('private.profile_code_sequence') is not null
     or to_regprocedure('public.has_permission(text)') is not null then
    raise exception 'Phase 9 objects exist without a migration marker; stop for manual schema review';
  end if;
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name='profiles'
      and column_name in ('profile_code','access_revision','last_sign_in_at'))
     or exists(select 1 from information_schema.columns where table_schema='public' and table_name='app_roles'
      and column_name='display_name') then
    raise exception 'Phase 9 columns exist without a migration marker; stop for manual schema review';
  end if;
  if exists (select 1 from public.profiles p left join auth.users u on u.id = p.id where u.id is null) then
    raise exception 'A profile has no matching Auth identity; stop for manual review';
  end if;
  if (select count(*) from public.profiles where role_code='super_admin' and active)<>1 then
    raise exception 'Exactly one active Super Admin is required before Phase 9 installation';
  end if;
end;
$$;

create sequence private.profile_code_sequence start with 1;

alter table public.profiles
  add column email text,
  add column mobile_number text,
  add column profile_code text,
  add column designation text not null default '',
  add column joining_date date,
  add column profile_image_path text,
  add column last_sign_in_at timestamptz,
  add column created_by uuid references public.profiles(id) on delete restrict,
  add column updated_by uuid references public.profiles(id) on delete restrict,
  add column access_revision integer not null default 1 check (access_revision > 0);

update public.profiles p
set email = pg_catalog.lower(pg_catalog.btrim(u.email)),
    profile_code = 'SLA-U-' || pg_catalog.lpad(nextval('private.profile_code_sequence')::text, 6, '0')
from auth.users u
where u.id = p.id;

do $$
begin
  if exists (select 1 from public.profiles where email is null or email = '') then
    raise exception 'A profile has no Auth email; resolve the identity manually before Phase 9 installation';
  end if;
  if exists (select 1 from public.profiles group by pg_catalog.lower(email) having count(*)>1) then
    raise exception 'Duplicate Auth emails exist across profiles; resolve them manually before Phase 9 installation';
  end if;
end;
$$;

alter table public.profiles alter column email set not null;
alter table public.profiles alter column profile_code set not null;
create unique index profiles_email_lower_uq on public.profiles (pg_catalog.lower(email));
create unique index profiles_profile_code_uq on public.profiles (profile_code);
create index profiles_active_role_idx on public.profiles (role_code, id) where active;

alter table public.app_roles
  add column display_name text not null default '',
  add column description text not null default '';
update public.app_roles set
  display_name = case code when 'super_admin' then 'Super Admin' when 'admin' then 'Admin'
    when 'accountant' then 'Accountant' when 'staff' then 'Staff' else code end,
  description = case code when 'super_admin' then 'Owner-controlled full application access.'
    when 'admin' then 'Operational customer, booking and event access.'
    when 'accountant' then 'Authorized accounting and settlement access.'
    when 'staff' then 'Assigned event details for verified staff identities.' else '' end;
update public.app_roles set enabled = true where code in ('admin', 'accountant', 'staff');

alter table public.app_permissions
  add column module text not null default 'workspace',
  add column label text not null default '',
  add column owner_only boolean not null default false;

insert into public.app_permissions(code,module,label,owner_only) values
  ('workspace.access','workspace','Open the protected workspace',false),
  ('dashboard.view','dashboard','View the role-appropriate dashboard',false),
  ('dashboard.financial_summary','dashboard','View approved financial summaries',false),
  ('customers.view','customers','View customer records',false),
  ('customers.create','customers','Create customers',false),
  ('customers.update','customers','Edit customers',false),
  ('customers.archive','customers','Archive customers',false),
  ('bookings.view','bookings','View bookings',false),
  ('bookings.view_assigned','bookings','View explicitly assigned events',false),
  ('bookings.create','bookings','Create booking drafts',false),
  ('bookings.update','bookings','Edit booking drafts',false),
  ('bookings.confirm','bookings','Confirm bookings',false),
  ('bookings.cancel','bookings','Cancel bookings',false),
  ('bookings.complete','bookings','Complete meal sessions',false),
  ('vanta.view','vanta','View Outside Vanta events',false),
  ('vanta.create','vanta','Create Outside Vanta events',false),
  ('vanta.update','vanta','Edit Outside Vanta events',false),
  ('calendar.view','calendar','View the business calendar',false),
  ('calendar.view_assigned','calendar','View assigned event dates',false),
  ('staff.view','staff','View approved staff records',false),
  ('staff.view_assigned','staff','View own event assignments',false),
  ('staff.assign','staff','Assign registered staff to events',false),
  ('staff.update','staff','Edit approved staff assignments',false),
  ('wages.view','wages','View authorized wage records',false),
  ('wages.view_own','wages','View own linked wage information',false),
  ('wages.pay','wages','Record authorized wage settlements',false),
  ('payments.view','payments','View authorized customer payments',false),
  ('payments.record','payments','Record authorized customer collections',false),
  ('payments.refund','payments','Issue authorized refunds',false),
  ('payments.reverse','payments','Reverse an authorized payment',true),
  ('expenses.view','expenses','View authorized expenses',false),
  ('expenses.create','expenses','Submit expenses',false),
  ('expenses.update','expenses','Edit eligible expenses',false),
  ('expenses.approve','expenses','Approve expenses',false),
  ('suppliers.view','suppliers','View suppliers',false),
  ('suppliers.manage','suppliers','Manage suppliers',false),
  ('finance.view','finance','View approved finance records',false),
  ('finance.accounts','finance','View payment accounts',false),
  ('finance.reconcile','finance','Reconcile accounts',false),
  ('finance.owner_transactions','finance','Create owner contributions or withdrawals',true),
  ('budgets.view','budgets','View monthly budgets',false),
  ('budgets.manage','budgets','Manage monthly budgets',true),
  ('reports.view','reports','View authorized reports',false),
  ('reports.financial','reports','View financial reports',false),
  ('reports.export','reports','Export authorized reports',false),
  ('documents.view','documents','View authorized documents',false),
  ('documents.view_assigned','documents','View assigned event documents',false),
  ('documents.generate','documents','Generate approved documents',false),
  ('documents.share','documents','Share approved documents',false),
  ('users.manage','users','Manage invited application profiles',true),
  ('roles.manage','roles','Manage role templates and overrides',true),
  ('audit.view','audit','View protected activity history',true),
  ('settings.business','settings','Change business identity settings',true),
  ('settings.policies','settings','Change business and financial policies',true),
  ('settings.security','settings','Change account security settings',true),
  ('backups.manage','backups','Manage backup and recovery settings',true),
  ('profile.update_own','profile','Edit own non-security profile details',false),
  ('notifications.view_own','notifications','View own notifications',false)
on conflict (code) do update set module = excluded.module, label = excluded.label, owner_only = excluded.owner_only;

insert into public.app_role_permissions(role_code,permission_code)
select 'super_admin', p.code from public.app_permissions p
on conflict do nothing;

insert into public.app_role_permissions(role_code,permission_code) values
 ('admin','workspace.access'),('admin','dashboard.view'),
 ('admin','customers.view'),('admin','customers.create'),('admin','customers.update'),
 ('admin','bookings.view'),('admin','bookings.create'),('admin','bookings.update'),('admin','bookings.confirm'),('admin','bookings.cancel'),('admin','bookings.complete'),
 ('admin','vanta.view'),('admin','vanta.create'),('admin','vanta.update'),('admin','calendar.view'),
 ('admin','staff.view_assigned'),('admin','staff.assign'),('admin','staff.update'),
 ('admin','payments.view'),('admin','payments.record'),('admin','expenses.create'),
 ('admin','documents.view'),('admin','documents.generate'),('admin','documents.share'),('admin','notifications.view_own'),('admin','profile.update_own'),
 ('accountant','workspace.access'),('accountant','dashboard.view'),('accountant','dashboard.financial_summary'),
 ('accountant','customers.view'),('accountant','bookings.view'),('accountant','vanta.view'),('accountant','calendar.view'),
 ('accountant','staff.view'),('accountant','wages.view'),('accountant','wages.pay'),
 ('accountant','payments.view'),('accountant','payments.record'),('accountant','payments.refund'),
 ('accountant','expenses.view'),('accountant','expenses.create'),('accountant','expenses.update'),('accountant','expenses.approve'),
 ('accountant','suppliers.view'),('accountant','suppliers.manage'),('accountant','finance.view'),('accountant','finance.accounts'),('accountant','finance.reconcile'),
 ('accountant','budgets.view'),('accountant','reports.view'),('accountant','reports.financial'),('accountant','reports.export'),
 ('accountant','documents.view'),('accountant','documents.generate'),('accountant','notifications.view_own'),('accountant','profile.update_own'),
 ('staff','workspace.access'),('staff','dashboard.view'),('staff','bookings.view_assigned'),('staff','calendar.view_assigned'),
 ('staff','staff.view_assigned'),('staff','documents.view_assigned'),('staff','notifications.view_own'),('staff','profile.update_own')
on conflict do nothing;

create table public.user_permission_overrides (
  user_id uuid not null references public.profiles(id) on delete restrict,
  permission_code text not null references public.app_permissions(code) on delete restrict,
  allowed boolean not null,
  reason text not null check (length(btrim(reason)) between 8 and 500),
  changed_by uuid not null references public.profiles(id) on delete restrict,
  changed_at timestamptz not null default now(),
  primary key(user_id, permission_code)
);

create table public.user_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = pg_catalog.lower(pg_catalog.btrim(email))),
  display_name text not null check (length(btrim(display_name)) between 1 and 120),
  mobile_number text,
  role_code text not null references public.app_roles(code) on delete restrict check (role_code in ('admin','accountant','staff')),
  designation text not null default '' check (length(designation) <= 120),
  joining_date date,
  status text not null default 'reserved' check (status in ('reserved','sent','accepted','revoked','expired','failed')),
  auth_user_id uuid references auth.users(id) on delete restrict,
  profile_id uuid references public.profiles(id) on delete restrict,
  invited_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  expires_at timestamptz not null default (now() + interval '1 hour'),
  accepted_at timestamptz,
  revoked_at timestamptz,
  updated_at timestamptz not null default now(),
  check ((status in ('reserved','failed','revoked') and auth_user_id is null and profile_id is null)
    or (status in ('sent','accepted','expired','revoked') and auth_user_id is not null and profile_id = auth_user_id)),
  check ((status = 'accepted' and accepted_at is not null) or status <> 'accepted'),
  check ((status = 'revoked' and revoked_at is not null) or status <> 'revoked')
);
create unique index user_invitations_email_pending_uq on public.user_invitations(email)
  where status in ('reserved','sent');
create index user_invitations_created_idx on public.user_invitations(created_at desc,id desc);

create table public.worker_profile_links (
  id uuid primary key default gen_random_uuid(),
  booking_staff_id uuid not null references public.booking_staff(id) on delete restrict,
  profile_id uuid not null references public.profiles(id) on delete restrict,
  verified_by uuid not null references public.profiles(id) on delete restrict,
  verified_at timestamptz not null default now(),
  revoked_at timestamptz,
  reason text not null check (length(btrim(reason)) between 8 and 500),
  unique(booking_staff_id)
);
create index worker_profile_links_profile_idx on public.worker_profile_links(profile_id,verified_at desc) where revoked_at is null;

alter table public.user_permission_overrides enable row level security;
alter table public.user_invitations enable row level security;
alter table public.worker_profile_links enable row level security;
revoke all on public.user_permission_overrides, public.user_invitations, public.worker_profile_links from anon, authenticated;
revoke all on public.app_roles, public.app_permissions, public.app_role_permissions from anon, authenticated;

create or replace function public.has_permission(p_permission_code text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare role_value text; active_value boolean; enabled_value boolean; owner_only_value boolean; override_value boolean;
begin
  if auth.uid() is null or p_permission_code is null then return false; end if;
  select p.role_code,p.active,r.enabled into role_value,active_value,enabled_value
    from public.profiles p join public.app_roles r on r.code=p.role_code where p.id=auth.uid();
  if not found or not active_value or not enabled_value then return false; end if;
  select p.owner_only into owner_only_value from public.app_permissions p where p.code=p_permission_code;
  if not found then return false; end if;
  if role_value='super_admin' then return true; end if;
  if owner_only_value then return false; end if;
  select o.allowed into override_value from public.user_permission_overrides o
    where o.user_id=auth.uid() and o.permission_code=p_permission_code;
  if found then return override_value; end if;
  return exists(select 1 from public.app_role_permissions rp
    where rp.role_code=role_value and rp.permission_code=p_permission_code);
end;
$$;
revoke all on function public.has_permission(text) from public, anon;
grant execute on function public.has_permission(text) to authenticated;

create or replace function public.get_my_effective_permissions()
returns table(permission_code text,allowed boolean,source text)
language sql stable security definer set search_path = '' as $$
  select p.code, public.has_permission(p.code),
    case when p.owner_only and (select pr.role_code from public.profiles pr where pr.id=auth.uid())='super_admin' then 'owner'
      when exists(select 1 from public.user_permission_overrides o where o.user_id=auth.uid() and o.permission_code=p.code) then 'individual'
      when exists(select 1 from public.app_role_permissions rp join public.profiles pr on pr.role_code=rp.role_code where pr.id=auth.uid() and rp.permission_code=p.code) then 'role'
      else 'denied' end
  from public.app_permissions p where auth.uid() is not null and exists(
    select 1 from public.profiles pr join public.app_roles r on r.code=pr.role_code where pr.id=auth.uid() and pr.active and r.enabled)
  order by p.module,p.code;
$$;
revoke all on function public.get_my_effective_permissions() from public,anon;
grant execute on function public.get_my_effective_permissions() to authenticated;

create function private.phase9_sanitize_reason(p_value text)
returns text language sql immutable set search_path = '' as $$
  select left(
    pg_catalog.regexp_replace(
      pg_catalog.regexp_replace(coalesce(p_value,''), '(password|access.?token|refresh.?token|secret|mfa)[[:space:]]*[:=][[:space:]]*[^[:space:],;]+', '\1=[redacted]', 'gi'),
      '[0-9]{8,}', '[redacted number]', 'g'), 500)
$$;
revoke all on function private.phase9_sanitize_reason(text) from public,anon,authenticated;

create function public.reserve_user_invitation(
  p_email text,p_display_name text,p_mobile_number text,p_role_code text,p_designation text,p_joining_date date,p_reason text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid; normalized_email text;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  normalized_email:=pg_catalog.lower(pg_catalog.btrim(coalesce(p_email,'')));
  if normalized_email !~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$'
    or length(normalized_email)>254 or length(btrim(coalesce(p_display_name,''))) not between 1 and 120
    or p_role_code is null or p_role_code not in ('admin','accountant','staff') or length(btrim(coalesce(p_reason,''))) not between 8 and 500
    or length(btrim(coalesce(p_designation,'')))>120 then
    raise exception 'invalid invitation details' using errcode='22023';
  end if;
  if p_mobile_number is not null and p_mobile_number !~ '^\+?[0-9 ()-]{10,20}$' then
    raise exception 'invalid mobile number' using errcode='22023';
  end if;
  update public.user_invitations set status='expired',updated_at=now()
    where status='sent' and expires_at<=now();
  if exists(select 1 from public.profiles p where pg_catalog.lower(p.email)=normalized_email)
    or exists(select 1 from public.user_invitations i where i.email=normalized_email and i.status in ('reserved','sent')) then
    raise exception 'an account or active invitation already exists for this email' using errcode='23505';
  end if;
  insert into public.user_invitations(email,display_name,mobile_number,role_code,designation,joining_date,invited_by)
  values(normalized_email,btrim(p_display_name),nullif(btrim(p_mobile_number),''),p_role_code,btrim(coalesce(p_designation,'')),p_joining_date,auth.uid())
  returning id into new_id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
  values(auth.uid(),'user.invitation_reserved','user_invitation',new_id::text,jsonb_build_object('role_code',p_role_code,'reason',private.phase9_sanitize_reason(p_reason)));
  return new_id;
end;
$$;

create function public.complete_user_invitation(p_invitation_id uuid,p_auth_user_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare invitation public.user_invitations%rowtype; auth_email text; new_profile_code text;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  select * into invitation from public.user_invitations where id=p_invitation_id for update;
  if not found or invitation.status<>'reserved' or p_auth_user_id is null then raise exception 'invitation is no longer reserved' using errcode='P0002'; end if;
  select pg_catalog.lower(pg_catalog.btrim(u.email)) into auth_email from auth.users u where u.id=p_auth_user_id;
  if auth_email is distinct from invitation.email then raise exception 'invited Auth identity does not match the reserved email' using errcode='42501'; end if;
  new_profile_code:='SLA-U-'||pg_catalog.lpad(nextval('private.profile_code_sequence')::text,6,'0');
  insert into public.profiles(id,role_code,display_name,active,email,mobile_number,profile_code,designation,joining_date,created_by,updated_by)
    values(p_auth_user_id,invitation.role_code,invitation.display_name,false,invitation.email,invitation.mobile_number,new_profile_code,
      invitation.designation,invitation.joining_date,auth.uid(),auth.uid());
  update public.user_invitations set status='sent',auth_user_id=p_auth_user_id,profile_id=p_auth_user_id,sent_at=now(),updated_at=now()
    where id=p_invitation_id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(auth.uid(),'user.invitation_sent','profile',p_auth_user_id::text,jsonb_build_object('role_code',invitation.role_code));
  return p_auth_user_id;
end;
$$;

create function public.accept_user_invitation(p_invitation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare auth_email text; is_email_verified boolean;
begin
  if auth.uid() is null then raise exception 'not authorized' using errcode='42501'; end if;
  select pg_catalog.lower(pg_catalog.btrim(u.email)),u.email_confirmed_at is not null into auth_email,is_email_verified
    from auth.users u where u.id=auth.uid();
  if not coalesce(is_email_verified,false) then raise exception 'invited email is not verified' using errcode='42501'; end if;
  update public.user_invitations set status='accepted',accepted_at=now(),updated_at=now()
    where id=p_invitation_id and status='sent' and expires_at>now() and auth_user_id=auth.uid() and email=auth_email;
  if not found then raise exception 'invitation is invalid, expired, revoked or already accepted' using errcode='42501'; end if;
  update public.profiles set active=true,deactivated_at=null,last_sign_in_at=now(),updated_at=now(),access_revision=access_revision+1
    where id=auth.uid() and role_code in ('admin','accountant','staff') and not active;
  if not found then raise exception 'invited profile is missing or already active' using errcode='42501'; end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(auth.uid(),'user.invitation_accepted','profile',auth.uid()::text,'{}'::jsonb);
end;
$$;

create function public.get_managed_profiles()
returns table(id uuid,profile_code text,email text,display_name text,mobile_number text,role_code text,active boolean,
  designation text,joining_date date,last_sign_in_at timestamptz,created_at timestamptz,access_revision integer,invitation_status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  return query select p.id,p.profile_code,p.email,p.display_name,p.mobile_number,p.role_code,p.active,p.designation,p.joining_date,
    p.last_sign_in_at,p.created_at,p.access_revision,i.status
    from public.profiles p left join lateral (select ui.status from public.user_invitations ui where ui.profile_id=p.id
      order by ui.created_at desc limit 1) i on true order by p.created_at,p.id;
end;
$$;

create function public.get_managed_invitations()
returns table(id uuid,email text,display_name text,role_code text,status text,created_at timestamptz,sent_at timestamptz,expires_at timestamptz,profile_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  return query select i.id,i.email,i.display_name,i.role_code,
    case when i.status='sent' and i.expires_at<=now() then 'expired' else i.status end,
    i.created_at,i.sent_at,i.expires_at,i.profile_id
    from public.user_invitations i order by i.created_at desc,i.id desc;
end;
$$;

create function public.update_managed_profile(
  p_user_id uuid,p_display_name text,p_mobile_number text,p_role_code text,p_designation text,p_joining_date date,
  p_active boolean,p_expected_revision integer,p_reason text
) returns integer language plpgsql security definer set search_path = '' as $$
declare target public.profiles%rowtype; active_super_count integer; next_revision integer;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if p_user_id is null or p_user_id=auth.uid() or p_expected_revision is null or p_active is null
    or p_role_code is null or p_role_code not in ('admin','accountant','staff')
    or length(btrim(coalesce(p_display_name,''))) not between 1 and 120
    or length(btrim(coalesce(p_designation,'')))>120 or length(btrim(coalesce(p_reason,''))) not between 8 and 500 then
    raise exception 'invalid profile change' using errcode='22023';
  end if;
  if p_mobile_number is not null and p_mobile_number !~ '^\+?[0-9 ()-]{10,20}$' then raise exception 'invalid mobile number' using errcode='22023'; end if;
  select * into target from public.profiles where id=p_user_id for update;
  if not found or target.access_revision<>p_expected_revision then raise exception 'profile changed; refresh and retry' using errcode='40001'; end if;
  if target.role_code='super_admin' then
    select count(*) into active_super_count from public.profiles where role_code='super_admin' and active;
    if not p_active or p_role_code<>'super_admin' or active_super_count<=1 then
      raise exception 'the owner Super Admin cannot be removed through ordinary profile management' using errcode='42501';
    end if;
  end if;
  update public.profiles set display_name=btrim(p_display_name),mobile_number=nullif(btrim(p_mobile_number),''),role_code=p_role_code,
    designation=btrim(coalesce(p_designation,'')),joining_date=p_joining_date,active=p_active,
    deactivated_at=case when p_active then null else coalesce(deactivated_at,now()) end,
    updated_at=now(),updated_by=auth.uid(),access_revision=access_revision+1
    where id=p_user_id returning access_revision into next_revision;
  if not p_active then update public.push_subscriptions set active=false,updated_at=now() where user_id=p_user_id and active; end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(auth.uid(),case when p_active then 'user.profile_updated' else 'user.suspended' end,'profile',p_user_id::text,
      jsonb_build_object('role_code_before',target.role_code,'role_code_after',p_role_code,'active_before',target.active,'active_after',p_active,'reason',private.phase9_sanitize_reason(p_reason)));
  return next_revision;
end;
$$;

create function public.set_user_permission_overrides(p_user_id uuid,p_overrides jsonb,p_expected_revision integer,p_reason text)
returns integer language plpgsql security definer set search_path = '' as $$
declare target public.profiles%rowtype; item jsonb; permission_value text; allowed_value boolean; next_revision integer;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if p_user_id is null or p_user_id=auth.uid() or p_expected_revision is null or p_overrides is null or jsonb_typeof(p_overrides) is distinct from 'array'
    or jsonb_array_length(p_overrides)>100 or length(btrim(coalesce(p_reason,''))) not between 8 and 500 then
    raise exception 'invalid permission update' using errcode='22023';
  end if;
  select * into target from public.profiles where id=p_user_id for update;
  if not found or target.role_code='super_admin' then raise exception 'Super Admin permissions cannot be customized here' using errcode='42501'; end if;
  if target.access_revision<>p_expected_revision then raise exception 'profile changed; refresh and retry' using errcode='40001'; end if;
  for item in select value from jsonb_array_elements(p_overrides) loop
    permission_value:=item->>'permission_code';
    if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'allowed') is distinct from 'boolean'
      or not exists(select 1 from public.app_permissions p where p.code=permission_value and not p.owner_only) then
      raise exception 'permission update contains an invalid or owner-only permission' using errcode='22023';
    end if;
    if exists(select 1 from jsonb_array_elements(p_overrides) x group by x.value->>'permission_code' having count(*)>1) then
      raise exception 'duplicate permission in update' using errcode='22023';
    end if;
  end loop;
  delete from public.user_permission_overrides where user_id=p_user_id;
  insert into public.user_permission_overrides(user_id,permission_code,allowed,reason,changed_by)
    select p_user_id,x.value->>'permission_code',(x.value->>'allowed')::boolean,private.phase9_sanitize_reason(p_reason),auth.uid()
    from jsonb_array_elements(p_overrides) x;
  update public.profiles set access_revision=access_revision+1,updated_at=now(),updated_by=auth.uid()
    where id=p_user_id returning access_revision into next_revision;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(auth.uid(),'user.permissions_changed','profile',p_user_id::text,jsonb_build_object('override_count',jsonb_array_length(p_overrides),'reason',private.phase9_sanitize_reason(p_reason)));
  return next_revision;
end;
$$;

create function public.get_user_permission_overrides(p_user_id uuid)
returns table(permission_code text,allowed boolean,reason text,changed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  return query select o.permission_code,o.allowed,o.reason,o.changed_at from public.user_permission_overrides o where o.user_id=p_user_id order by o.permission_code;
end;
$$;

create function public.revoke_user_invitation(p_invitation_id uuid,p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare target public.user_invitations%rowtype;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if length(btrim(coalesce(p_reason,''))) not between 8 and 500 then raise exception 'a reason is required' using errcode='22023'; end if;
  select * into target from public.user_invitations where id=p_invitation_id for update;
  if not found or target.status not in ('reserved','sent') then raise exception 'invitation is not pending' using errcode='P0002'; end if;
  update public.user_invitations set status='revoked',revoked_at=now(),updated_at=now() where id=p_invitation_id;
  if target.profile_id is not null then
    update public.profiles set active=false,deactivated_at=coalesce(deactivated_at,now()),updated_at=now(),updated_by=auth.uid(),access_revision=access_revision+1 where id=target.profile_id;
    update public.push_subscriptions set active=false,updated_at=now() where user_id=target.profile_id and active;
  end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(auth.uid(),'user.invitation_revoked','user_invitation',p_invitation_id::text,jsonb_build_object('reason',private.phase9_sanitize_reason(p_reason)));
  return target.auth_user_id;
end;
$$;

create function public.link_verified_staff_profile(p_profile_id uuid,p_booking_staff_id uuid,p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_link_id uuid;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if p_profile_id is null or p_booking_staff_id is null or length(btrim(coalesce(p_reason,''))) not between 8 and 500
    or not exists(select 1 from public.profiles where id=p_profile_id and role_code='staff' and active)
    or not exists(select 1 from public.booking_staff where id=p_booking_staff_id) then
    raise exception 'choose an active Staff profile and an existing worker record' using errcode='22023';
  end if;
  insert into public.worker_profile_links(booking_staff_id,profile_id,verified_by,reason)
    values(p_booking_staff_id,p_profile_id,auth.uid(),private.phase9_sanitize_reason(p_reason)) returning id into new_link_id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(auth.uid(),'staff.identity_linked','booking_staff',p_booking_staff_id::text,jsonb_build_object('profile_id',p_profile_id,'reason',private.phase9_sanitize_reason(p_reason)));
  return new_link_id;
end;
$$;

create function public.revoke_verified_staff_profile_link(p_link_id uuid,p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare target public.worker_profile_links%rowtype;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if length(btrim(coalesce(p_reason,''))) not between 8 and 500 then raise exception 'a reason is required' using errcode='22023'; end if;
  update public.worker_profile_links set revoked_at=now(),reason=left(btrim(reason)||' | revoked: '||private.phase9_sanitize_reason(p_reason),500)
    where id=p_link_id and revoked_at is null returning * into target;
  if not found then raise exception 'active staff identity link not found' using errcode='P0002'; end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(auth.uid(),'staff.identity_link_revoked','worker_profile_link',p_link_id::text,jsonb_build_object('profile_id',target.profile_id,'booking_staff_id',target.booking_staff_id,'reason',private.phase9_sanitize_reason(p_reason)));
end;
$$;

create function public.get_unlinked_worker_records()
returns table(booking_staff_id uuid,booking_code text,worker_name text,mobile_hint text,work_date date,worker_role text,assignment_status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  return query select bs.id,b.booking_code,bs.worker_name,
    case when bs.mobile_number is null then null else '••••'||right(pg_catalog.regexp_replace(bs.mobile_number,'[^0-9]','','g'),4) end,
    bs.work_date,bs.worker_role,bs.assignment_status
  from public.booking_staff bs join public.bookings b on b.id=bs.booking_id
  where not exists(select 1 from public.worker_profile_links l where l.booking_staff_id=bs.id and l.revoked_at is null)
  order by bs.work_date desc,bs.created_at desc,bs.id limit 1000;
end;
$$;

create function public.get_worker_profile_links(p_profile_id uuid)
returns table(link_id uuid,booking_staff_id uuid,booking_code text,work_date date,worker_role text,verified_at timestamptz,revoked_at timestamptz,reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  return query select l.id,l.booking_staff_id,b.booking_code,bs.work_date,bs.worker_role,l.verified_at,l.revoked_at,l.reason
    from public.worker_profile_links l join public.booking_staff bs on bs.id=l.booking_staff_id join public.bookings b on b.id=bs.booking_id
    where l.profile_id=p_profile_id order by l.verified_at desc,l.id;
end;
$$;

create function public.get_admin_dashboard_events(p_days_ahead integer default 14)
returns table(booking_id uuid,booking_code text,customer_name text,function_type text,event_start timestamptz,event_end timestamptz,
  venue text,session_name text,booking_status text,assigned_staff_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_permission('bookings.view') or (select role_code from public.profiles where id=auth.uid())<>'admin'
    or p_days_ahead not between 0 and 31 then raise exception 'not authorized' using errcode='42501'; end if;
  return query select b.id,b.booking_code,c.full_name,b.function_type,s.starts_at,s.ends_at,
    coalesce(nullif(s.venue_override,''),b.default_venue),s.session_name,b.booking_status,
    (select count(*) from public.booking_staff bs where bs.booking_id=b.id and bs.assignment_status<>'cancelled')
    from public.bookings b join public.customers c on c.id=b.customer_id
    join public.booking_sessions s on s.booking_id=b.id
    where b.booking_status in ('confirmed','in_progress')
      and s.starts_at >= date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
      and s.starts_at < (date_trunc('day',now() at time zone 'Asia/Kolkata') + (p_days_ahead+1)*interval '1 day') at time zone 'Asia/Kolkata'
    order by s.starts_at,b.booking_code limit 250;
end;
$$;

create function public.get_my_staff_dashboard()
returns table(booking_code text,work_date date,worker_role text,venue text,function_type text,starts_at timestamptz,ends_at timestamptz,
  session_name text,menu_items jsonb,own_salary numeric,assignment_status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_permission('bookings.view_assigned') or (select role_code from public.profiles where id=auth.uid())<>'staff' then
    raise exception 'not authorized' using errcode='42501';
  end if;
  return query select b.booking_code,bs.work_date,bs.worker_role,coalesce(nullif(s.venue_override,''),b.default_venue),b.function_type,
    s.starts_at,s.ends_at,s.session_name,
    coalesce((select jsonb_agg(jsonb_build_object('dish_name',m.dish_name,'food_type',m.food_type,'category',m.category) order by m.display_order)
      from public.booking_menu_items m where m.booking_session_id=s.id),'[]'::jsonb),
    case when public.has_permission('wages.view_own') then bs.agreed_salary else null end,
    bs.assignment_status
    from public.worker_profile_links l join public.booking_staff bs on bs.id=l.booking_staff_id
    join public.bookings b on b.id=bs.booking_id
    left join public.booking_staff_sessions bss on bss.staff_assignment_id=bs.id and bss.booking_id=bs.booking_id
    left join public.booking_sessions s on s.id=bss.booking_session_id and s.booking_id=bss.booking_id
    where l.profile_id=auth.uid() and l.revoked_at is null and bs.assignment_status<>'cancelled'
      and b.booking_status in ('confirmed','in_progress') and bs.work_date>=(now() at time zone 'Asia/Kolkata')::date
    order by bs.work_date,s.starts_at nulls last,b.booking_code;
end;
$$;

create function public.record_profile_sign_in()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  update public.profiles set last_sign_in_at=now() where id=auth.uid() and active;
end;
$$;

-- Role-based read policies. Existing owner policies remain in place.
create policy phase9_admin_read_customers on public.customers for select to authenticated
  using ((select public.has_permission('customers.view')) and (select role_code from public.profiles where id=auth.uid())='admin');
create policy phase9_accountant_read_customers on public.customers for select to authenticated
  using ((select public.has_permission('customers.view')) and (select role_code from public.profiles where id=auth.uid())='accountant');
create policy phase9_admin_read_bookings on public.bookings for select to authenticated
  using ((select public.has_permission('bookings.view')) and (select role_code from public.profiles where id=auth.uid())='admin');
create policy phase9_accountant_read_bookings on public.bookings for select to authenticated
  using ((select public.has_permission('bookings.view')) and (select role_code from public.profiles where id=auth.uid())='accountant');
create policy phase9_admin_read_sessions on public.booking_sessions for select to authenticated
  using ((select public.has_permission('bookings.view')) and (select role_code from public.profiles where id=auth.uid())='admin');
create policy phase9_accountant_read_sessions on public.booking_sessions for select to authenticated
  using ((select public.has_permission('bookings.view')) and (select role_code from public.profiles where id=auth.uid())='accountant');
create policy phase9_admin_read_menus on public.booking_menu_items for select to authenticated
  using ((select public.has_permission('bookings.view')) and (select role_code from public.profiles where id=auth.uid())='admin');
create policy phase9_accountant_read_movements on public.money_movements for select to authenticated
  using ((select public.has_permission('payments.view')) and (select role_code from public.profiles where id=auth.uid())='accountant');
create policy phase9_accountant_read_accounts on public.accounts for select to authenticated
  using ((select public.has_permission('finance.accounts')) and (select role_code from public.profiles where id=auth.uid())='accountant');
create policy phase9_accountant_read_expenses on public.expenses for select to authenticated
  using ((select public.has_permission('expenses.view')) and (select role_code from public.profiles where id=auth.uid())='accountant');
create policy phase9_accountant_read_suppliers on public.suppliers for select to authenticated
  using ((select public.has_permission('suppliers.view')) and (select role_code from public.profiles where id=auth.uid())='accountant');
create policy phase9_accountant_read_budget on public.monthly_budgets for select to authenticated
  using ((select public.has_permission('budgets.view')) and (select role_code from public.profiles where id=auth.uid())='accountant');
create policy phase9_accountant_read_budget_allocations on public.budget_allocations for select to authenticated
  using ((select public.has_permission('budgets.view')) and (select role_code from public.profiles where id=auth.uid())='accountant');
create policy phase9_accountant_read_budget_revisions on public.budget_revisions for select to authenticated
  using ((select public.has_permission('budgets.view')) and (select role_code from public.profiles where id=auth.uid())='accountant');
create policy phase9_accountant_read_budget_alerts on public.budget_alerts for select to authenticated
  using ((select public.has_permission('budgets.view')) and (select role_code from public.profiles where id=auth.uid())='accountant');

revoke all on function public.reserve_user_invitation(text,text,text,text,text,date,text) from public,anon,authenticated;
revoke all on function public.complete_user_invitation(uuid,uuid) from public,anon,authenticated;
revoke all on function public.accept_user_invitation(uuid) from public,anon,authenticated;
revoke all on function public.get_managed_profiles() from public,anon,authenticated;
revoke all on function public.get_managed_invitations() from public,anon,authenticated;
revoke all on function public.update_managed_profile(uuid,text,text,text,text,date,boolean,integer,text) from public,anon,authenticated;
revoke all on function public.set_user_permission_overrides(uuid,jsonb,integer,text) from public,anon,authenticated;
revoke all on function public.get_user_permission_overrides(uuid) from public,anon,authenticated;
revoke all on function public.revoke_user_invitation(uuid,text) from public,anon,authenticated;
revoke all on function public.link_verified_staff_profile(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.revoke_verified_staff_profile_link(uuid,text) from public,anon,authenticated;
revoke all on function public.get_unlinked_worker_records() from public,anon,authenticated;
revoke all on function public.get_worker_profile_links(uuid) from public,anon,authenticated;
revoke all on function public.get_admin_dashboard_events(integer) from public,anon,authenticated;
revoke all on function public.get_my_staff_dashboard() from public,anon,authenticated;
revoke all on function public.record_profile_sign_in() from public,anon,authenticated;
grant execute on function public.reserve_user_invitation(text,text,text,text,text,date,text) to authenticated;
grant execute on function public.complete_user_invitation(uuid,uuid) to authenticated;
grant execute on function public.accept_user_invitation(uuid) to authenticated;
grant execute on function public.get_managed_profiles() to authenticated;
grant execute on function public.get_managed_invitations() to authenticated;
grant execute on function public.update_managed_profile(uuid,text,text,text,text,date,boolean,integer,text) to authenticated;
grant execute on function public.set_user_permission_overrides(uuid,jsonb,integer,text) to authenticated;
grant execute on function public.get_user_permission_overrides(uuid) to authenticated;
grant execute on function public.revoke_user_invitation(uuid,text) to authenticated;
grant execute on function public.link_verified_staff_profile(uuid,uuid,text) to authenticated;
grant execute on function public.revoke_verified_staff_profile_link(uuid,text) to authenticated;
grant execute on function public.get_unlinked_worker_records() to authenticated;
grant execute on function public.get_worker_profile_links(uuid) to authenticated;
grant execute on function public.get_admin_dashboard_events(integer) to authenticated;
grant execute on function public.get_my_staff_dashboard() to authenticated;
grant execute on function public.record_profile_sign_in() to authenticated;

do $$
begin
  if (select count(*) from public.app_permissions)<50
    or to_regprocedure('public.has_permission(text)') is null
    or to_regprocedure('public.reserve_user_invitation(text,text,text,text,text,date,text)') is null
    or to_regprocedure('public.accept_user_invitation(uuid)') is null
    or to_regprocedure('public.get_admin_dashboard_events(integer)') is null
    or to_regprocedure('public.get_my_staff_dashboard()') is null
    or to_regprocedure('public.get_unlinked_worker_records()') is null
    or to_regprocedure('public.get_worker_profile_links(uuid)') is null
    or not (select relrowsecurity from pg_class where oid='public.user_invitations'::regclass)
    or not (select relrowsecurity from pg_class where oid='public.user_permission_overrides'::regclass)
    or has_table_privilege('anon','public.user_invitations','select')
    or has_table_privilege('authenticated','public.user_invitations','select')
    or has_function_privilege('anon','public.reserve_user_invitation(text,text,text,text,text,date,text)','execute') then
    raise exception 'Phase 9 object or privilege verification failed; migration marker was not written';
  end if;
end;
$$;

insert into public.app_schema_versions(version) values ('20261227001800');
notify pgrst, 'reload schema';
commit;
