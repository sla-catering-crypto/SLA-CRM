create table public.profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  role_code text not null references public.app_roles(code),
  display_name text not null check (length(btrim(display_name)) between 1 and 120),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deactivated_at timestamptz,
  constraint deactivation_consistency check ((active and deactivated_at is null) or (not active and deactivated_at is not null))
);
create unique index one_active_super_admin on public.profiles (role_code)
  where role_code = 'super_admin' and active;
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;

insert into public.app_schema_versions(version) values ('20261226000300');
