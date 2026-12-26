create table public.app_roles (
  code text primary key check (code in ('super_admin', 'admin', 'accountant', 'staff')),
  enabled boolean not null default false
);
insert into public.app_roles (code, enabled) values
  ('super_admin', true), ('admin', false), ('accountant', false), ('staff', false);

create table public.app_permissions (
  code text primary key
);
insert into public.app_permissions (code) values ('workspace.access');

create table public.app_role_permissions (
  role_code text not null references public.app_roles(code),
  permission_code text not null references public.app_permissions(code),
  primary key (role_code, permission_code)
);
insert into public.app_role_permissions values ('super_admin', 'workspace.access');

alter table public.app_roles enable row level security;
alter table public.app_permissions enable row level security;
alter table public.app_role_permissions enable row level security;
revoke all on public.app_roles, public.app_permissions, public.app_role_permissions from anon, authenticated;

insert into public.app_schema_versions(version) values ('20261226000200');
