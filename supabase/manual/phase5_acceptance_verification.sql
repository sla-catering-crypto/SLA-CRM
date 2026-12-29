-- Read-only evidence for Phase 5 acceptance stage results.

select
  version as migration_version,
  installed_at
from public.app_schema_versions
where version in ('20261227001500','20261228002400')
order by version;

select
  id as acceptance_run_id,
  created_at,
  requested_by,
  structural_pass as database_readiness_pass,
  booking_pass,
  wage_pass,
  finance_pass,
  rollback_confirmed,
  details,
  owner_approved_by,
  owner_approved_at,
  posting_activated_by,
  posting_activated_at,
  post_activation_pass
from public.phase5_acceptance_runs
order by created_at desc, id desc
limit 1;

select
  coalesce((select enabled from private.feature_gates where gate_name='phase4_financial_posting'),false) as phase4_posting_enabled,
  coalesce((select enabled from private.feature_gates where gate_name='phase5_financial_posting'),false) as phase5_posting_enabled,
  to_regprocedure('public.run_phase5_acceptance_tests()') is not null as rollback_acceptance_runner_present,
  case when to_regprocedure('public.run_phase5_acceptance_tests()') is null then false
    else has_function_privilege('anon',to_regprocedure('public.run_phase5_acceptance_tests()'),'execute') end as anon_can_run_acceptance;
