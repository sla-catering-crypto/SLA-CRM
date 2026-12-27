-- Phase 5 stage 4 requires the complete committed payment and attachment RPC stage.
begin;
do $$ begin
  if exists(select 1 from public.app_schema_versions where version='20261227001500') then raise exception 'Phase 5 marker exists; verify hosted objects and do not rerun this stage'; end if;
  if to_regprocedure('public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)') is null or to_regprocedure('public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text)') is null then raise exception 'Phase 5 settlement and attachment RPCs are missing; inspect stage 3'; end if;
end;
$$;

create function public.record_owner_transaction(p_kind text,p_amount numeric,p_account_id uuid,p_payment_method text,p_transaction_date date,
  p_transaction_time time,p_reference text,p_purpose text,p_notes text,p_upi_account_id uuid,p_transfer_method text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); account_kind text; movement_uuid uuid; movement_kind text; result_value jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_kind not in ('contribution','withdrawal') or p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) or p_transaction_date is null or p_transaction_time is null
    or p_payment_method not in ('cash','upi','bank_transfer') or length(btrim(coalesce(p_purpose,'')))<3
    or (p_payment_method in ('upi','bank_transfer') and coalesce(btrim(p_reference),'')='') then raise exception 'owner movement details are invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'record_owner_transaction',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='record_owner_transaction' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate owner movement result missing' using errcode='23505'; end if; return result_value;
  end if;
  select account_type into account_kind from public.accounts where id=p_account_id and active for update;
  if not found then raise exception 'active account does not match the payment method' using errcode='22023'; end if;
  if (p_payment_method='cash' and account_kind<>'cash') or (p_payment_method in ('upi','bank_transfer') and account_kind<>'bank') then
    raise exception 'active account does not match the payment method' using errcode='22023';
  end if;
  if not private.finance_payment_method_allowed(p_payment_method) then raise exception 'payment method is not enabled by the verified business policy' using errcode='22023'; end if;
  perform private.validate_payment_submission(p_payment_method,p_account_id,coalesce(p_reference,''),p_transaction_time,'',p_transfer_method,p_upi_account_id,'');
  if p_kind='withdrawal' and private.payment_account_balance(p_account_id)<p_amount then raise exception 'withdrawal exceeds the available account balance' using errcode='22023'; end if;
  movement_kind:=case when p_kind='contribution' then 'owner_contribution' else 'owner_withdrawal' end;
  insert into public.money_movements(account_id,movement_type,amount,payment_method,transaction_date,transaction_time,reference_number,notes,idempotency_key,created_by,counterparty_name)
  values(p_account_id,movement_kind,p_amount,p_payment_method,p_transaction_date,p_transaction_time,coalesce(p_reference,''),left(p_purpose||case when coalesce(p_notes,'')<>'' then E'\n'||p_notes else '' end,1000),p_request_key,actor,'Owner') returning id into movement_uuid;
  insert into public.money_movement_payment_details(money_movement_id,payment_method,upi_account_id,transaction_time,transfer_method,created_by)
  values(movement_uuid,p_payment_method,p_upi_account_id,p_transaction_time,p_transfer_method,actor);
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'owner.'||p_kind,'money_movement',movement_uuid::text,jsonb_build_object('amount',p_amount,'account_id',p_account_id,'purpose',p_purpose));
  result_value:=jsonb_build_object('movement_id',movement_uuid,'transaction_code',(select transaction_code from public.money_movements where id=movement_uuid));
  update public.mutation_requests set result=result_value where actor_id=actor and operation='record_owner_transaction' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text) from public,anon;
grant execute on function public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text) to authenticated;

create function public.transfer_funds(p_source_account_id uuid,p_destination_account_id uuid,p_amount numeric,p_transaction_date date,p_transaction_time time,
  p_reference text,p_notes text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); transfer_uuid uuid:=gen_random_uuid(); source_balance numeric(16,2); outgoing_uuid uuid; incoming_uuid uuid; result_value jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_source_account_id=p_destination_account_id or p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) or p_transaction_date is null then raise exception 'transfer details are invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'transfer_funds',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='transfer_funds' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate transfer result missing' using errcode='23505'; end if; return result_value;
  end if;
  perform 1 from public.accounts where id in (p_source_account_id,p_destination_account_id) and active order by id for update;
  if (select count(*) from public.accounts where id in (p_source_account_id,p_destination_account_id) and active)<>2 then raise exception 'both transfer accounts must be active' using errcode='P0002'; end if;
  source_balance:=private.payment_account_balance(p_source_account_id);
  if source_balance<p_amount then raise exception 'transfer exceeds available source balance' using errcode='22023'; end if;
  insert into public.money_movements(account_id,movement_type,amount,payment_method,transaction_date,transaction_time,reference_number,notes,idempotency_key,created_by,transfer_group_id,counterparty_name)
  values(p_source_account_id,'internal_transfer_out',p_amount,'other',p_transaction_date,p_transaction_time,coalesce(p_reference,''),coalesce(p_notes,''),p_request_key,actor,transfer_uuid,'Internal transfer') returning id into outgoing_uuid;
  insert into public.money_movements(account_id,movement_type,amount,payment_method,transaction_date,transaction_time,reference_number,notes,idempotency_key,created_by,transfer_group_id,counterparty_name)
  values(p_destination_account_id,'internal_transfer_in',p_amount,'other',p_transaction_date,p_transaction_time,coalesce(p_reference,''),coalesce(p_notes,''),gen_random_uuid(),actor,transfer_uuid,coalesce((select account_name from public.accounts where id=p_source_account_id),'')) returning id into incoming_uuid;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'account.transfer','money_movement',transfer_uuid::text,jsonb_build_object('from',p_source_account_id,'to',p_destination_account_id,'amount',p_amount,'outgoing_id',outgoing_uuid,'incoming_id',incoming_uuid));
  result_value:=jsonb_build_object('transfer_group_id',transfer_uuid,'outgoing_movement_id',outgoing_uuid,'incoming_movement_id',incoming_uuid);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='transfer_funds' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text) from public,anon;
grant execute on function public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text) to authenticated;

create function public.save_account_reconciliation(p_account_id uuid,p_as_of_date date,p_actual_balance numeric,p_notes text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); system_value numeric(16,2); reconciliation_uuid uuid; result_value jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if p_actual_balance is null or p_actual_balance<0 or p_actual_balance<>round(p_actual_balance,2) or p_as_of_date is null then raise exception 'reconciliation values are invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'save_account_reconciliation',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='save_account_reconciliation' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate reconciliation result missing' using errcode='23505'; end if; return result_value;
  end if;
  perform 1 from public.accounts where id=p_account_id and active for update;
  if not found then raise exception 'active account was not found' using errcode='P0002'; end if;
  system_value:=private.payment_account_balance_as_of(p_account_id,p_as_of_date);
  select id into reconciliation_uuid from public.account_reconciliations where account_id=p_account_id and as_of_date=p_as_of_date for update;
  if reconciliation_uuid is not null then
    if length(btrim(coalesce(p_notes,'')))<3 then raise exception 'a reason is required to revise a reconciliation' using errcode='22023'; end if;
    insert into public.account_reconciliation_revisions(reconciliation_id,old_system_balance,old_actual_balance,new_system_balance,new_actual_balance,reason,changed_by)
    select id,system_balance,actual_balance,system_value,p_actual_balance,left(coalesce(p_notes,''),1000),actor from public.account_reconciliations where id=reconciliation_uuid;
    update public.account_reconciliations set system_balance=system_value,actual_balance=p_actual_balance,notes=coalesce(p_notes,''),reconciled_by=actor,reconciled_at=now() where id=reconciliation_uuid;
  else
    insert into public.account_reconciliations(account_id,as_of_date,system_balance,actual_balance,notes,reconciled_by)
    values(p_account_id,p_as_of_date,system_value,p_actual_balance,coalesce(p_notes,''),actor) returning id into reconciliation_uuid;
  end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'account.reconciled','account_reconciliation',reconciliation_uuid::text,jsonb_build_object('system_balance',system_value,'actual_balance',p_actual_balance,'difference',p_actual_balance-system_value));
  result_value:=jsonb_build_object('reconciliation_id',reconciliation_uuid,'system_balance',system_value::text,'actual_balance',p_actual_balance::text,'difference',(p_actual_balance-system_value)::text);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='save_account_reconciliation' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.save_account_reconciliation(uuid,date,numeric,text,uuid,text) from public,anon;
grant execute on function public.save_account_reconciliation(uuid,date,numeric,text,uuid,text) to authenticated;

create function public.reverse_finance_movement(p_movement_id uuid,p_transaction_date date,p_reason text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); original_row public.money_movements%rowtype; reverse_uuid uuid; result_value jsonb; pair_row public.money_movements%rowtype; pair_reverse_uuid uuid;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_transaction_date is null or length(btrim(coalesce(p_reason,'')))<3 then raise exception 'a reversal date and reason are required' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'reverse_finance_movement',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='reverse_finance_movement' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate reversal result missing' using errcode='23505'; end if; return result_value;
  end if;
  select * into original_row from public.money_movements where id=p_movement_id and movement_type<>'reversal' for update;
  if not found then raise exception 'movement was not found' using errcode='P0002'; end if;
  if original_row.movement_type in ('opening_balance') then raise exception 'use the opening balance correction workflow to reverse an opening balance' using errcode='55000'; end if;
  if original_row.movement_type in ('staff_salary_payment') then raise exception 'use the staff payment reversal workflow' using errcode='55000'; end if;
  if exists(select 1 from public.money_movements where movement_type='reversal' and original_transaction_id=original_row.id) then raise exception 'movement was already reversed' using errcode='23505'; end if;
  insert into public.money_movements(booking_id,account_id,movement_type,amount,payment_method,transaction_date,reference_number,notes,original_transaction_id,idempotency_key,created_by,expense_id,supplier_id,transfer_group_id)
  values(original_row.booking_id,original_row.account_id,'reversal',original_row.amount,original_row.payment_method,p_transaction_date,'','Reversal: '||btrim(p_reason),original_row.id,p_request_key,actor,original_row.expense_id,original_row.supplier_id,original_row.transfer_group_id) returning id into reverse_uuid;
  if original_row.movement_type in ('internal_transfer_in','internal_transfer_out') then
    select * into pair_row from public.money_movements where transfer_group_id=original_row.transfer_group_id and id<>original_row.id and movement_type<>'reversal' for update;
    if not found or exists(select 1 from public.money_movements where movement_type='reversal' and original_transaction_id=pair_row.id) then raise exception 'paired transfer cannot be safely reversed' using errcode='55000'; end if;
    insert into public.money_movements(booking_id,account_id,movement_type,amount,payment_method,transaction_date,reference_number,notes,original_transaction_id,idempotency_key,created_by,transfer_group_id)
    values(pair_row.booking_id,pair_row.account_id,'reversal',pair_row.amount,pair_row.payment_method,p_transaction_date,'','Paired transfer reversal: '||btrim(p_reason),pair_row.id,gen_random_uuid(),actor,pair_row.transfer_group_id) returning id into pair_reverse_uuid;
  end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'finance.movement_reversed','money_movement',reverse_uuid::text,jsonb_build_object('original_movement_id',original_row.id,'paired_reversal_id',pair_reverse_uuid,'reason',btrim(p_reason)));
  result_value:=jsonb_build_object('reversal_id',reverse_uuid,'paired_reversal_id',pair_reverse_uuid,'original_movement_id',original_row.id);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='reverse_finance_movement' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.reverse_finance_movement(uuid,date,text,uuid,text) from public,anon;
grant execute on function public.reverse_finance_movement(uuid,date,text,uuid,text) to authenticated;

create function public.get_finance_readiness()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  return jsonb_build_object('phase3_verified',coalesce((public.get_business_policy_status()->>'verification_status')='verified',false),
    'phase4_enabled',private.phase4_transactions_enabled(),'phase5_enabled',private.phase5_transactions_enabled(),
    'bill_bucket_exists',exists(select 1 from storage.buckets where id='sla-private-bills' and not public),
    'unallocated_expense_count',(select count(*) from public.expenses where status='incurred' and expense_classification='unallocated'));
end;
$$;
revoke all on function public.get_finance_readiness() from public,anon;
grant execute on function public.get_finance_readiness() to authenticated;

drop trigger if exists money_movements_no_duplicate_reference on public.money_movements;
create trigger money_movements_no_duplicate_reference before insert on public.money_movements
  for each row execute function private.reject_duplicate_financial_reference();

do $$
begin
  if to_regclass('public.suppliers') is null or to_regclass('public.expense_categories') is null
    or to_regclass('public.expense_items') is null or to_regclass('public.expense_attachments') is null
    or to_regclass('public.expense_allocations') is null or to_regclass('public.account_reconciliations') is null
    or to_regclass('public.account_reconciliation_revisions') is null then
    raise exception 'Phase 5 tables are incomplete; the migration marker was not written';
  end if;
  if to_regprocedure('public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)') is null
    or to_regprocedure('public.save_supplier(jsonb,uuid,text)') is null
    or to_regprocedure('public.set_supplier_active(uuid,boolean,text,uuid,text)') is null
    or to_regprocedure('public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)') is null
    or to_regprocedure('public.adjust_supplier_expense_amount(uuid,numeric,text,uuid,text)') is null
    or to_regprocedure('public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text)') is null
    or to_regprocedure('public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text)') is null
    or to_regprocedure('public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text)') is null
    or to_regprocedure('public.save_account_reconciliation(uuid,date,numeric,text,uuid,text)') is null
    or to_regprocedure('public.reverse_finance_movement(uuid,date,text,uuid,text)') is null
    or to_regprocedure('public.get_finance_readiness()') is null then
    raise exception 'Phase 5 RPCs are incomplete; the migration marker was not written';
  end if;
  if exists(select 1 from pg_class where oid in ('public.suppliers'::regclass,'public.expense_categories'::regclass,
    'public.expense_items'::regclass,'public.expense_attachments'::regclass,'public.expense_allocations'::regclass,
    'public.account_reconciliations'::regclass,'public.account_reconciliation_revisions'::regclass) and not relrowsecurity) then
    raise exception 'A Phase 5 table is missing RLS; the migration marker was not written';
  end if;
  if exists(
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname in ('suppliers','expense_categories','expense_items','expense_attachments','expense_allocations','account_reconciliations','account_reconciliation_revisions')
      and (has_table_privilege('anon',c.oid,'select') or has_table_privilege('anon',c.oid,'insert') or has_table_privilege('anon',c.oid,'update') or has_table_privilege('anon',c.oid,'delete')
        or has_table_privilege('authenticated',c.oid,'insert') or has_table_privilege('authenticated',c.oid,'update') or has_table_privilege('authenticated',c.oid,'delete'))
  ) then raise exception 'Phase 5 direct table privileges are too broad; the migration marker was not written'; end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='suppliers' and policyname='owner_read_suppliers' and roles=array['authenticated']::name[] and cmd='SELECT')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='expense_categories' and policyname='authenticated_read_expense_categories' and roles=array['authenticated']::name[] and cmd='SELECT')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='expense_items' and policyname='owner_read_expense_items' and roles=array['authenticated']::name[] and cmd='SELECT')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='expense_attachments' and policyname='owner_read_expense_attachments' and roles=array['authenticated']::name[] and cmd='SELECT')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='expense_allocations' and policyname='owner_read_expense_allocations' and roles=array['authenticated']::name[] and cmd='SELECT')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='account_reconciliations' and policyname='owner_read_account_reconciliations' and roles=array['authenticated']::name[] and cmd='SELECT')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='account_reconciliation_revisions' and policyname='owner_read_account_reconciliation_revisions' and roles=array['authenticated']::name[] and cmd='SELECT') then
    raise exception 'One or more Phase 5 RLS policies are missing; the migration marker was not written';
  end if;
  if exists(select 1 from (values
      ('public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)'),('public.save_supplier(jsonb,uuid,text)'),
      ('public.set_supplier_active(uuid,boolean,text,uuid,text)'),('public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)'),
      ('public.adjust_supplier_expense_amount(uuid,numeric,text,uuid,text)'),('public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text)'),
      ('public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text)'),
      ('public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text)'),('public.save_account_reconciliation(uuid,date,numeric,text,uuid,text)'),
      ('public.reverse_finance_movement(uuid,date,text,uuid,text)'),('public.get_finance_readiness()')
    ) as required(signature)
    where to_regprocedure(signature) is null or has_function_privilege('anon',signature,'execute')
      or not has_function_privilege('authenticated',signature,'execute')) then
    raise exception 'Phase 5 RPC permissions are invalid; the migration marker was not written';
  end if;
  if exists(select 1 from (values
      ('private.phase5_transactions_enabled()'),('private.payment_account_balance(uuid)'),('private.payment_account_balance_as_of(uuid,date)'),
      ('private.finance_payment_method_allowed(text)'),('private.reject_duplicate_financial_reference()'),('private.allocate_staff_wage(uuid)')
    ) as private_helpers(signature)
    where to_regprocedure(signature) is null or has_function_privilege('anon',signature,'execute') or has_function_privilege('authenticated',signature,'execute')) then
    raise exception 'A Phase 5 private helper is missing or executable by API roles; the migration marker was not written';
  end if;
  if not exists(select 1 from storage.buckets where id='sla-private-bills' and public=false and file_size_limit=10485760) then
    raise exception 'The private bill bucket is missing or incorrectly configured; the migration marker was not written';
  end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='sla_private_bills_owner_read' and cmd='SELECT')
    or not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='sla_private_bills_owner_insert' and cmd='INSERT')
    or not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='sla_private_bills_owner_delete_unreferenced' and cmd='DELETE') then
    raise exception 'Phase 5 Storage policies are incomplete; the migration marker was not written';
  end if;
  if not exists(select 1 from private.feature_gates where gate_name='phase5_financial_posting' and not enabled) then
    raise exception 'Phase 5 posting must remain disabled until owner acceptance; the migration marker was not written';
  end if;
end;
$$;

insert into public.app_schema_versions(version) values('20261227001500');
notify pgrst,'reload schema';
commit;
