-- Read-only Phase 12.4 preflight. Do not run the install until this returns ready.
with required_migrations(version) as (
  values ('20261226001400'),('20261227001500'),('20261227001600'),('20261227001700'),('20261227001800'),('20261227002100')
), required_objects(name,present) as (
  values
    ('public.profiles',to_regclass('public.profiles') is not null),
    ('public.customers',to_regclass('public.customers') is not null),
    ('public.bookings',to_regclass('public.bookings') is not null),
    ('public.booking_sessions',to_regclass('public.booking_sessions') is not null),
    ('public.booking_staff',to_regclass('public.booking_staff') is not null),
    ('public.expenses',to_regclass('public.expenses') is not null),
    ('public.expense_attachments',to_regclass('public.expense_attachments') is not null),
    ('public.customer_documents',to_regclass('public.customer_documents') is not null),
    ('public.suppliers',to_regclass('public.suppliers') is not null),
    ('public.monthly_budgets',to_regclass('public.monthly_budgets') is not null),
    ('public.audit_logs',to_regclass('public.audit_logs') is not null),
    ('public.mutation_requests',to_regclass('public.mutation_requests') is not null),
    ('private.active_owner(boolean)',to_regprocedure('private.active_owner(boolean)') is not null),
    ('public.has_permission(text)',to_regprocedure('public.has_permission(text)') is not null),
    ('private.phase5_transactions_enabled()',to_regprocedure('private.phase5_transactions_enabled()') is not null)
)
select 'migration' as check_type,version as check_name,
  exists(select 1 from public.app_schema_versions installed where installed.version=required_migrations.version) as ready
from required_migrations
union all
select 'object',name,present from required_objects
union all
select 'owner account','active Super Admin exists',exists(select 1 from public.profiles where role_code='super_admin' and active)
union all
select 'phase status','Phase 12.4 is not already installed',not exists(select 1 from public.app_schema_versions where version='20261229002600')
order by check_type,check_name;

-- Safe preflight counts only; no customer, payment or document values are returned.
select 'archived customers to backfill' as check_name,count(*)::bigint as row_count from public.customers where archived_at is not null
union all select 'existing audit events',count(*)::bigint from public.audit_logs
union all select 'private bill objects referenced by records',count(*)::bigint from public.expense_attachments;
