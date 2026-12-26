-- Phase 2 foundation. Review hosted objects and migration history before installation.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.app_schema_versions (
  version text primary key,
  installed_at timestamptz not null default now()
);
alter table public.app_schema_versions enable row level security;
revoke all on public.app_schema_versions from anon, authenticated;

insert into public.app_schema_versions(version) values ('20261226000100');
