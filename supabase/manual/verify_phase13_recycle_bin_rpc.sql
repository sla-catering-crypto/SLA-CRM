-- Read-only Recycle Bin RPC source check. Run by itself in Supabase SQL Editor.
begin transaction read only;

select n.nspname as schema_name,p.oid::regprocedure::text as function_signature,
       pg_get_functiondef(p.oid) as function_definition,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname='get_record_lifecycle'
order by p.oid::regprocedure::text;

rollback;
