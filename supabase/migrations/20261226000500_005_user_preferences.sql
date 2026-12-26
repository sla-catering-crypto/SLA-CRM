create table public.user_preferences (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  theme text not null default 'system' check (theme in ('system', 'g10', 'g100')),
  updated_at timestamptz not null default now()
);
alter table public.user_preferences enable row level security;
revoke all on public.user_preferences from anon, authenticated;

insert into public.app_schema_versions(version) values ('20261226000500');
