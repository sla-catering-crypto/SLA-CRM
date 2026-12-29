-- Phase 8: private notifications, scheduled delivery metadata, and owner budgets.
-- Apply only after Phase 7 marker 016 and its hosted verification pass.
begin;

do $$
begin
  if to_regclass('public.app_schema_versions') is null
     or to_regclass('public.profiles') is null
     or to_regclass('public.expenses') is null
     or to_regclass('public.expense_categories') is null
     or to_regclass('public.money_movements') is null
     or to_regclass('public.booking_sessions') is null
     or to_regclass('public.bookings') is null
     or to_regclass('public.notification_jobs') is not null
     or exists(select 1 from public.app_schema_versions where version='20261227001700') then
    raise exception 'Phase 8 prerequisites or objects differ; run the read-only Phase 8 preflight and review before installation';
  end if;
  if not exists(select 1 from public.app_schema_versions where version='20261227001600') then
    raise exception 'Phase 7 migration 016 must be installed and verified before Phase 8';
  end if;
  if to_regprocedure('private.active_owner(boolean)') is null
     or to_regprocedure('public.claim_mutation_request(uuid,text,text)') is null then
    raise exception 'Phase 2 authorization or idempotency prerequisites are missing';
  end if;
end;
$$;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  notification_type text not null check(notification_type in ('event_reminder','financial_reminder','budget_alert','monthly_summary','system')),
  title text not null check(length(btrim(title)) between 1 and 160),
  message text not null check(length(btrim(message)) between 1 and 2000),
  related_entity_type text check(related_entity_type is null or related_entity_type in ('booking','booking_session','expense','budget','account','system')),
  related_entity_id uuid,
  priority text not null default 'normal' check(priority in ('low','normal','high')),
  scheduled_at timestamptz,
  read_at timestamptz,
  dismissed_at timestamptz,
  dedupe_key text not null check(length(btrim(dedupe_key)) between 8 and 300),
  created_at timestamptz not null default now(),
  unique(user_id,dedupe_key)
);
create index notifications_owner_feed_idx on public.notifications(user_id,created_at desc,id desc);
create index notifications_owner_unread_idx on public.notifications(user_id,created_at desc) where read_at is null and dismissed_at is null;

create table public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  push_enabled boolean not null default false,
  event_reminders boolean not null default true,
  finance_reminders boolean not null default false,
  budget_alerts boolean not null default true,
  monthly_summary boolean not null default true,
  reminder_three_days boolean not null default true,
  reminder_one_day boolean not null default true,
  reminder_event_day boolean not null default true,
  preparation_time time,
  completion_delay_minutes integer check(completion_delay_minutes is null or completion_delay_minutes between 15 and 1440),
  updated_at timestamptz not null default now(),
  updated_by uuid not null references public.profiles(id) on delete restrict
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique check(length(endpoint) between 40 and 4096 and endpoint like 'https://%'),
  p256dh text not null check(length(p256dh) between 40 and 500),
  auth_secret text not null check(length(auth_secret) between 10 and 500),
  user_agent text not null default '' check(length(user_agent)<=500),
  active boolean not null default true,
  last_success_at timestamptz,
  last_failure_at timestamptz,
  failure_count integer not null default 0 check(failure_count>=0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id,id)
);
create index push_subscriptions_owner_active_idx on public.push_subscriptions(user_id,created_at desc) where active;

create table public.notification_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  job_type text not null check(job_type in ('event_reminder','financial_reminder','budget_alert','monthly_summary','system')),
  related_entity_type text check(related_entity_type is null or related_entity_type in ('booking','booking_session','expense','budget','account','system')),
  related_entity_id uuid,
  payload jsonb not null default '{}'::jsonb check(jsonb_typeof(payload)='object'),
  scheduled_at timestamptz not null,
  dedupe_key text not null unique check(length(btrim(dedupe_key)) between 8 and 300),
  status text not null default 'pending' check(status in ('pending','processing','delivered','failed','cancelled')),
  attempt_count integer not null default 0 check(attempt_count>=0),
  max_attempts integer not null default 5 check(max_attempts between 1 and 10),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notification_jobs_due_idx on public.notification_jobs(scheduled_at,id) where status='pending';
create index notification_jobs_stale_idx on public.notification_jobs(locked_at) where status='processing';

create table public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  push_subscription_id uuid references public.push_subscriptions(id) on delete set null,
  channel text not null check(channel in ('in_app','web_push')),
  status text not null check(status in ('pending','sent','failed','expired','skipped')),
  attempt_count integer not null default 0 check(attempt_count>=0),
  delivered_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique(notification_id,channel,push_subscription_id)
);

create table public.monthly_budgets (
  id uuid primary key default gen_random_uuid(),
  budget_year integer not null check(budget_year between 2000 and 2200),
  budget_month integer not null check(budget_month between 1 and 12),
  total_amount numeric(16,2) not null check(total_amount>=0),
  notes text not null default '' check(length(notes)<=2000),
  status text not null default 'draft' check(status in ('draft','approved','superseded')),
  revision integer not null default 1 check(revision>0),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  approved_by uuid references public.profiles(id) on delete restrict,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(budget_year,budget_month),
  check((status='approved')=(approved_by is not null and approved_at is not null))
);
create index monthly_budgets_period_idx on public.monthly_budgets(budget_year desc,budget_month desc);

create table public.budget_allocations (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references public.monthly_budgets(id) on delete restrict,
  category_id uuid not null references public.expense_categories(id) on delete restrict,
  allocated_amount numeric(16,2) not null check(allocated_amount>=0),
  created_at timestamptz not null default now(),
  unique(budget_id,category_id)
);

create table public.budget_revisions (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references public.monthly_budgets(id) on delete restrict,
  revision integer not null check(revision>0),
  reason text not null check(length(btrim(reason)) between 3 and 1000),
  snapshot jsonb not null check(jsonb_typeof(snapshot)='object'),
  changed_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(budget_id,revision)
);

create table public.budget_alerts (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references public.monthly_budgets(id) on delete restrict,
  budget_revision integer not null,
  scope_key text not null,
  category_id uuid references public.expense_categories(id) on delete restrict,
  threshold integer not null check(threshold in (80,90,100,101)),
  utilization_percent numeric(9,2) not null,
  incurred_amount numeric(16,2) not null,
  dedupe_key text not null unique,
  notification_id uuid references public.notifications(id) on delete set null,
  crossed_at timestamptz not null default now(),
  unique(budget_id,budget_revision,scope_key,threshold)
);
create index budget_alerts_period_idx on public.budget_alerts(budget_id,crossed_at desc);

alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_jobs enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.monthly_budgets enable row level security;
alter table public.budget_allocations enable row level security;
alter table public.budget_revisions enable row level security;
alter table public.budget_alerts enable row level security;

create policy owner_read_notifications on public.notifications for select to authenticated using(user_id=auth.uid() and (select private.active_owner()));
create policy owner_read_notification_preferences on public.notification_preferences for select to authenticated using(user_id=auth.uid() and (select private.active_owner()));
create policy owner_read_monthly_budgets on public.monthly_budgets for select to authenticated using((select private.active_owner()));
create policy owner_read_budget_allocations on public.budget_allocations for select to authenticated using((select private.active_owner()));
create policy owner_read_budget_revisions on public.budget_revisions for select to authenticated using((select private.active_owner()));
create policy owner_read_budget_alerts on public.budget_alerts for select to authenticated using((select private.active_owner()));

revoke all on public.notifications,public.notification_preferences,public.push_subscriptions,public.notification_jobs,public.notification_deliveries,
  public.monthly_budgets,public.budget_allocations,public.budget_revisions,public.budget_alerts from public,anon,authenticated;
grant select on public.notifications,public.notification_preferences,public.monthly_budgets,public.budget_allocations,public.budget_revisions,public.budget_alerts to authenticated;
grant select,insert,update,delete on public.notifications,public.notification_preferences,public.push_subscriptions,public.notification_jobs,public.notification_deliveries,
  public.monthly_budgets,public.budget_allocations,public.budget_revisions,public.budget_alerts to service_role;
commit;
