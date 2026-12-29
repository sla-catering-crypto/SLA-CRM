-- Owner approval/activation evidence only. This file is intentionally read-only.
-- Do not update private.feature_gates or set an owner-check flag in SQL Editor.
-- Approval and activation must use the signed-in owner's AAL2 session at
-- /settings/system; the RPCs independently validate the acceptance run and
-- write actor-attributed audit rows.

select
  r.id as acceptance_run_id,
  r.structural_pass,
  r.booking_pass,
  r.wage_pass,
  r.finance_pass,
  r.rollback_confirmed,
  r.owner_approved_by,
  r.owner_approved_at,
  r.posting_activated_by,
  r.posting_activated_at,
  coalesce((select enabled from private.feature_gates where gate_name='phase4_financial_posting'),false) as phase4_posting_enabled,
  coalesce((select enabled from private.feature_gates where gate_name='phase5_financial_posting'),false) as phase5_posting_enabled,
  'Use the owner-only Approve acceptance and Activate Phase 5 controls at /settings/system.' as next_action
from public.phase5_acceptance_runs r
order by r.created_at desc, r.id desc
limit 1;
