-- Read-only recent-owner-MFA source and grant check. Run by itself in Supabase SQL Editor.
begin transaction read only;

select pg_get_functiondef('private.phase12_4_recent_owner_mfa()'::regprocedure) as function_definition,
       has_function_privilege('anon','private.phase12_4_recent_owner_mfa()','EXECUTE') as anon_execute,
       has_function_privilege('authenticated','private.phase12_4_recent_owner_mfa()','EXECUTE') as authenticated_execute;

rollback;
