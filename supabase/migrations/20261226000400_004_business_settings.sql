create table public.business_settings (
  singleton boolean primary key default true check (singleton),
  business_name text not null check (length(btrim(business_name)) between 1 and 160),
  timezone text not null default 'Asia/Kolkata' check (timezone = 'Asia/Kolkata'),
  currency text not null default 'INR' check (currency = 'INR'),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);
alter table public.business_settings enable row level security;
revoke all on public.business_settings from anon, authenticated;

insert into public.app_schema_versions(version) values ('20261226000400');
