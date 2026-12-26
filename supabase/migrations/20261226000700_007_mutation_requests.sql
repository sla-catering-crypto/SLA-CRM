create table public.mutation_requests (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.profiles(id),
  request_key uuid not null,
  operation text not null check (length(operation) between 3 and 80),
  request_hash text not null check (request_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  unique (actor_id, operation, request_key)
);
alter table public.mutation_requests enable row level security;
revoke all on public.mutation_requests from anon, authenticated;

insert into public.app_schema_versions(version) values ('20261226000700');
