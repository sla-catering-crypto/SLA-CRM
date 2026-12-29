-- Read-only security and schema assertions for a hosted Phase 12.4 install.
-- Intentionally does not impersonate users or mutate production rows.
do $$
declare missing_permissions text[]; has_unsafe_role_grants boolean; has_direct_delete boolean;
begin
  if not exists(select 1 from public.app_schema_versions where version='20261229002600') then
    raise exception 'Phase 12.4 migration marker is missing';
  end if;
  if not exists(select 1 from public.app_schema_versions where version='20261229002700') then
    raise exception 'Phase 12.4 Recycle Bin order repair marker is missing';
  end if;
  if not exists(select 1 from public.app_schema_versions where version='20261229002800') then
    raise exception 'Phase 13 recent-MFA repair marker is missing';
  end if;
  if position('lifecycle_rows.removed_at' in lower(pg_get_functiondef(
    'public.get_record_lifecycle(text,text,date,date,integer)'::regprocedure
  )))=0 then
    raise exception 'Recycle Bin read RPC does not use the qualified output timestamp';
  end if;
  if position('amr' in lower(pg_get_functiondef('private.phase12_4_recent_owner_mfa()'::regprocedure)))=0
    or position('totp' in lower(pg_get_functiondef('private.phase12_4_recent_owner_mfa()'::regprocedure)))=0
    or position('timestamp' in lower(pg_get_functiondef('private.phase12_4_recent_owner_mfa()'::regprocedure)))=0
    or position('auth_time' in lower(pg_get_functiondef('private.phase12_4_recent_owner_mfa()'::regprocedure)))>0 then
    raise exception 'Recent destructive-action MFA does not validate a fresh TOTP authentication-method timestamp';
  end if;
  select array_agg(expected.code) into missing_permissions
  from (values ('records.archive'),('records.remove'),('records.restore'),('records.permanent_delete'),
      ('records.bulk_archive'),('records.bulk_remove'),('attachments.remove'),('attachments.replace'),('financial.reverse')) expected(code)
  left join public.app_permissions permission on permission.code=expected.code and permission.owner_only
  where permission.code is null;
  if coalesce(array_length(missing_permissions,1),0)>0 then raise exception 'Protected permissions are missing or not owner-only: %',missing_permissions; end if;

  select exists(select 1 from public.app_role_permissions rp
    where rp.permission_code in ('records.archive','records.remove','records.restore','records.permanent_delete',
      'records.bulk_archive','records.bulk_remove','attachments.remove','attachments.replace','financial.reverse')
      and rp.role_code<>'super_admin') into has_unsafe_role_grants;
  if has_unsafe_role_grants then raise exception 'A non-owner role has a protected record-management permission'; end if;

  if has_function_privilege('anon','public.manage_record_lifecycle(text,uuid,text,text,text,uuid,text)','execute') then
    raise exception 'Anonymous role can execute record management';
  end if;
  if not has_function_privilege('authenticated','public.manage_record_lifecycle(text,uuid,text,text,text,uuid,text)','execute') then
    raise exception 'Authenticated record-management RPC is unavailable';
  end if;
  if position('attachments.replace' in pg_get_functiondef('public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text)'::regprocedure))=0
    or position('financial.reverse' in pg_get_functiondef('public.reverse_booking_movement(uuid,date,text,uuid,text)'::regprocedure))=0
    or position('financial.reverse' in pg_get_functiondef('public.reverse_account_opening_balance(uuid,date,text,uuid,text)'::regprocedure))=0
    or position('financial.reverse' in pg_get_functiondef('public.reverse_staff_salary_payment(uuid,text,uuid,text)'::regprocedure))=0
    or position('financial.reverse' in pg_get_functiondef('public.reverse_finance_movement(uuid,date,text,uuid,text)'::regprocedure))=0 then
    raise exception 'Attachment replacement or financial reversal lacks its protected permission check';
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.audit_logs'::regclass and tgname='audit_logs_immutable' and not tgisinternal) then
    raise exception 'Audit history immutability trigger is missing';
  end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects'
    and policyname='payment_artifacts_owner_read' and cmd='SELECT' and coalesce(qual,'') ilike '%record_lifecycle_hidden%') then
    raise exception 'Payment proof Storage reads do not honor Recycle Bin state';
  end if;
  select has_table_privilege('authenticated','public.customers','DELETE')
    or has_table_privilege('authenticated','public.bookings','DELETE')
    or has_table_privilege('authenticated','public.booking_sessions','DELETE')
    or has_table_privilege('authenticated','public.booking_staff','DELETE')
    or has_table_privilege('authenticated','public.expenses','DELETE')
    or has_table_privilege('authenticated','public.expense_attachments','DELETE')
    or has_table_privilege('authenticated','public.customer_documents','DELETE')
    or has_table_privilege('authenticated','public.suppliers','DELETE')
    or has_table_privilege('authenticated','public.monthly_budgets','DELETE') into has_direct_delete;
  if has_direct_delete then raise exception 'Authenticated role has direct delete access to a managed business record table'; end if;
end;
$$;

select entity_type,current_state,count(*) as record_count
from public.record_lifecycle
group by entity_type,current_state
order by entity_type,current_state;
