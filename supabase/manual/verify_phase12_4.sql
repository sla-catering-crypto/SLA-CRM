-- Read-only hosted verification for Phase 12.4. This script does not create, update, or delete records.
with protected_permissions(code) as (
  values ('records.archive'),('records.remove'),('records.restore'),('records.permanent_delete'),
    ('records.bulk_archive'),('records.bulk_remove'),('attachments.remove'),('attachments.replace'),('financial.reverse')
), expected_functions(signature) as (
  values
    ('public.preview_record_lifecycle(text,uuid)'),
    ('public.preview_record_lifecycle_batch(text,uuid[])'),
    ('public.manage_record_lifecycle(text,uuid,text,text,text,uuid,text)'),
    ('public.manage_record_lifecycle_batch(text,uuid[],text,text,text,uuid,text)'),
    ('public.get_record_lifecycle(text,text,date,date,integer)'),
    ('public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text)'),
    ('public.reverse_booking_movement(uuid,date,text,uuid,text)'),
    ('public.reverse_account_opening_balance(uuid,date,text,uuid,text)'),
    ('public.reverse_staff_salary_payment(uuid,text,uuid,text)'),
    ('public.reverse_finance_movement(uuid,date,text,uuid,text)')
), checks(check_name,passed) as (
  select 'migration marker 026',exists(select 1 from public.app_schema_versions where version='20261229002600')
  union all select 'Recycle Bin read-order repair marker 027',exists(select 1 from public.app_schema_versions where version='20261229002700')
  union all select 'recent Super Admin MFA repair marker 028',exists(select 1 from public.app_schema_versions where version='20261229002800')
  union all select 'recent Super Admin MFA checks a fresh TOTP AMR timestamp',
    position('amr' in lower(pg_get_functiondef('private.phase12_4_recent_owner_mfa()'::regprocedure)))>0
    and position('totp' in lower(pg_get_functiondef('private.phase12_4_recent_owner_mfa()'::regprocedure)))>0
    and position('timestamp' in lower(pg_get_functiondef('private.phase12_4_recent_owner_mfa()'::regprocedure)))>0
    and position('auth_time' in lower(pg_get_functiondef('private.phase12_4_recent_owner_mfa()'::regprocedure)))=0
  union all select 'Recycle Bin ordering uses a qualified UNION output',position('lifecycle_rows.removed_at' in lower(pg_get_functiondef('public.get_record_lifecycle(text,text,date,date,integer)'::regprocedure)))>0
  union all select 'record lifecycle table',to_regclass('public.record_lifecycle') is not null
  union all select 'all requested permissions are Super Admin only',not exists(
    select 1 from protected_permissions expected left join public.app_permissions permission on permission.code=expected.code
    where permission.code is null or permission.owner_only is not true)
  union all select 'protected permission overrides cannot grant non-owner access',position('if owner_only_value then return false' in pg_get_functiondef('public.has_permission(text)'::regprocedure))>0
  union all select 'no protected permission is assigned to a non-owner role',not exists(
    select 1 from protected_permissions expected join public.app_role_permissions rp on rp.permission_code=expected.code
    where rp.role_code<>'super_admin')
  union all select 'all lifecycle functions exist',not exists(select 1 from expected_functions expected where to_regprocedure(expected.signature) is null)
  union all select 'lifecycle and finance RPCs are not executable by anon',not exists(
    select 1 from expected_functions expected where to_regprocedure(expected.signature) is not null
      and has_function_privilege('anon',expected.signature,'execute'))
  union all select 'lifecycle RPCs are executable by authenticated sessions',not exists(
    select 1 from expected_functions expected where to_regprocedure(expected.signature) is not null
      and not has_function_privilege('authenticated',expected.signature,'execute'))
  union all select 'audit history has immutable update/delete trigger',exists(
    select 1 from pg_trigger where tgrelid='public.audit_logs'::regclass and tgname='audit_logs_immutable' and not tgisinternal)
  union all select 'authenticated users cannot directly delete core business records',not (
    has_table_privilege('authenticated','public.customers','DELETE') or has_table_privilege('authenticated','public.bookings','DELETE')
    or has_table_privilege('authenticated','public.booking_sessions','DELETE') or has_table_privilege('authenticated','public.expenses','DELETE')
    or has_table_privilege('authenticated','public.suppliers','DELETE') or has_table_privilege('authenticated','public.expense_attachments','DELETE')
    or has_table_privilege('authenticated','public.customer_documents','DELETE') or has_table_privilege('authenticated','public.monthly_budgets','DELETE'))
  union all select 'private bill bucket remains private',exists(select 1 from storage.buckets where id='sla-private-bills' and public=false)
  union all select 'payment artifact reads honor removed proof lifecycle',exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_read' and cmd='SELECT' and coalesce(qual,'') ilike '%record_lifecycle_hidden%')
  union all select 'replacement RPC checks its protected permission',position('attachments.replace' in pg_get_functiondef('public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text)'::regprocedure))>0
  union all select 'reversal RPC checks its protected permission',position('financial.reverse' in pg_get_functiondef('public.reverse_finance_movement(uuid,date,text,uuid,text)'::regprocedure))>0
  union all select 'booking reversal RPC checks its protected permission',position('financial.reverse' in pg_get_functiondef('public.reverse_booking_movement(uuid,date,text,uuid,text)'::regprocedure))>0
  union all select 'opening balance reversal RPC checks its protected permission',position('financial.reverse' in pg_get_functiondef('public.reverse_account_opening_balance(uuid,date,text,uuid,text)'::regprocedure))>0
  union all select 'staff reversal RPC checks its protected permission',position('financial.reverse' in pg_get_functiondef('public.reverse_staff_salary_payment(uuid,text,uuid,text)'::regprocedure))>0
)
select check_name,case when passed then 'PASS' else 'FAIL' end as result from checks order by check_name;

-- Confirm no application or scheduled job will purge records automatically.
do $$
declare has_automatic_purge boolean;
begin
  if to_regclass('cron.job') is null then
    raise notice 'pg_cron is not installed; no database purge job can be present';
  else
    execute 'select exists(select 1 from cron.job where command ilike ''%record_lifecycle%'' or command ilike ''%purge%record%'')'
      into has_automatic_purge;
    if has_automatic_purge then raise exception 'An automatic record purge job is configured'; end if;
  end if;
end;
$$;
