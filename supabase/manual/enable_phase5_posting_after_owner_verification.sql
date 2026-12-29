-- DEPRECATED: the former script used a hard-coded owner_checks_complete=false
-- and allowed unauthenticated SQL Editor gate changes. It is now read-only.
-- Do not set owner_checks_complete, update the gate, or execute finance writes
-- here. Run the rollback acceptance suite and complete owner approval through
-- the AAL2-authenticated controls at /settings/system.

select
  coalesce((select enabled from private.feature_gates where gate_name='phase4_financial_posting'),false) as phase4_posting_enabled,
  coalesce((select enabled from private.feature_gates where gate_name='phase5_financial_posting'),false) as phase5_posting_enabled,
  to_regprocedure('public.run_phase5_acceptance_tests()') is not null as acceptance_workflow_installed,
  'Complete acceptance, approval, and activation in /settings/system with owner MFA.' as required_next_step;
