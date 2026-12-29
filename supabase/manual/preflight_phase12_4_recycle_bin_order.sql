-- Read-only preflight for the Phase 12.4 Recycle Bin RPC forward repair.
with checks(check_name,ready) as (
  select 'Phase 12.4 migration 026 is installed',
    exists(select 1 from public.app_schema_versions where version='20261229002600')
  union all
  select 'Phase 12.4 Recycle Bin repair 027 is not already installed',
    not exists(select 1 from public.app_schema_versions where version='20261229002700')
  union all
  select 'Recycle Bin RPC exists',
    to_regprocedure('public.get_record_lifecycle(text,text,date,date,integer)') is not null
  union all
  select 'authenticated role can execute the Recycle Bin RPC',
    case when to_regprocedure('public.get_record_lifecycle(text,text,date,date,integer)') is null then false
      else has_function_privilege('authenticated',to_regprocedure('public.get_record_lifecycle(text,text,date,date,integer)')::oid,'execute') end
  union all
  select 'anonymous role cannot execute the Recycle Bin RPC',
    case when to_regprocedure('public.get_record_lifecycle(text,text,date,date,integer)') is null then false
      else not has_function_privilege('anon',to_regprocedure('public.get_record_lifecycle(text,text,date,date,integer)')::oid,'execute') end
)
select check_name,case when ready then 'READY' else 'BLOCKED' end as result
from checks
order by check_name;
