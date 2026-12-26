create table public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid references public.profiles(id),
  action text not null check (length(action) between 3 and 80),
  entity_type text not null check (length(entity_type) between 3 and 80),
  entity_id text,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object')
);
create index audit_logs_occurred_at_idx on public.audit_logs (occurred_at desc);
alter table public.audit_logs enable row level security;
revoke all on public.audit_logs from anon, authenticated;

insert into public.app_schema_versions(version) values ('20261226000600');
