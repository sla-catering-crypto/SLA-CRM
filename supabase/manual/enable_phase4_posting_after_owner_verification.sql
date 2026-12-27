-- Run only after the owner has completed the Phase 3.14 synthetic booking checks:
--   1) confirmed a valid zero-advance booking and refreshed it;
--   2) confirmed a payment-enabled booking and refreshed it;
--   3) verified Cash, UPI and Bank payment ledger/account results;
--   4) reviewed Phase 3.14 RLS, policy status and financial integrity output.
-- This script changes one private feature-gate row. Do not run while any check is pending.

begin;
do $$
declare policy_row public.business_policy_versions%rowtype; marker_count integer; owner_checks_complete boolean := false;
begin
  if not owner_checks_complete then raise exception 'Set owner_checks_complete to true only after all manual Phase 3.14 checks pass'; end if;
  select count(*) into marker_count from public.app_schema_versions
    where version in ('20261226001100', '20261226001200', '20261226001300', '20261226001400');
  if marker_count <> 4 then raise exception 'Required Phase 3 and Phase 4 migration markers are incomplete'; end if;
  if to_regclass('public.booking_staff') is null or to_regclass('public.expenses') is null
     or to_regprocedure('public.record_staff_salary_payment(uuid,numeric,text,uuid,date,time,text,text,text,text,text,text,uuid,text)') is null then
    raise exception 'Required Phase 4 staff and payment objects are missing';
  end if;
  select * into policy_row from public.business_policy_versions
    where effective_at <= now() order by effective_at desc, version desc limit 1;
  if not found or policy_row.gst_registration_status <> 'unregistered' or policy_row.gst_collection_enabled
     or policy_row.gst_tax_invoices_enabled or (not policy_row.per_plate_enabled and not policy_row.fixed_contract_enabled)
     or (policy_row.advance_required and policy_row.minimum_advance <= 0)
     or cardinality(policy_row.allowed_payment_methods) = 0
     or (not policy_row.fixed_discount_enabled and not policy_row.percentage_discount_enabled)
     or policy_row.currency <> 'INR' or policy_row.currency_precision <> 2
     or policy_row.timezone <> 'Asia/Kolkata' then
    raise exception 'The active hosted policy row is missing or invalid';
  end if;
  update private.feature_gates set enabled = true, updated_at = now(), updated_by = null
    where gate_name = 'phase4_financial_posting';
  if not found then raise exception 'Phase 4 financial posting gate is missing'; end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (null, 'phase4.posting_gate_enabled', 'feature_gate', 'phase4_financial_posting',
      jsonb_build_object('operator', 'Supabase SQL Editor', 'phase3_owner_checks_completed', true));
end;
$$;
commit;
