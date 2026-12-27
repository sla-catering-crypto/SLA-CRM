-- Phase 3.14 SQL Editor repair part 08 of 8. Run parts in numeric order. This part is restart-safe. Stop on any SQL error.
-- FUNCTION BLOCK 20261226001300 / 3: missing functions are created; an unmarked migration is refreshed from its checked-in definition.
begin;
DO $repair_function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.app_schema_versions WHERE version='20261226001300') OR to_regprocedure('public.record_booking_payment_with_details(uuid,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') IS NULL THEN
    EXECUTE $function_ddl$
CREATE OR REPLACE FUNCTION public.record_booking_payment_with_details(
  p_booking_id uuid, p_amount numeric, p_payment_method text, p_account_id uuid, p_payment_date date,
  p_transaction_time time, p_reference text, p_notes text, p_sender_name text, p_transfer_method text,
  p_upi_account_id uuid, p_proof_path text, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); existing_result jsonb; result_value jsonb; movement_id uuid; policy_status jsonb;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not public.claim_mutation_request(p_request_key, 'record_booking_payment_with_details', p_request_hash) then
    select result into existing_result from public.mutation_requests
      where actor_id = actor and operation = 'record_booking_payment_with_details' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate payment result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  policy_status := public.get_business_policy_status();
  if coalesce(policy_status->>'verification_status', '') <> 'verified' then
    raise exception 'business policy must be installed and verified before recording a payment' using errcode = '55000';
  end if;
  perform private.validate_payment_submission(p_payment_method, p_account_id, p_reference, p_transaction_time,
    p_sender_name, p_transfer_method, p_upi_account_id, p_proof_path);
  result_value := public.record_booking_payment(p_booking_id, p_amount, p_payment_method, p_account_id,
    p_payment_date, p_reference, p_notes, p_request_key, p_request_hash);
  select id into movement_id from public.money_movements
    where idempotency_key = p_request_key and movement_type = 'customer_payment';
  if movement_id is null then raise exception 'payment movement was not created' using errcode = '55000'; end if;
  perform private.attach_payment_details(movement_id, p_payment_method, p_transaction_time, p_sender_name,
    p_transfer_method, p_upi_account_id, p_proof_path);
  update public.mutation_requests set result = result_value where actor_id = actor
    and operation = 'record_booking_payment_with_details' and request_key = p_request_key;
  return result_value;
end;
$$;
$function_ddl$;
  END IF;
END;
$repair_function$;
commit;

-- PERMISSIONS 20261226001300: repository grants/revokes are idempotently re-applied.
begin;
revoke all on public.bank_account_details from public, anon, authenticated;
revoke all on public.upi_payment_accounts from public, anon, authenticated;
grant select on public.upi_payment_accounts to authenticated;
revoke all on function public.get_business_policy_status() from public, anon;
grant execute on function public.get_business_policy_status() to authenticated;
revoke all on function public.ensure_initial_business_policy() from public, anon;
grant execute on function public.ensure_initial_business_policy() to authenticated;
revoke all on function private.payment_account_balance(uuid) from public, anon, authenticated;
revoke all on function public.get_payment_accounts() from public, anon;
grant execute on function public.get_payment_accounts() to authenticated;
revoke all on function public.get_payment_account_for_edit(uuid) from public, anon;
grant execute on function public.get_payment_account_for_edit(uuid) to authenticated;
revoke all on function public.save_payment_account(uuid, text, text, text, text, text, text, text, text, text, text, text, numeric, date, boolean, uuid, text) from public, anon;
grant execute on function public.save_payment_account(uuid, text, text, text, text, text, text, text, text, text, text, text, numeric, date, boolean, uuid, text) to authenticated;
revoke all on function public.set_payment_account_active(uuid, boolean) from public, anon;
grant execute on function public.set_payment_account_active(uuid, boolean) to authenticated;
revoke all on function public.set_default_payment_account(uuid, boolean) from public, anon;
grant execute on function public.set_default_payment_account(uuid, boolean) to authenticated;
revoke all on function public.record_account_opening_balance(uuid, numeric, date, uuid, text) from public, anon;
grant execute on function public.record_account_opening_balance(uuid, numeric, date, uuid, text) to authenticated;
revoke all on function public.reverse_account_opening_balance(uuid, date, text, uuid, text) from public, anon;
grant execute on function public.reverse_account_opening_balance(uuid, date, text, uuid, text) to authenticated;
revoke all on function public.save_upi_payment_account(uuid, text, text, text, text, uuid, text, text, boolean, boolean, uuid, text) from public, anon;
grant execute on function public.save_upi_payment_account(uuid, text, text, text, text, uuid, text, text, boolean, boolean, uuid, text) to authenticated;
revoke all on function public.set_upi_payment_account_state(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_upi_payment_account_state(uuid, boolean, boolean) to authenticated;
revoke all on public.money_movement_payment_details from public, anon, authenticated;
grant select on public.money_movement_payment_details to authenticated;
revoke all on function private.validate_payment_submission(text, uuid, text, time, text, text, uuid, text) from public, anon, authenticated;
revoke all on function private.attach_payment_details(uuid, text, time, text, text, uuid, text) from public, anon, authenticated;
revoke all on function private.reject_immutable_financial_change() from public, anon, authenticated;
revoke all on function public.confirm_booking_with_payment_details(jsonb, numeric, text, uuid, date, time, text, text, text, text, uuid, text, uuid, text) from public, anon;
grant execute on function public.confirm_booking_with_payment_details(jsonb, numeric, text, uuid, date, time, text, text, text, text, uuid, text, uuid, text) to authenticated;
revoke all on function public.record_booking_payment_with_details(uuid, numeric, text, uuid, date, time, text, text, text, text, uuid, text, uuid, text) from public, anon;
grant execute on function public.record_booking_payment_with_details(uuid, numeric, text, uuid, date, time, text, text, text, text, uuid, text, uuid, text) to authenticated;
revoke execute on function public.confirm_booking(uuid, integer, numeric, text, uuid, date, text, text, uuid, text) from authenticated;
revoke execute on function public.record_booking_payment(uuid, numeric, text, uuid, date, text, text, uuid, text) from authenticated;
revoke execute on function public.create_receiving_account(text, text) from authenticated;
commit;

-- TRIGGER BLOCK: install append-only guards after their trigger functions exist.
begin;
do $$ begin
  if not exists(select 1 from pg_trigger where tgrelid='public.money_movements'::regclass and tgname='money_movements_immutable' and not tgisinternal) then
    execute $trigger$create trigger money_movements_immutable before update or delete on public.money_movements for each row execute function private.reject_immutable_financial_change()$trigger$;
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.booking_status_history'::regclass and tgname='booking_status_history_immutable' and not tgisinternal) then
    execute $trigger$create trigger booking_status_history_immutable before update or delete on public.booking_status_history for each row execute function private.reject_immutable_financial_change()$trigger$;
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.booking_adjustments'::regclass and tgname='booking_adjustments_immutable' and not tgisinternal) then
    execute $trigger$create trigger booking_adjustments_immutable before update or delete on public.booking_adjustments for each row execute function private.reject_immutable_financial_change()$trigger$;
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.business_policy_versions'::regclass and tgname='business_policy_versions_immutable' and not tgisinternal) then
    execute $trigger$create trigger business_policy_versions_immutable before update or delete on public.business_policy_versions for each row execute function private.reject_immutable_policy_change()$trigger$;
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.money_movement_payment_details'::regclass and tgname='money_movement_payment_details_immutable' and not tgisinternal) then
    execute $trigger$create trigger money_movement_payment_details_immutable before update or delete on public.money_movement_payment_details for each row execute function private.reject_immutable_financial_change()$trigger$;
  end if;
end; $$;
commit;

-- FINAL BLOCK: validate repaired objects and report markers; never change markers.
begin;
do $$
declare signature text; policy_name text; table_name text; missing text[] := array[]::text[]; object_name text; function_oid oid;
begin
  foreach object_name in array array['public.customers','public.bookings','public.booking_sessions','public.booking_menu_items','public.accounts','public.money_movements','public.booking_status_history','public.booking_adjustments','public.business_policy_versions','public.bank_account_details','public.upi_payment_accounts','public.money_movement_payment_details'] loop
    if to_regclass(object_name) is null then missing := array_append(missing,object_name); end if;
  end loop;
  foreach signature in array array[
    'private.normalize_indian_mobile(text)','private.reject_immutable_financial_change()',
    'public.search_customers(text,integer,integer,text)','public.save_customer(uuid,integer,text,text,text,text,text,uuid,text)',
    'public.archive_customer(uuid,integer,uuid,text)','public.save_booking_draft(jsonb,uuid,text)',
    'public.save_incomplete_booking_draft(jsonb,uuid,integer,uuid,text)','private.reject_immutable_policy_change()',
    'public.get_business_policy()','public.get_business_policy_history(integer)','public.set_business_policy(jsonb,uuid,text)',
    'public.create_receiving_account(text,text)','private.booking_net_collections(uuid)',
    'public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)',
    'public.record_booking_payment(uuid,numeric,text,uuid,date,text,text,uuid,text)',
    'public.reverse_booking_movement(uuid,date,text,uuid,text)',
    'public.cancel_booking(uuid,integer,numeric,date,text,text,uuid,date,text,text,uuid,text)',
    'public.complete_booking_session(uuid,uuid,integer,uuid,text)',
    'public.get_business_policy_status()','public.ensure_initial_business_policy()','private.payment_account_balance(uuid)',
    'public.get_payment_accounts()','public.get_payment_account_for_edit(uuid)',
    'public.save_payment_account(uuid,text,text,text,text,text,text,text,text,text,text,text,numeric,date,boolean,uuid,text)',
    'public.set_payment_account_active(uuid,boolean)','public.set_default_payment_account(uuid,boolean)',
    'public.record_account_opening_balance(uuid,numeric,date,uuid,text)','public.reverse_account_opening_balance(uuid,date,text,uuid,text)',
    'public.save_upi_payment_account(uuid,text,text,text,text,uuid,text,text,boolean,boolean,uuid,text)',
    'public.set_upi_payment_account_state(uuid,boolean,boolean)',
    'private.validate_payment_submission(text,uuid,text,time,text,text,uuid,text)',
    'private.attach_payment_details(uuid,text,time,text,text,uuid,text)',
    'public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)',
    'public.record_booking_payment_with_details(uuid,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)'
  ] loop
    if to_regprocedure(signature) is null then missing := array_append(missing,signature); end if;
  end loop;
  if not exists(select 1 from pg_trigger where tgrelid='public.money_movements'::regclass and tgname='money_movements_immutable' and not tgisinternal and tgfoid=to_regprocedure('private.reject_immutable_financial_change()')) then
    missing := array_append(missing,'immutable trigger public.money_movements');
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.booking_status_history'::regclass and tgname='booking_status_history_immutable' and not tgisinternal and tgfoid=to_regprocedure('private.reject_immutable_financial_change()')) then
    missing := array_append(missing,'immutable trigger public.booking_status_history');
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.booking_adjustments'::regclass and tgname='booking_adjustments_immutable' and not tgisinternal and tgfoid=to_regprocedure('private.reject_immutable_financial_change()')) then
    missing := array_append(missing,'immutable trigger public.booking_adjustments');
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.business_policy_versions'::regclass and tgname='business_policy_versions_immutable' and not tgisinternal and tgfoid=to_regprocedure('private.reject_immutable_policy_change()')) then
    missing := array_append(missing,'immutable trigger public.business_policy_versions');
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.money_movement_payment_details'::regclass and tgname='money_movement_payment_details_immutable' and not tgisinternal and tgfoid=to_regprocedure('private.reject_immutable_financial_change()')) then
    missing := array_append(missing,'immutable trigger public.money_movement_payment_details');
  end if;
  foreach table_name in array array['customers','bookings','booking_sessions','booking_menu_items','accounts','money_movements','booking_status_history','booking_adjustments','business_policy_versions','bank_account_details','upi_payment_accounts','money_movement_payment_details'] loop
    if not (select relrowsecurity from pg_class where oid=to_regclass('public.'||table_name)) then
      missing := array_append(missing,'RLS public.'||table_name);
    end if;
  end loop;
  for table_name, policy_name in select * from (values
    ('customers','owner_read_customers'),('bookings','owner_read_bookings'),
    ('booking_sessions','owner_read_booking_sessions'),('booking_menu_items','owner_read_booking_menu_items'),
    ('accounts','owner_read_accounts'),('money_movements','owner_read_money_movements'),
    ('booking_status_history','owner_read_booking_status_history'),('booking_adjustments','owner_read_booking_adjustments'),
    ('business_policy_versions','owner_read_business_policy_versions'),
    ('upi_payment_accounts','owner_read_upi_payment_accounts'),
    ('money_movement_payment_details','owner_read_money_movement_payment_details')) p(t,p) loop
    if not exists(select 1 from pg_policies where schemaname='public' and tablename=table_name and policyname=policy_name
        and roles=array['authenticated']::name[] and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%') then
      missing := array_append(missing,'RLS policy public.'||table_name||'.'||policy_name);
    end if;
  end loop;
  foreach signature in array array[
    'public.search_customers(text,integer,integer,text)','public.save_customer(uuid,integer,text,text,text,text,text,uuid,text)',
    'public.archive_customer(uuid,integer,uuid,text)','public.save_booking_draft(jsonb,uuid,text)',
    'public.save_incomplete_booking_draft(jsonb,uuid,integer,uuid,text)','public.get_business_policy()',
    'public.get_business_policy_history(integer)','public.set_business_policy(jsonb,uuid,text)',
    'public.get_business_policy_status()','public.ensure_initial_business_policy()','public.get_payment_accounts()',
    'public.get_payment_account_for_edit(uuid)',
    'public.save_payment_account(uuid,text,text,text,text,text,text,text,text,text,text,text,numeric,date,boolean,uuid,text)',
    'public.set_payment_account_active(uuid,boolean)','public.set_default_payment_account(uuid,boolean)',
    'public.record_account_opening_balance(uuid,numeric,date,uuid,text)','public.reverse_account_opening_balance(uuid,date,text,uuid,text)',
    'public.save_upi_payment_account(uuid,text,text,text,text,uuid,text,text,boolean,boolean,uuid,text)',
    'public.set_upi_payment_account_state(uuid,boolean,boolean)',
    'public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)',
    'public.record_booking_payment_with_details(uuid,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)'
  ] loop
    function_oid := to_regprocedure(signature);
    if function_oid is null then
      missing := array_append(missing,'authenticated EXECUTE '||signature);
    elsif not has_function_privilege('authenticated',function_oid,'EXECUTE') then
      missing := array_append(missing,'authenticated EXECUTE '||signature);
    end if;
    if function_oid is not null and has_function_privilege('anon',function_oid,'EXECUTE') then
      missing := array_append(missing,'unexpected anon EXECUTE '||signature);
    end if;
  end loop;
  foreach signature in array array[
    'public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)',
    'public.record_booking_payment(uuid,numeric,text,uuid,date,text,text,uuid,text)',
    'public.create_receiving_account(text,text)'
  ] loop
    function_oid := to_regprocedure(signature);
    if function_oid is not null and has_function_privilege('authenticated',function_oid,'EXECUTE') then
      missing := array_append(missing,'legacy RPC still executable by authenticated: '||signature);
    end if;
  end loop;
  foreach signature in array array[
    'private.normalize_indian_mobile(text)','private.reject_immutable_financial_change()',
    'private.reject_immutable_policy_change()','private.booking_net_collections(uuid)',
    'private.payment_account_balance(uuid)','private.validate_payment_submission(text,uuid,text,time,text,text,uuid,text)',
    'private.attach_payment_details(uuid,text,time,text,text,uuid,text)'
  ] loop
    function_oid := to_regprocedure(signature);
    if function_oid is not null and (has_function_privilege('authenticated',function_oid,'EXECUTE')
        or has_function_privilege('anon',function_oid,'EXECUTE')) then
      missing := array_append(missing,'private function exposed to anon/authenticated: '||signature);
    end if;
  end loop;
  if cardinality(missing)>0 then raise exception 'Repair did not produce all required objects; markers were not changed: %',array_to_string(missing,', '); end if;
  if has_table_privilege('authenticated','public.bank_account_details','select')
      or has_table_privilege('authenticated','public.bank_account_details','insert')
      or has_table_privilege('authenticated','public.money_movements','insert')
      or has_table_privilege('authenticated','public.money_movements','update')
      or has_table_privilege('authenticated','public.business_policy_versions','insert')
      or has_table_privilege('authenticated','public.business_policy_versions','update')
      or has_table_privilege('authenticated','public.business_policy_versions','delete') then
    missing := array_append(missing,'unexpected direct authenticated financial/policy table privilege');
  end if;
  if not exists(select 1 from public.business_policy_versions where effective_at<=now()) then missing := array_append(missing,'effective business policy row'); end if;
  if not exists(select 1 from public.business_policy_versions p where p.effective_at<=now()
      and p.gst_registration_status='unregistered' and not p.gst_collection_enabled and not p.gst_tax_invoices_enabled
      and (p.per_plate_enabled or p.fixed_contract_enabled)
      and not p.advance_required and p.minimum_advance=0
      and cardinality(p.allowed_payment_methods)>0
      and (p.fixed_discount_enabled or p.percentage_discount_enabled)
      and p.percentage_discount_basis='full_subtotal' and p.cancellation_policy='case_by_case'
      and p.customer_credit_enabled and p.vehicle_charge_mode='separate'
      and p.currency='INR' and p.currency_precision=2 and p.timezone='Asia/Kolkata' and p.time_format='12_hour') then
    missing := array_append(missing,'effective policy fails the approved verification checks');
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='business_policy_versions' and policyname='owner_read_business_policy_versions') then missing := array_append(missing,'business policy owner RLS'); end if;
  if not exists(select 1 from storage.buckets where id='payment-artifacts' and public=false) then missing := array_append(missing,'private payment-artifacts bucket'); end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_read'
      and roles=array['authenticated']::name[] and cmd='SELECT' and coalesce(qual,'') ilike '%payment-artifacts%'
      and coalesce(qual,'') ilike '%active_owner%' and coalesce(qual,'') ilike '%auth.uid%') then missing := array_append(missing,'payment artifact read policy'); end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_insert'
      and roles=array['authenticated']::name[] and cmd='INSERT' and coalesce(with_check,'') ilike '%payment-artifacts%'
      and coalesce(with_check,'') ilike '%active_owner%' and coalesce(with_check,'') ilike '%auth.uid%') then missing := array_append(missing,'payment artifact insert policy'); end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='payment_artifacts_owner_delete'
      and roles=array['authenticated']::name[] and cmd='DELETE' and coalesce(qual,'') ilike '%payment-artifacts%'
      and coalesce(qual,'') ilike '%active_owner%' and coalesce(qual,'') ilike '%auth.uid%') then missing := array_append(missing,'payment artifact cleanup policy'); end if;
  if cardinality(missing)>0 then raise exception 'Repair did not pass final policy, privilege, trigger or configuration checks; markers were not changed: %',array_to_string(missing,', '); end if;
  if (select enabled from private.financial_posting_gate where singleton) is distinct from false then raise exception 'Legacy financial posting gate unexpectedly enabled'; end if;
  raise notice 'Repair object checks passed. Migration markers were not changed; compare their current values in verify_phase_3_14.sql.';
end;
$$;
notify pgrst, 'reload schema';
commit;