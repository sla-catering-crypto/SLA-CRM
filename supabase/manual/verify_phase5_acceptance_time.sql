-- Read-only verification. Run after repair_phase5_acceptance_time.sql.
select
  exists(select 1 from public.app_schema_versions where version='20261228002500') as repair_025_installed,
  coalesce((select enabled from private.feature_gates where gate_name='phase5_financial_posting'),false) as phase5_posting_enabled,
  p.prosecdef as runner_security_definer,
  position('private.active_owner(true)' in p.prosrc)>0 as owner_mfa_guard_present,
  position('acceptance_time time without time zone' in p.prosrc)>0 as typed_time_present,
  position('Asia/Kolkata' in p.prosrc)>0 as ist_clock_present,
  p.prosrc !~* '\mcurrent_time\M' as no_timetz_expression,
  p.prosrc !~* '\mcurrent_date\M' as no_session_timezone_date,
  has_function_privilege('anon',p.oid,'execute') as anon_can_run_acceptance,
  has_function_privilege('authenticated',p.oid,'execute') as authenticated_execute_granted
from pg_proc p where p.oid=to_regprocedure('public.run_phase5_acceptance_tests()');

select id,created_at,structural_pass,booking_pass,wage_pass,finance_pass,
       rollback_confirmed,details->'failure' as failure,owner_approved_at,posting_activated_at
from public.phase5_acceptance_runs order by created_at desc,id desc limit 1;

-- The old failed run remains until the owner reruns acceptance at /settings/system.
-- A successful repair alone does not certify any business workflow or enable posting.
