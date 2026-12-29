-- Read-only Phase 9 installation and grant verification.
select version,installed_at from public.app_schema_versions where version='20261227001800';

select
  exists(select 1 from public.app_schema_versions where version='20261227001800') as phase9_marker_present,
  to_regclass('public.user_invitations') is not null as invitations_table_present,
  to_regclass('public.user_permission_overrides') is not null as overrides_table_present,
  to_regclass('public.worker_profile_links') is not null as worker_links_table_present,
  to_regprocedure('public.has_permission(text)') is not null as live_permission_rpc_present,
  to_regprocedure('public.reserve_user_invitation(text,text,text,text,text,date,text)') is not null as invitation_reservation_rpc_present,
  to_regprocedure('public.accept_user_invitation(uuid)') is not null as invitation_acceptance_rpc_present,
  to_regprocedure('public.update_managed_profile(uuid,text,text,text,text,date,boolean,integer,text)') is not null as profile_update_rpc_present,
  to_regprocedure('public.set_user_permission_overrides(uuid,jsonb,integer,text)') is not null as permission_update_rpc_present,
  to_regprocedure('public.get_admin_dashboard_events(integer)') is not null as admin_dashboard_rpc_present,
  to_regprocedure('public.get_my_staff_dashboard()') is not null as staff_scope_rpc_present;

select c.relname,c.relrowsecurity as rls_enabled,
  has_table_privilege('anon','public.'||c.relname,'select') as anon_select,
  has_table_privilege('authenticated','public.'||c.relname,'select') as authenticated_select,
  has_table_privilege('authenticated','public.'||c.relname,'insert') as authenticated_insert,
  has_table_privilege('authenticated','public.'||c.relname,'update') as authenticated_update,
  has_table_privilege('authenticated','public.'||c.relname,'delete') as authenticated_delete
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('user_invitations','user_permission_overrides','worker_profile_links')
order by c.relname;

select p.proname,pg_get_function_identity_arguments(p.oid) as arguments,
  has_function_privilege('anon',p.oid,'execute') as anon_execute,
  has_function_privilege('authenticated',p.oid,'execute') as authenticated_execute,
  position('private.active_owner' in pg_get_functiondef(p.oid))>0 as super_admin_mfa_check_in_body
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('reserve_user_invitation','complete_user_invitation','get_managed_profiles',
  'get_managed_invitations','update_managed_profile','set_user_permission_overrides','get_user_permission_overrides',
  'revoke_user_invitation','link_verified_staff_profile','revoke_verified_staff_profile_link','get_unlinked_worker_records',
  'get_worker_profile_links','get_admin_dashboard_events','get_my_staff_dashboard')
order by p.proname;

select r.code,r.enabled,count(rp.permission_code) as role_default_permissions
from public.app_roles r left join public.app_role_permissions rp on rp.role_code=r.code
group by r.code,r.enabled order by r.code;

select schemaname,tablename,policyname,roles,cmd,qual,with_check
from pg_policies where schemaname='public' and tablename in ('customers','bookings','booking_sessions','booking_menu_items',
  'accounts','money_movements','expenses','suppliers','monthly_budgets','budget_allocations','budget_revisions','budget_alerts')
order by tablename,policyname;

-- Owner-only financial write RPC checks must stay granted only to authenticated and retain their database owner/AAL gate.
select p.proname,has_function_privilege('anon',p.oid,'execute') as anon_execute,
  has_function_privilege('authenticated',p.oid,'execute') as authenticated_execute,
  position('private.active_owner' in pg_get_functiondef(p.oid))>0 as owner_check_present
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in (
  'record_owner_transaction','save_finance_expense','record_supplier_payment','transfer_funds',
  'confirm_booking_with_payment_details','record_booking_payment_with_details',
  'confirm_booking_with_staff_and_payment_details','confirm_staff_wage_incurred',
  'adjust_staff_wage','record_staff_salary_payment','reverse_staff_salary_payment'
)
order by p.proname;
