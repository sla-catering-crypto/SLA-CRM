-- Phase 5 stage 2 requires the complete committed foundation stage.
begin;
do $$ begin
  if exists(select 1 from public.app_schema_versions where version='20261227001500') then raise exception 'Phase 5 marker exists; verify hosted objects and do not rerun this stage'; end if;
  if to_regclass('public.suppliers') is null or to_regclass('public.expense_items') is null or to_regclass('public.account_reconciliations') is null or to_regprocedure('private.phase5_transactions_enabled()') is null then raise exception 'Phase 5 foundation objects are missing; inspect the previous stage'; end if;
end;
$$;

create function public.save_finance_expense(
  p_expense jsonb,p_items jsonb,p_allocations jsonb,p_initial_payment jsonb,p_request_key uuid,p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); expense_uuid uuid; supplier_uuid uuid; account_uuid uuid; account_kind text;
  item jsonb; allocation jsonb; total_value numeric(16,2); subtotal_value numeric(16,2):=0; line_value numeric(16,2);
  paid_value numeric:=0; payment_method_value text; result_value jsonb; bill_missing text; movement_uuid uuid;
  upi_account_uuid uuid; transfer_method_value text; payment_time_value time;
  booking_uuid uuid; session_uuid uuid; classification_value text; base_total numeric(16,2); running_value numeric(16,2):=0;
  session_row record; session_base numeric(16,2); service_date_value date; allocation_value numeric(16,2); eligible_count integer; current_index integer:=0;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_expense is null or jsonb_typeof(p_expense)<>'object' or p_items is null or jsonb_typeof(p_items)<>'array' or p_allocations is null or jsonb_typeof(p_allocations)<>'array' then
    raise exception 'expense payload is invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'save_finance_expense',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='save_finance_expense' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate expense result missing' using errcode='23505'; end if; return result_value;
  end if;
  if jsonb_array_length(p_items)>100 or jsonb_array_length(p_allocations)>100 then raise exception 'too many expense rows' using errcode='22023'; end if;
  if coalesce((p_expense->>'quick_amount')::numeric,0)<>round(coalesce((p_expense->>'quick_amount')::numeric,0),2)
    or coalesce((p_expense->>'bill_discount')::numeric,0)<>round(coalesce((p_expense->>'bill_discount')::numeric,0),2)
    or coalesce((p_expense->>'additional_charges')::numeric,0)<>round(coalesce((p_expense->>'additional_charges')::numeric,0),2)
    or coalesce((p_expense->>'delivery_charges')::numeric,0)<>round(coalesce((p_expense->>'delivery_charges')::numeric,0),2)
    or coalesce((p_expense->>'rounding_adjustment')::numeric,0)<>round(coalesce((p_expense->>'rounding_adjustment')::numeric,0),2)
    or coalesce((p_expense->>'total_amount')::numeric,0)<>round(coalesce((p_expense->>'total_amount')::numeric,0),2) then
    raise exception 'expense money fields must use no more than two decimal places' using errcode='22023';
  end if;
  supplier_uuid:=nullif(p_expense->>'supplier_id','')::uuid;
  booking_uuid:=nullif(p_expense->>'booking_id','')::uuid;
  session_uuid:=nullif(p_expense->>'booking_session_id','')::uuid;
  classification_value:=coalesce(p_expense->>'classification','unallocated');
  if classification_value not in ('direct_session','shared_booking','general_operating','asset_purchase','unallocated') then raise exception 'expense classification is invalid' using errcode='22023'; end if;
  if classification_value in ('direct_session','shared_booking') and booking_uuid is null then raise exception 'event costs require a booking' using errcode='22023'; end if;
  if classification_value='direct_session' and (session_uuid is null or not exists(select 1 from public.booking_sessions where id=session_uuid and booking_id=booking_uuid and session_status<>'cancelled')) then raise exception 'select an active meal session in this booking' using errcode='22023'; end if;
  if classification_value='shared_booking' and not exists(select 1 from public.booking_sessions where booking_id=booking_uuid and session_status<>'cancelled') then raise exception 'booking has no eligible meal sessions' using errcode='22023'; end if;
  if supplier_uuid is not null and not exists(select 1 from public.suppliers where id=supplier_uuid and active) then raise exception 'active supplier was not found' using errcode='P0002'; end if;
  for item in select value from jsonb_array_elements(p_items) loop
    if coalesce(length(btrim(item->>'item_name')),0) not between 1 and 160
      or (item->>'quantity')::numeric<=0 or (item->>'quantity')::numeric<>round((item->>'quantity')::numeric,3)
      or (item->>'unit_price')::numeric<0 or (item->>'unit_price')::numeric<>round((item->>'unit_price')::numeric,2)
      or item->>'unit' not in ('kg','grams','litre','ml','pieces','packets','bags','boxes','dozen','cylinders','other') then
      raise exception 'purchase item is invalid' using errcode='22023'; end if;
    line_value:=round((item->>'quantity')::numeric*(item->>'unit_price')::numeric,2)::numeric(16,2);
    subtotal_value:=subtotal_value+line_value;
  end loop;
  if jsonb_array_length(p_items)=0 then
    subtotal_value:=coalesce((p_expense->>'quick_amount')::numeric,0)::numeric(16,2);
    if subtotal_value<=0 or coalesce(length(btrim(p_expense->>'description')),0)<1 then raise exception 'quick expense needs a description and positive amount' using errcode='22023'; end if;
  end if;
  total_value:=round(subtotal_value-coalesce((p_expense->>'bill_discount')::numeric,0)
    +coalesce((p_expense->>'additional_charges')::numeric,0)+coalesce((p_expense->>'delivery_charges')::numeric,0)
    +coalesce((p_expense->>'rounding_adjustment')::numeric,0),2)::numeric(16,2);
  if total_value<=0 or total_value>99999999999999.99 or total_value<>round(total_value,2)
    or (p_expense->>'total_amount')::numeric<>total_value then raise exception 'expense total does not match the validated line amounts' using errcode='22023'; end if;
  paid_value:=coalesce((p_initial_payment->>'amount')::numeric,0);
  if paid_value<0 or paid_value>total_value or paid_value<>round(paid_value,2) then raise exception 'initial payment must be between zero and the expense total' using errcode='22023'; end if;
  paid_value:=paid_value::numeric(16,2);
  if paid_value>0 then
    account_uuid:=nullif(p_initial_payment->>'account_id','')::uuid;
    payment_method_value:=p_initial_payment->>'payment_method';
    upi_account_uuid:=nullif(p_initial_payment->>'upi_account_id','')::uuid;
    transfer_method_value:=nullif(p_initial_payment->>'transfer_method','');
    payment_time_value:=nullif(p_initial_payment->>'transaction_time','')::time;
    if account_uuid is null or payment_method_value not in ('cash','upi','bank_transfer') or nullif(p_initial_payment->>'transaction_date','') is null or payment_time_value is null then raise exception 'payment details are required for a positive payment' using errcode='22023'; end if;
    select account_type into account_kind from public.accounts where id=account_uuid and active for update;
    if not found then raise exception 'active paying account does not match the payment method' using errcode='22023'; end if;
    if (payment_method_value='cash' and account_kind<>'cash') or (payment_method_value in ('upi','bank_transfer') and account_kind<>'bank') then
      raise exception 'active paying account does not match the payment method' using errcode='22023';
    end if;
    if not private.finance_payment_method_allowed(payment_method_value) then raise exception 'payment method is not enabled by the verified business policy' using errcode='22023'; end if;
    perform private.validate_payment_submission(payment_method_value,account_uuid,coalesce(p_initial_payment->>'reference_number',''),payment_time_value,'',transfer_method_value,upi_account_uuid,'');
    if private.payment_account_balance(account_uuid)<paid_value then raise exception 'initial payment exceeds the available account balance' using errcode='22023'; end if;
  end if;
  bill_missing:=coalesce(btrim(p_expense->>'bill_missing_reason'),'');
  if bill_missing='' then raise exception 'attach a bill after saving or record why the bill is unavailable' using errcode='22023'; end if;
  insert into public.expenses(booking_id,source_type,source_id,category,incurred_date,amount,notes,status,created_by,updated_by,
    supplier_id,purchase_date,purchase_time,service_date,supplier_name_snapshot,supplier_mobile_snapshot,bill_number,category_id,description,
    expense_classification,bill_discount,additional_charges,delivery_charges,rounding_adjustment,due_date,bill_missing_reason)
  values(booking_uuid,'supplier_purchase',gen_random_uuid(),coalesce(nullif(p_expense->>'category',''),'other'),
    (p_expense->>'incurred_date')::date,total_value,coalesce(p_expense->>'notes',''),'incurred',actor,actor,supplier_uuid,
    (p_expense->>'purchase_date')::date,nullif(p_expense->>'purchase_time','')::time,nullif(p_expense->>'service_date','')::date,
    coalesce(p_expense->>'supplier_name',''),coalesce(p_expense->>'supplier_mobile',''),coalesce(p_expense->>'bill_number',''),
    nullif(p_expense->>'category_id','')::uuid,coalesce(p_expense->>'description',''),coalesce(p_expense->>'classification','unallocated'),
    coalesce((p_expense->>'bill_discount')::numeric,0),coalesce((p_expense->>'additional_charges')::numeric,0),
    coalesce((p_expense->>'delivery_charges')::numeric,0),coalesce((p_expense->>'rounding_adjustment')::numeric,0),
    nullif(p_expense->>'due_date','')::date,bill_missing) returning id into expense_uuid;
  update public.expenses set source_id=expense_uuid where id=expense_uuid;
  for item in select value from jsonb_array_elements(p_items) loop
    line_value:=round((item->>'quantity')::numeric*(item->>'unit_price')::numeric,2)::numeric(16,2);
    insert into public.expense_items(expense_id,item_name,quantity,unit,unit_price,line_amount,notes,display_order)
    values(expense_uuid,btrim(item->>'item_name'),(item->>'quantity')::numeric,item->>'unit',(item->>'unit_price')::numeric,line_value,coalesce(item->>'notes',''),coalesce((item->>'display_order')::integer,0));
  end loop;
  if classification_value='direct_session' then
    select case when pricing_mode='per_plate' then round(plate_rate*billable_plates,2) else fixed_fee end::numeric(16,2),
      (starts_at at time zone 'Asia/Kolkata')::date into session_base,service_date_value
      from public.booking_sessions where id=session_uuid and booking_id=booking_uuid;
    insert into public.expense_allocations(expense_id,booking_id,booking_session_id,allocation_type,allocation_basis,amount,created_by)
    values(expense_uuid,booking_uuid,session_uuid,'session',coalesce(session_base,0),total_value,actor);
    update public.expenses set service_date=service_date_value where id=expense_uuid;
  elsif classification_value='shared_booking' then
    select coalesce(sum(case when pricing_mode='per_plate' then round(plate_rate*billable_plates,2) else fixed_fee end),0)::numeric(16,2),count(*)
      into base_total,eligible_count from public.booking_sessions where booking_id=booking_uuid and session_status<>'cancelled';
    if base_total<=0 then raise exception 'sessions need positive base charges before a shared cost can be allocated' using errcode='22023'; end if;
    for session_row in select id,starts_at,case when pricing_mode='per_plate' then round(plate_rate*billable_plates,2) else fixed_fee end::numeric(16,2) as base
      from public.booking_sessions where booking_id=booking_uuid and session_status<>'cancelled' order by starts_at,id loop
      current_index:=current_index+1; session_base:=session_row.base;
      if current_index=eligible_count then allocation_value:=total_value-running_value;
      else allocation_value:=round(total_value*session_base/base_total,2)::numeric(16,2); running_value:=running_value+allocation_value; end if;
      if allocation_value>0 then insert into public.expense_allocations(expense_id,booking_id,booking_session_id,allocation_type,allocation_basis,amount,created_by)
        values(expense_uuid,booking_uuid,session_row.id,'booking_proportional',session_base,allocation_value,actor); end if;
    end loop;
    update public.expenses set service_date=null where id=expense_uuid;
  elsif classification_value='asset_purchase' then
    update public.expenses set category='asset_purchase' where id=expense_uuid;
  end if;
  if (select coalesce(sum(amount),0) from public.expense_allocations where expense_id=expense_uuid) not in (0,total_value) then
    raise exception 'expense allocation amounts do not equal the source expense' using errcode='22023'; end if;
  if paid_value>0 then
    insert into public.money_movements(booking_id,account_id,movement_type,amount,payment_method,transaction_date,transaction_time,reference_number,notes,
      idempotency_key,created_by,expense_id,supplier_id,counterparty_name)
    values(nullif(p_expense->>'booking_id','')::uuid,account_uuid,'supplier_payment',paid_value,payment_method_value,(p_initial_payment->>'transaction_date')::date,
      nullif(p_initial_payment->>'transaction_time','')::time,coalesce(p_initial_payment->>'reference_number',''),coalesce(p_initial_payment->>'notes',''),
      gen_random_uuid(),actor,expense_uuid,supplier_uuid,coalesce(p_expense->>'supplier_name','')) returning id into movement_uuid;
    insert into public.money_movement_payment_details(money_movement_id,payment_method,upi_account_id,transaction_time,transfer_method,created_by)
    values(movement_uuid,payment_method_value,upi_account_uuid,payment_time_value,transfer_method_value,actor);
  end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(actor,'expense.created','expense',expense_uuid::text,jsonb_build_object('amount',total_value,'supplier_id',supplier_uuid,'classification',p_expense->>'classification','initial_payment',paid_value));
  result_value:=jsonb_build_object('expense_id',expense_uuid,'expense_code',(select expense_code from public.expenses where id=expense_uuid),'amount',total_value::text,'paid',paid_value::text,'due',(total_value-paid_value)::text);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='save_finance_expense' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text) from public,anon;
grant execute on function public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text) to authenticated;

create function public.save_supplier(p_supplier jsonb,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); supplier_uuid uuid; result_value jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if p_supplier is null or jsonb_typeof(p_supplier)<>'object' or length(btrim(coalesce(p_supplier->>'shop_name','')))<1 then raise exception 'supplier details are invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'save_supplier',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='save_supplier' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate supplier result missing' using errcode='23505'; end if; return result_value;
  end if;
  insert into public.suppliers(shop_name,contact_person,mobile_number,alternate_mobile,address,category,notes,created_by,updated_by)
  values(btrim(p_supplier->>'shop_name'),coalesce(p_supplier->>'contact_person',''),coalesce(p_supplier->>'mobile_number',''),coalesce(p_supplier->>'alternate_mobile',''),
    coalesce(p_supplier->>'address',''),coalesce(p_supplier->>'category','other'),coalesce(p_supplier->>'notes',''),actor,actor) returning id into supplier_uuid;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'supplier.created','supplier',supplier_uuid::text,jsonb_build_object('shop_name',p_supplier->>'shop_name','category',p_supplier->>'category'));
  result_value:=jsonb_build_object('supplier_id',supplier_uuid,'supplier_code',(select supplier_code from public.suppliers where id=supplier_uuid));
  update public.mutation_requests set result=result_value where actor_id=actor and operation='save_supplier' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.save_supplier(jsonb,uuid,text) from public,anon;
grant execute on function public.save_supplier(jsonb,uuid,text) to authenticated;

create function public.set_supplier_active(p_supplier_id uuid,p_active boolean,p_reason text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); result_value jsonb; supplier_row public.suppliers%rowtype;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode='42501'; end if;
  if length(btrim(coalesce(p_reason,'')))<3 then raise exception 'an audit reason is required' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'set_supplier_active',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='set_supplier_active' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate supplier update result missing' using errcode='23505'; end if; return result_value;
  end if;
  select * into supplier_row from public.suppliers where id=p_supplier_id for update;
  if not found then raise exception 'supplier was not found' using errcode='P0002'; end if;
  update public.suppliers set active=p_active,updated_by=actor,updated_at=now(),revision=revision+1 where id=p_supplier_id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'supplier.status_changed','supplier',p_supplier_id::text,jsonb_build_object('old_active',supplier_row.active,'new_active',p_active,'reason',btrim(p_reason)));
  result_value:=jsonb_build_object('supplier_id',p_supplier_id,'active',p_active);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='set_supplier_active' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.set_supplier_active(uuid,boolean,text,uuid,text) from public,anon;
grant execute on function public.set_supplier_active(uuid,boolean,text,uuid,text) to authenticated;


commit;
