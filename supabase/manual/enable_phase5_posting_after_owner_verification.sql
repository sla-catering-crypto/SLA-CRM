-- Do not run this until the Phase 4 posting gate is already enabled and every
-- Phase 5 hosted owner test in docs/phase-5-acceptance.md has passed.
-- Update this literal to true only after recording the actual test evidence.
begin;
do $$
declare owner_checks_complete boolean := false;
begin
  if not owner_checks_complete then
    raise exception 'Set owner_checks_complete to true only after Phase 4 and all manual Phase 5 owner checks pass';
  end if;
  if not exists(select 1 from public.app_schema_versions where version='20261227001500') then
    raise exception 'Phase 5 migration marker is missing';
  end if;
  if not private.phase4_transactions_enabled() then
    raise exception 'Phase 4 posting must already be enabled after its own owner acceptance';
  end if;
  if to_regprocedure('public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)') is null
    or to_regprocedure('public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)') is null
    or to_regprocedure('public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text)') is null
    or to_regprocedure('public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text)') is null
    or to_regprocedure('public.reverse_finance_movement(uuid,date,text,uuid,text)') is null then
    raise exception 'Required Phase 5 financial RPCs are missing';
  end if;
  if not exists(select 1 from storage.buckets where id='sla-private-bills' and public=false and file_size_limit=10485760) then
    raise exception 'The private bill bucket is not ready';
  end if;
  update private.feature_gates set enabled=true,updated_at=now(),updated_by=null
    where gate_name='phase5_financial_posting' and enabled=false;
  if not found then raise exception 'Phase 5 gate is missing or already enabled; review current state'; end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(null,'phase5.posting_gate_enabled','feature_gate','phase5_financial_posting',
      jsonb_build_object('operator','Supabase SQL Editor','phase4_gate_verified',true,'owner_phase5_checks_completed',true));
end;
$$;
commit;
