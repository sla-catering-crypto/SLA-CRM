-- Read-only assertions for a reviewed Phase 3.13 installation (parts 1–9).
do $$
declare
  table_name text;
  expected_tables text[] := array[
    'customers', 'bookings', 'booking_sessions', 'booking_menu_items', 'accounts',
    'money_movements', 'booking_status_history', 'booking_adjustments',
    'business_policy_versions', 'bank_account_details', 'upi_payment_accounts',
    'money_movement_payment_details'
  ];
begin
  foreach table_name in array expected_tables loop
    if to_regclass('public.' || table_name) is null then raise exception 'missing Phase 3 table: %', table_name; end if;
    if not (select relrowsecurity from pg_class where oid = to_regclass('public.' || table_name)) then
      raise exception 'RLS is not enabled on public.%', table_name;
    end if;
  end loop;
  if (select enabled from private.financial_posting_gate where singleton) is distinct from false then
    raise exception 'legacy posting gate must remain false; Phase 3 RPCs use verified policy';
  end if;
  if not exists (select 1 from public.business_policy_versions where gst_registration_status = 'unregistered'
      and gst_collection_enabled = false and gst_tax_invoices_enabled = false
      and percentage_discount_enabled and percentage_discount_basis = 'full_subtotal') then
    raise exception 'approved no-GST business policy is missing';
  end if;
  if has_table_privilege('anon', 'public.customers', 'select')
      or has_table_privilege('anon', 'public.bookings', 'select')
      or has_table_privilege('anon', 'public.bank_account_details', 'select')
      or has_table_privilege('anon', 'public.upi_payment_accounts', 'select')
      or has_table_privilege('anon', 'public.money_movement_payment_details', 'select') then
    raise exception 'anonymous table access is unexpectedly granted';
  end if;
  if has_table_privilege('authenticated', 'public.bank_account_details', 'select')
      or has_table_privilege('authenticated', 'public.bank_account_details', 'insert')
      or has_table_privilege('authenticated', 'public.money_movements', 'insert')
      or has_table_privilege('authenticated', 'public.money_movements', 'update')
      or has_table_privilege('authenticated', 'public.money_movement_payment_details', 'insert')
      or has_table_privilege('authenticated', 'public.money_movement_payment_details', 'update') then
    raise exception 'direct sensitive account or financial table access is unexpectedly granted';
  end if;
  if has_table_privilege('authenticated', 'public.business_policy_versions', 'insert')
      or has_table_privilege('authenticated', 'public.business_policy_versions', 'update')
      or has_table_privilege('authenticated', 'public.business_policy_versions', 'delete') then
    raise exception 'direct business policy mutation is unexpectedly granted';
  end if;
  if not has_function_privilege('authenticated', 'public.save_booking_draft(jsonb,uuid,text)', 'execute')
      or not has_function_privilege('authenticated', 'public.get_business_policy_status()', 'execute')
      or not has_function_privilege('authenticated', 'public.ensure_initial_business_policy()', 'execute')
      or not has_function_privilege('authenticated', 'public.get_payment_accounts()', 'execute')
      or not has_function_privilege('authenticated', 'public.get_payment_account_for_edit(uuid)', 'execute')
      or not has_function_privilege('authenticated', 'public.save_payment_account(uuid,text,text,text,text,text,text,text,text,text,text,text,numeric,date,boolean,uuid,text)', 'execute')
      or not has_function_privilege('authenticated', 'public.save_upi_payment_account(uuid,text,text,text,text,uuid,text,text,boolean,boolean,uuid,text)', 'execute')
      or not has_function_privilege('authenticated', 'public.set_payment_account_active(uuid,boolean)', 'execute')
      or not has_function_privilege('authenticated', 'public.set_default_payment_account(uuid,boolean)', 'execute')
      or not has_function_privilege('authenticated', 'public.set_upi_payment_account_state(uuid,boolean,boolean)', 'execute')
      or not has_function_privilege('authenticated', 'public.record_account_opening_balance(uuid,numeric,date,uuid,text)', 'execute')
      or not has_function_privilege('authenticated', 'public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)', 'execute')
      or not has_function_privilege('authenticated', 'public.record_booking_payment_with_details(uuid,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)', 'execute') then
    raise exception 'a Phase 3 owner RPC is missing';
  end if;
  if has_function_privilege('anon', 'public.get_business_policy_status()', 'execute')
      or has_function_privilege('anon', 'public.get_payment_accounts()', 'execute')
      or has_function_privilege('anon', 'public.save_payment_account(uuid,text,text,text,text,text,text,text,text,text,text,text,numeric,date,boolean,uuid,text)', 'execute')
      or has_function_privilege('anon', 'public.save_upi_payment_account(uuid,text,text,text,text,uuid,text,text,boolean,boolean,uuid,text)', 'execute')
      or has_function_privilege('anon', 'public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)', 'execute') then
    raise exception 'anonymous policy/account/confirmation RPC execution is unexpectedly granted';
  end if;
  if has_function_privilege('authenticated', 'public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)', 'execute')
      or has_function_privilege('authenticated', 'public.record_booking_payment(uuid,numeric,text,uuid,date,text,text,uuid,text)', 'execute')
      or has_function_privilege('authenticated', 'public.create_receiving_account(text,text)', 'execute') then
    raise exception 'legacy unverified payment RPC execution must remain revoked';
  end if;
  if not exists (select 1 from public.app_schema_versions where version = '20261226001100')
      or not exists (select 1 from public.app_schema_versions where version = '20261226001200')
      or not exists (select 1 from public.app_schema_versions where version = '20261226001300') then
    raise exception 'a Phase 3 migration version marker is missing';
  end if;
  if not exists (select 1 from storage.buckets where id = 'payment-artifacts' and public = false) then
    raise exception 'payment artifacts bucket is missing or public';
  end if;
end;
$$;
