-- Read-only post-activation checks for Phase 5.

select
  coalesce((select enabled from private.feature_gates where gate_name='phase4_financial_posting'),false) as phase4_posting_enabled,
  coalesce((select enabled from private.feature_gates where gate_name='phase5_financial_posting'),false) as phase5_posting_enabled,
  exists(select 1 from storage.buckets where id='sla-private-bills' and public=false) as private_bill_bucket_ready,
  to_regprocedure('public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)') is not null as expense_rpc_present,
  has_function_privilege('anon','public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)','execute') as anon_can_post_expense,
  has_function_privilege('authenticated','public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)','execute') as authenticated_rpc_execute_granted;

select
  id as acceptance_run_id,
  owner_approved_at,
  posting_activated_at,
  post_activation_pass,
  details->'stage_a' as database_stage,
  details->'stage_b' as booking_stage,
  details->'stage_c' as wage_stage,
  details->'stage_d' as finance_stage
from public.phase5_acceptance_runs
order by created_at desc, id desc
limit 1;

-- Final check: sign in at /settings/system with owner MFA and run the
-- post-activation verification control. Then open /finance/expenses/new and
-- confirm the expense form reports posting available. Do not create a real
-- expense just to test the form.
