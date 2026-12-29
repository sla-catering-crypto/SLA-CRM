-- Phase 13 hosted security verification. Read-only catalog inspection; no business rows or secrets.
begin transaction read only;

-- 1. Migration markers. Missing rows are a review signal, not an instruction to install anything.
select version, installed_at
from public.app_schema_versions
where version in ('20261229002600','20261229002700','20261229002800')
order by version;

-- 2. Every application table/view and its effective table grants for API roles.
select n.nspname as schema_name, c.relname as object_name,
       case c.relkind when 'r' then 'table' when 'p' then 'partitioned table'
         when 'v' then 'view' when 'm' then 'materialized view' else c.relkind::text end as object_type,
       c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced,
       case when c.relkind in ('r','p','v','m') then has_table_privilege('anon',c.oid,'SELECT') end as anon_select,
       case when c.relkind in ('r','p','v','m') then has_table_privilege('anon',c.oid,'INSERT') end as anon_insert,
       case when c.relkind in ('r','p','v','m') then has_table_privilege('authenticated',c.oid,'SELECT') end as authenticated_select,
       case when c.relkind in ('r','p','v','m') then has_table_privilege('authenticated',c.oid,'INSERT') end as authenticated_insert,
       case when c.relkind in ('r','p','v','m') then has_table_privilege('authenticated',c.oid,'UPDATE') end as authenticated_update,
       case when c.relkind in ('r','p','v','m') then has_table_privilege('authenticated',c.oid,'DELETE') end as authenticated_delete,
       c.reloptions as view_options
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','private') and c.relkind in ('r','p','v','m')
order by n.nspname,c.relkind,c.relname;

-- 3. Function grants and pinned search-path configuration. Review every public security definer.
select n.nspname as schema_name,p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as identity_arguments,
       p.prosecdef as security_definer,coalesce(array_to_string(p.proconfig,', '),'') as function_settings,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
       exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
         where acl.grantee=0 and acl.privilege_type='EXECUTE') as public_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname in ('public','private')
order by n.nspname,p.proname,pg_get_function_identity_arguments(p.oid);

-- 4. Storage policy and bucket configuration only. Never return object names or contents.
select id,name,public,file_size_limit,allowed_mime_types
from storage.buckets
order by id;

select schemaname,tablename,policyname,roles,cmd,qual,with_check
from pg_policies
where schemaname='storage' and tablename='objects'
order by policyname;

-- 5. Current Recycle Bin lifecycle RPC source. Compare its order by clause with repair 027.
select n.nspname as schema_name,p.oid::regprocedure::text as function_signature,
       pg_get_functiondef(p.oid) as function_definition
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname='get_record_lifecycle'
order by p.oid::regprocedure::text;

-- 6. Sensitive control source and permissions. The helper must use fresh TOTP AMR timestamps,
-- not auth_time, and must remain unavailable to anon.
select pg_get_functiondef('private.phase12_4_recent_owner_mfa()'::regprocedure) as recent_owner_mfa_definition,
       has_function_privilege('anon','private.phase12_4_recent_owner_mfa()','EXECUTE') as anon_execute,
       has_function_privilege('authenticated','private.phase12_4_recent_owner_mfa()','EXECUTE') as authenticated_execute;

-- 7. Audit immutability trigger metadata.
select t.tgname,pg_get_triggerdef(t.oid,true) as trigger_definition,t.tgenabled
from pg_trigger t
where t.tgrelid='public.audit_logs'::regclass and not t.tgisinternal
order by t.tgname;

rollback;
