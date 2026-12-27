-- Phase 5 stage 3 requires the complete committed expense and supplier RPC stage.
begin;
do $$ begin
  if exists(select 1 from public.app_schema_versions where version='20261227001500') then raise exception 'Phase 5 marker exists; verify hosted objects and do not rerun this stage'; end if;
  if to_regprocedure('public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)') is null or to_regprocedure('public.save_supplier(jsonb,uuid,text)') is null then raise exception 'Phase 5 expense and supplier RPCs are missing; inspect stage 2'; end if;
end;
$$;

create function public.record_supplier_payment(p_expense_id uuid,p_amount numeric,p_account_id uuid,p_payment_method text,p_transaction_date date,
  p_transaction_time time,p_reference text,p_notes text,p_upi_account_id uuid,p_transfer_method text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); expense_row public.expenses%rowtype; account_kind text; paid numeric(16,2); movement_uuid uuid; result_value jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) or p_payment_method not in ('cash','upi','bank_transfer') or p_transaction_date is null or p_transaction_time is null then raise exception 'supplier payment details are invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'record_supplier_payment',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='record_supplier_payment' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate supplier payment result missing' using errcode='23505'; end if; return result_value;
  end if;
  select * into expense_row from public.expenses where id=p_expense_id and source_type='supplier_purchase' and status='incurred' for update;
  if not found then raise exception 'supplier purchase was not found' using errcode='P0002'; end if;
  select account_type into account_kind from public.accounts where id=p_account_id and active for update;
  if not found then raise exception 'active paying account does not match the payment method' using errcode='22023'; end if;
  if (p_payment_method='cash' and account_kind<>'cash') or (p_payment_method in ('upi','bank_transfer') and account_kind<>'bank') then
    raise exception 'active paying account does not match the payment method' using errcode='22023';
  end if;
  if not private.finance_payment_method_allowed(p_payment_method) then raise exception 'payment method is not enabled by the verified business policy' using errcode='22023'; end if;
  perform private.validate_payment_submission(p_payment_method,p_account_id,coalesce(p_reference,''),p_transaction_time,'',p_transfer_method,p_upi_account_id,'');
  if private.payment_account_balance(p_account_id)<p_amount then raise exception 'supplier settlement exceeds the available account balance' using errcode='22023'; end if;
  select coalesce(sum(case when movement.movement_type='supplier_payment' then movement.amount when movement.movement_type='reversal' and original.movement_type='supplier_payment' then -movement.amount else 0 end),0)::numeric(16,2)
    into paid from public.money_movements movement left join public.money_movements original on original.id=movement.original_transaction_id where movement.expense_id=expense_row.id;
  if p_amount>expense_row.amount-paid then raise exception 'supplier payment exceeds the remaining payable' using errcode='22023'; end if;
  insert into public.money_movements(booking_id,account_id,movement_type,amount,payment_method,transaction_date,transaction_time,reference_number,notes,idempotency_key,created_by,expense_id,supplier_id,counterparty_name)
  values(expense_row.booking_id,p_account_id,'supplier_payment',p_amount,p_payment_method,p_transaction_date,p_transaction_time,coalesce(p_reference,''),coalesce(p_notes,''),p_request_key,actor,expense_row.id,expense_row.supplier_id,expense_row.supplier_name_snapshot)
  returning id into movement_uuid;
  insert into public.money_movement_payment_details(money_movement_id,payment_method,upi_account_id,transaction_time,transfer_method,created_by)
  values(movement_uuid,p_payment_method,p_upi_account_id,p_transaction_time,p_transfer_method,actor);
  result_value:=jsonb_build_object('movement_id',movement_uuid,'expense_id',expense_row.id,'paid',(paid+p_amount)::text,'due',(expense_row.amount-paid-p_amount)::text);
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'supplier.payment_recorded','money_movement',movement_uuid::text,jsonb_build_object('expense_id',expense_row.id,'amount',p_amount,'account_id',p_account_id));
  update public.mutation_requests set result=result_value where actor_id=actor and operation='record_supplier_payment' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text) from public,anon;
grant execute on function public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text) to authenticated;

create function public.adjust_supplier_expense_amount(p_expense_id uuid,p_new_amount numeric,p_reason text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); expense_row public.expenses%rowtype; paid numeric(16,2); result_value jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_new_amount is null or p_new_amount<=0 or p_new_amount<>round(p_new_amount,2) or length(btrim(coalesce(p_reason,'')))<3 then raise exception 'expense adjustment requires a positive amount and reason' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'adjust_supplier_expense_amount',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='adjust_supplier_expense_amount' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate expense adjustment result missing' using errcode='23505'; end if; return result_value;
  end if;
  select * into expense_row from public.expenses where id=p_expense_id and source_type='supplier_purchase' and status='incurred' for update;
  if not found then raise exception 'supplier expense was not found' using errcode='P0002'; end if;
  select coalesce(sum(case when movement.movement_type='supplier_payment' then movement.amount when movement.movement_type='reversal' and original.movement_type='supplier_payment' then -movement.amount else 0 end),0)::numeric(16,2)
    into paid from public.money_movements movement left join public.money_movements original on original.id=movement.original_transaction_id where movement.expense_id=expense_row.id;
  if p_new_amount<paid then raise exception 'new expense amount cannot be lower than net supplier payments' using errcode='22023'; end if;
  if p_new_amount=expense_row.amount then raise exception 'new expense amount must differ from the current amount' using errcode='22023'; end if;
  insert into public.expense_adjustments(expense_id,amount_before,amount_after,reason,changed_by) values(expense_row.id,expense_row.amount,p_new_amount,btrim(p_reason),actor);
  update public.expenses set amount=p_new_amount,revision=revision+1,updated_by=actor,updated_at=now() where id=expense_row.id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'expense.amount_adjusted','expense',expense_row.id::text,jsonb_build_object('old_amount',expense_row.amount,'new_amount',p_new_amount,'paid_amount',paid,'reason',btrim(p_reason)));
  result_value:=jsonb_build_object('expense_id',expense_row.id,'old_amount',expense_row.amount::text,'new_amount',p_new_amount::text,'paid',paid::text);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='adjust_supplier_expense_amount' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.adjust_supplier_expense_amount(uuid,numeric,text,uuid,text) from public,anon;
grant execute on function public.adjust_supplier_expense_amount(uuid,numeric,text,uuid,text) to authenticated;

create function public.register_expense_attachment(p_expense_id uuid,p_object_path text,p_original_name text,p_mime_type text,
  p_byte_size bigint,p_sha256 text,p_replaces uuid,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); attachment_uuid uuid; next_revision integer; result_value jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_object_path is null or split_part(p_object_path,'/',1)<>actor::text or split_part(p_object_path,'/',2)<>p_expense_id::text
    or p_mime_type not in ('image/jpeg','image/png','image/webp','application/pdf') or p_byte_size not between 1 and 10485760
    or p_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'expense attachment metadata is invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'register_expense_attachment',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='register_expense_attachment' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate attachment result missing' using errcode='23505'; end if; return result_value;
  end if;
  perform 1 from public.expenses where id=p_expense_id and status='incurred' for update;
  if not found then raise exception 'expense was not found' using errcode='P0002'; end if;
  if p_replaces is null and (select count(*) from public.expense_attachments where expense_id=p_expense_id)>=5 then raise exception 'an expense can have at most five bill files' using errcode='22023'; end if;
  if not exists(select 1 from storage.objects where bucket_id='sla-private-bills' and name=p_object_path) then raise exception 'uploaded private object was not found for this owner' using errcode='42501'; end if;
  select coalesce(max(revision),0)+1 into next_revision from public.expense_attachments where expense_id=p_expense_id;
  if p_replaces is not null and not exists(select 1 from public.expense_attachments where id=p_replaces and expense_id=p_expense_id) then raise exception 'replacement attachment does not belong to this expense' using errcode='42501'; end if;
  insert into public.expense_attachments(expense_id,object_path,original_name,mime_type,byte_size,content_sha256,revision,replaced_attachment_id,uploaded_by)
  values(p_expense_id,p_object_path,left(p_original_name,255),p_mime_type,p_byte_size,p_sha256,next_revision,p_replaces,actor) returning id into attachment_uuid;
  update public.expenses set bill_missing_reason='',revision=revision+1,updated_by=actor,updated_at=now() where id=p_expense_id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'expense.bill_attached','expense_attachment',attachment_uuid::text,jsonb_build_object('expense_id',p_expense_id,'revision',next_revision,'mime_type',p_mime_type,'byte_size',p_byte_size));
  result_value:=jsonb_build_object('attachment_id',attachment_uuid,'revision',next_revision);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='register_expense_attachment' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text) from public,anon;
grant execute on function public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text) to authenticated;


commit;
