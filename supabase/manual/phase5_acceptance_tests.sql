-- Phase 5 acceptance execution entry point.
-- Run this file in Supabase SQL Editor to confirm that the authenticated RPC
-- surface is installed. SQL Editor does not carry the signed-in owner's Auth
-- identity or AAL2 MFA claim, so it must not impersonate the owner or call the
-- acceptance RPC as postgres. The real tests run from the owner session at
-- /settings/system, where run_phase5_acceptance_tests() enforces auth.uid(),
-- the active Super Admin profile, and AAL2.

select
  to_regprocedure('public.run_phase5_acceptance_tests()') is not null as acceptance_runner_installed,
  case when to_regprocedure('public.run_phase5_acceptance_tests()') is null then false
    else has_function_privilege('anon',to_regprocedure('public.run_phase5_acceptance_tests()'),'execute') end as anon_can_run_tests,
  case when to_regprocedure('public.run_phase5_acceptance_tests()') is null then false
    else has_function_privilege('authenticated',to_regprocedure('public.run_phase5_acceptance_tests()'),'execute') end as authenticated_rpc_granted,
  coalesce((select enabled from private.feature_gates where gate_name='phase5_financial_posting'),false) as live_phase5_gate_before_test,
  'Open /settings/system while signed in as the active Super Admin with MFA (AAL2), then choose Run synthetic acceptance tests.' as execution_instruction;

-- The owner-only RPC performs tests for: customer creation; zero-advance and
-- advance booking persistence; Outside Vanta; wage incurrence; partial and full
-- wage settlement; expense and supplier-credit purchase; partial and full
-- supplier settlement; duplicate idempotency retry; owner contribution and
-- withdrawal; paired transfer; exact account reconciliation; linked reversal.
-- All business writes occur inside a rollback-only database subtransaction.
