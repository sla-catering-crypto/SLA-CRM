-- Read-only Phase 9 preflight. Run in Supabase SQL Editor before installation.
select version,installed_at from public.app_schema_versions
where version in ('20261226000300','20261226000800','20261226001400','20261227001700','20261227001800')
order by version;

select required.object_name,
  case when required.object_kind='relation' then to_regclass(required.object_name) is not null
    else to_regprocedure(required.object_name) is not null end as present
from (values
  ('relation','public.profiles'),('relation','public.app_roles'),('relation','public.app_permissions'),('relation','public.app_role_permissions'),
  ('relation','public.audit_logs'),('relation','public.booking_staff'),('relation','public.booking_staff_sessions'),('relation','public.notifications'),('relation','public.push_subscriptions'),
  ('function','private.active_owner(boolean)'),('function','public.has_permission(text)'),('relation','public.user_invitations'),
  ('relation','public.user_permission_overrides'),('relation','public.worker_profile_links'),('function','public.get_admin_dashboard_events(integer)'),('function','public.get_my_staff_dashboard()')
) required(object_kind,object_name)
order by object_name;

select p.role_code,p.active,count(*) as profile_count
from public.profiles p group by p.role_code,p.active order by p.role_code,p.active;

select c.relname,c.relrowsecurity as rls_enabled,
  has_table_privilege('anon','public.'||c.relname,'select') as anon_select,
  has_table_privilege('authenticated','public.'||c.relname,'select') as authenticated_select,
  has_table_privilege('authenticated','public.'||c.relname,'insert') as authenticated_insert,
  has_table_privilege('authenticated','public.'||c.relname,'update') as authenticated_update,
  has_table_privilege('authenticated','public.'||c.relname,'delete') as authenticated_delete
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('profiles','app_roles','app_permissions','app_role_permissions','user_invitations','user_permission_overrides','worker_profile_links')
order by c.relname;

select p.proname,pg_get_function_identity_arguments(p.oid) as arguments,
  has_function_privilege('anon',p.oid,'execute') as anon_execute,
  has_function_privilege('authenticated',p.oid,'execute') as authenticated_execute,
  position('private.active_owner' in pg_get_functiondef(p.oid))>0 as owner_check_present
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where (n.nspname='public' and p.proname in ('has_permission','reserve_user_invitation','complete_user_invitation','accept_user_invitation',
  'get_managed_profiles','get_managed_invitations','update_managed_profile','set_user_permission_overrides','revoke_user_invitation',
  'get_admin_dashboard_events','get_my_staff_dashboard'))
   or (n.nspname='public' and p.proname in ('record_owner_transaction','save_finance_expense','record_supplier_payment','transfer_funds'))
order by p.proname;

select schemaname,tablename,policyname,roles,cmd,qual,with_check
from pg_policies where schemaname='public'
  and tablename in ('profiles','customers','bookings','booking_sessions','booking_menu_items','accounts','money_movements','expenses','suppliers',
    'monthly_budgets','budget_allocations','budget_revisions','budget_alerts','user_invitations','user_permission_overrides','worker_profile_links')
order by tablename,policyname;
