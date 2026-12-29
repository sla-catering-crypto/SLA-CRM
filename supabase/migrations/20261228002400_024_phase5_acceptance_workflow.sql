-- Phase 5 acceptance is performed through an owner/AAL2 RPC.
-- The test RPC temporarily enables the Phase 5 gate only inside a PL/pgSQL
-- exception subtransaction, exercises the existing business RPCs, then forces
-- a rollback. No posting gate or synthetic financial row survives the call.
begin;

do $$
begin
  if not exists (select 1 from public.app_schema_versions where version = '20261227001500') then
    raise exception 'Phase 5 migration 015 is not marked installed; stop and review hosted objects';
  end if;
  if to_regprocedure('private.active_owner(boolean)') is null
     or to_regprocedure('private.phase4_transactions_enabled()') is null
     or to_regprocedure('private.phase5_transactions_enabled()') is null
     or to_regprocedure('private.payment_account_balance_as_of(uuid,date)') is null
     or to_regprocedure('public.get_business_policy_status()') is null
     or to_regprocedure('public.create_receiving_account(text,text)') is null
     or to_regprocedure('public.save_customer(uuid,integer,text,text,text,text,text,uuid,text)') is null
     or to_regprocedure('public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') is null
     or to_regprocedure('public.confirm_booking_with_staff_and_payment_details(jsonb,jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') is null
     or to_regprocedure('public.confirm_staff_wage_incurred(uuid,boolean,text,uuid,text)') is null
     or to_regprocedure('public.record_staff_salary_payment(uuid,numeric,text,uuid,date,time,text,text,text,text,text,text,uuid,text)') is null
     or to_regprocedure('public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)') is null
     or to_regprocedure('public.save_supplier(jsonb,uuid,text)') is null
     or to_regprocedure('public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)') is null
     or to_regprocedure('public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text)') is null
     or to_regprocedure('public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text)') is null
     or to_regprocedure('public.save_account_reconciliation(uuid,date,numeric,text,uuid,text)') is null
     or to_regprocedure('public.reverse_finance_movement(uuid,date,text,uuid,text)') is null then
    raise exception 'A Phase 5 acceptance dependency is missing; repair the actual object instead of changing a migration marker';
  end if;
  if to_regclass('public.phase5_acceptance_runs') is not null
     or to_regprocedure('public.run_phase5_acceptance_tests()') is not null then
    raise exception 'Phase 5 acceptance workflow already exists; inspect it instead of rerunning this migration';
  end if;
end;
$$;

create table public.phase5_acceptance_runs (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  structural_pass boolean not null,
  booking_pass boolean not null default false,
  wage_pass boolean not null default false,
  finance_pass boolean not null default false,
  rollback_confirmed boolean not null default false,
  details jsonb not null check (jsonb_typeof(details) = 'object'),
  owner_approved_by uuid references public.profiles(id) on delete restrict,
  owner_approved_at timestamptz,
  posting_activated_by uuid references public.profiles(id) on delete restrict,
  posting_activated_at timestamptz,
  post_activation_pass boolean not null default false,
  check ((owner_approved_by is null) = (owner_approved_at is null)),
  check ((posting_activated_by is null) = (posting_activated_at is null))
);
create index phase5_acceptance_runs_latest_idx on public.phase5_acceptance_runs(created_at desc, id desc);
alter table public.phase5_acceptance_runs enable row level security;
revoke all on public.phase5_acceptance_runs from public, anon, authenticated;
create policy phase5_acceptance_owner_read on public.phase5_acceptance_runs
  for select to authenticated using ((select private.active_owner()));
grant select on public.phase5_acceptance_runs to authenticated;

create function public.run_phase5_acceptance_tests()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid(); run_uuid uuid := gen_random_uuid();
  structural_ok boolean := false; booking_ok boolean := false; wage_ok boolean := false;
  finance_ok boolean := false; rollback_ok boolean := false;
  phase4_enabled boolean := false; phase5_was_enabled boolean := false;
  policy_status jsonb; details jsonb := '{}'::jsonb; current_stage text := 'A: structural verification';
  sql_state text; safe_error text;
  request_uuid uuid; request_hash text;
  cash_account uuid; bank_account uuid; customer_uuid uuid; supplier_uuid uuid;
  booking_no_advance uuid; booking_advance uuid; outside_booking uuid; staff_assignment uuid;
  supplier_expense uuid; detailed_expense uuid; owner_movement uuid;
  booking_result jsonb; outside_result jsonb; wage_result jsonb;
  payment_one jsonb; payment_duplicate jsonb; payment_full jsonb;
  owner_result jsonb; transfer_result jsonb; reconciliation_result jsonb; reversal_result jsonb;
  session_client uuid; booking_payload jsonb; staff_payload jsonb; expense_payload jsonb;
  test_date_one date; test_date_two date; test_date_three date;
  synthetic_mobile text; actual_balance numeric(16,2); duplicate_count integer;
  duplicate_reference text; duplicate_reference_rejected boolean := false;
  test_request_keys uuid[] := array[]::uuid[];
begin
  if not private.active_owner(true) then
    raise exception 'Phase 5 acceptance tests require the active Super Admin at AAL2' using errcode = '42501';
  end if;
  phase4_enabled := private.phase4_transactions_enabled();
  phase5_was_enabled := private.phase5_transactions_enabled();
  policy_status := public.get_business_policy_status();

  structural_ok :=
    (select count(*) = 5 from public.app_schema_versions
      where version in ('20261226001100','20261226001200','20261226001300','20261226001400','20261227001500'))
    and phase4_enabled
    and not phase5_was_enabled
    and coalesce(policy_status->>'verification_status','') = 'verified'
    and to_regclass('public.phase5_acceptance_runs') is not null
    and exists (select 1 from storage.buckets where id = 'sla-private-bills' and not public and file_size_limit = 10485760)
    and exists(select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='cooking_location' and data_type='text')
    and exists(select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='ingredients_supplied_by' and data_type='text')
    and exists(select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='special_instructions' and data_type='text')
    and exists(select 1 from information_schema.columns where table_schema='public' and table_name='expenses' and column_name='amount' and data_type='numeric' and numeric_precision=16 and numeric_scale=2)
    and exists(select 1 from information_schema.columns where table_schema='public' and table_name='expenses' and column_name='incurred_date' and data_type='date')
    and exists(select 1 from information_schema.columns where table_schema='public' and table_name='expenses' and column_name='source_id' and data_type='uuid')
    and exists(select 1 from information_schema.columns where table_schema='public' and table_name='expenses' and column_name='source_type' and data_type='text')
    and exists(select 1 from information_schema.columns where table_schema='public' and table_name='money_movements' and column_name='expense_id' and data_type='uuid')
    and not has_table_privilege('anon','public.customers','select')
    and not has_table_privilege('anon','public.bookings','select')
    and not has_table_privilege('authenticated','public.business_policy_versions','insert')
    and not has_table_privilege('authenticated','public.business_policy_versions','update')
    and not has_table_privilege('authenticated','public.money_movements','insert')
    and not has_table_privilege('authenticated','public.money_movements','update')
    and not has_table_privilege('authenticated','public.expenses','insert')
    and not has_table_privilege('authenticated','public.expenses','update')
    and (select bool_and(c.relrowsecurity) from pg_class c where c.oid in (
      'public.customers'::regclass,'public.bookings'::regclass,'public.booking_staff'::regclass,
      'public.expenses'::regclass,'public.money_movements'::regclass,'public.business_policy_versions'::regclass))
    and exists(select 1 from pg_policies where schemaname='public' and tablename='customers'
      and policyname='owner_read_customers' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')
    and exists(select 1 from pg_policies where schemaname='public' and tablename='bookings'
      and policyname='owner_read_bookings' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')
    and exists(select 1 from pg_policies where schemaname='public' and tablename='expenses'
      and policyname='owner_read_expenses' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')
    and exists(select 1 from pg_policies where schemaname='public' and tablename='money_movements'
      and policyname='owner_read_money_movements' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')
    and exists(select 1 from pg_policies where schemaname='public' and tablename='business_policy_versions'
      and policyname='owner_read_business_policy_versions' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')
    and not has_function_privilege('anon','public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)','execute')
    and has_function_privilege('authenticated','public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)','execute')
    and not has_function_privilege('anon','public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)','execute')
    and has_function_privilege('authenticated','public.confirm_booking_with_payment_details(jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)','execute')
    and not has_function_privilege('anon','public.confirm_booking_with_staff_and_payment_details(jsonb,jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)','execute')
    and has_function_privilege('authenticated','public.confirm_booking_with_staff_and_payment_details(jsonb,jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)','execute')
    and not has_function_privilege('anon','public.confirm_staff_wage_incurred(uuid,boolean,text,uuid,text)','execute')
    and has_function_privilege('authenticated','public.confirm_staff_wage_incurred(uuid,boolean,text,uuid,text)','execute')
    and not has_function_privilege('anon','public.record_staff_salary_payment(uuid,numeric,text,uuid,date,time,text,text,text,text,text,text,uuid,text)','execute')
    and has_function_privilege('authenticated','public.record_staff_salary_payment(uuid,numeric,text,uuid,date,time,text,text,text,text,text,text,uuid,text)','execute')
    and not has_function_privilege('anon','public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)','execute')
    and has_function_privilege('authenticated','public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)','execute')
    and not has_function_privilege('anon','public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text)','execute')
    and has_function_privilege('authenticated','public.record_owner_transaction(text,numeric,uuid,text,date,time,text,text,text,uuid,text,uuid,text)','execute')
    and not has_function_privilege('anon','public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text)','execute')
    and has_function_privilege('authenticated','public.transfer_funds(uuid,uuid,numeric,date,time,text,text,uuid,text)','execute')
    and not has_function_privilege('anon','public.save_account_reconciliation(uuid,date,numeric,text,uuid,text)','execute')
    and has_function_privilege('authenticated','public.save_account_reconciliation(uuid,date,numeric,text,uuid,text)','execute')
    and not has_function_privilege('anon','public.reverse_finance_movement(uuid,date,text,uuid,text)','execute')
    and has_function_privilege('authenticated','public.reverse_finance_movement(uuid,date,text,uuid,text)','execute');

  details := jsonb_build_object(
    'stage_a', jsonb_build_object('status', case when structural_ok then 'passed' else 'failed' end,
      'phase4_enabled', phase4_enabled, 'phase5_enabled_before_test', phase5_was_enabled,
      'business_policy_verified', coalesce(policy_status->>'verification_status' = 'verified', false),
      'phase4_expected_columns_present',
        exists(select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='cooking_location' and data_type='text')
        and exists(select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='ingredients_supplied_by' and data_type='text')
        and exists(select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='special_instructions' and data_type='text')
        and exists(select 1 from information_schema.columns where table_schema='public' and table_name='expenses' and column_name='amount' and data_type='numeric' and numeric_precision=16 and numeric_scale=2)
        and exists(select 1 from information_schema.columns where table_schema='public' and table_name='expenses' and column_name='incurred_date' and data_type='date')
        and exists(select 1 from information_schema.columns where table_schema='public' and table_name='expenses' and column_name='source_id' and data_type='uuid')
        and exists(select 1 from information_schema.columns where table_schema='public' and table_name='expenses' and column_name='source_type' and data_type='text')
        and exists(select 1 from information_schema.columns where table_schema='public' and table_name='money_movements' and column_name='expense_id' and data_type='uuid'),
      'privilege_checks_passed', structural_ok,
      'anon_customer_read_denied', not has_table_privilege('anon','public.customers','select'),
      'anon_booking_read_denied', not has_table_privilege('anon','public.bookings','select'),
      'direct_policy_insert_denied', not has_table_privilege('authenticated','public.business_policy_versions','insert'),
      'direct_policy_update_denied', not has_table_privilege('authenticated','public.business_policy_versions','update'),
      'direct_movement_insert_denied', not has_table_privilege('authenticated','public.money_movements','insert'),
      'direct_movement_update_denied', not has_table_privilege('authenticated','public.money_movements','update'),
      'owner_scoped_select_policies_present',
        exists(select 1 from pg_policies where schemaname='public' and tablename='customers' and policyname='owner_read_customers' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')
        and exists(select 1 from pg_policies where schemaname='public' and tablename='bookings' and policyname='owner_read_bookings' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')
        and exists(select 1 from pg_policies where schemaname='public' and tablename='expenses' and policyname='owner_read_expenses' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')
        and exists(select 1 from pg_policies where schemaname='public' and tablename='money_movements' and policyname='owner_read_money_movements' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%')
        and exists(select 1 from pg_policies where schemaname='public' and tablename='business_policy_versions' and policyname='owner_read_business_policy_versions' and cmd='SELECT' and coalesce(qual,'') ilike '%active_owner%'),
      'rls_enabled_on_finance_tables', (select bool_and(c.relrowsecurity) from pg_class c where c.oid in (
        'public.customers'::regclass,'public.bookings'::regclass,'public.booking_staff'::regclass,
        'public.expenses'::regclass,'public.money_movements'::regclass,'public.business_policy_versions'::regclass))),
    'stage_b', jsonb_build_object('status','not_run'),
    'stage_c', jsonb_build_object('status','not_run'),
    'stage_d', jsonb_build_object('status','not_run'));

  if structural_ok then
    begin
      -- The gate row update and all writes below belong to this exception
      -- subtransaction. Other sessions continue to see the committed gate value.
      current_stage := 'B: customer and booking workflows';
      update private.feature_gates
        set enabled = true, updated_at = now(), updated_by = actor
        where gate_name = 'phase5_financial_posting';
      if not found then raise exception 'Phase 5 gate row is missing' using errcode = '55000'; end if;

      synthetic_mobile := '9' || lpad((floor(random() * 1000000000)::bigint)::text, 9, '0');
      request_uuid := gen_random_uuid();
      test_request_keys := array_append(test_request_keys, request_uuid);
      request_hash := md5(request_uuid::text) || md5('sla-phase5:' || request_uuid::text);
      booking_result := public.save_customer(null, null, 'Synthetic Phase 5 Acceptance', synthetic_mobile,
        null, 'Synthetic test only; rolled back', '', request_uuid, request_hash);
      customer_uuid := (booking_result->>'customer_id')::uuid;
      if customer_uuid is null then raise exception 'Synthetic customer creation returned no id' using errcode = '55000'; end if;

      select candidate into test_date_one from (
        select current_date + n as candidate from generate_series(30, 730) n
      ) days where not exists (
        select 1 from public.booking_sessions s join public.bookings b on b.id = s.booking_id
        where b.booking_status in ('confirmed','in_progress')
          and s.session_status = 'scheduled'
          and s.starts_at < ((days.candidate::timestamp + time '13:00') at time zone 'Asia/Kolkata')
          and s.ends_at > ((days.candidate::timestamp + time '12:00') at time zone 'Asia/Kolkata')
      ) order by candidate limit 1;
      select candidate into test_date_two from (
        select current_date + n as candidate from generate_series(30, 730) n
      ) days where candidate <> test_date_one and not exists (
        select 1 from public.booking_sessions s join public.bookings b on b.id = s.booking_id
        where b.booking_status in ('confirmed','in_progress') and s.session_status = 'scheduled'
          and s.starts_at < ((days.candidate::timestamp + time '13:00') at time zone 'Asia/Kolkata')
          and s.ends_at > ((days.candidate::timestamp + time '12:00') at time zone 'Asia/Kolkata')
      ) order by candidate limit 1;
      select candidate into test_date_three from (
        select current_date + n as candidate from generate_series(30, 730) n
      ) days where candidate not in (test_date_one, test_date_two) and not exists (
        select 1 from public.booking_sessions s join public.bookings b on b.id = s.booking_id
        where b.booking_status in ('confirmed','in_progress') and s.session_status = 'scheduled'
          and s.starts_at < ((days.candidate::timestamp + time '13:00') at time zone 'Asia/Kolkata')
          and s.ends_at > ((days.candidate::timestamp + time '12:00') at time zone 'Asia/Kolkata')
      ) order by candidate limit 1;
      if test_date_one is null or test_date_two is null or test_date_three is null then
        raise exception 'No three clear synthetic test dates were found in the next two years' using errcode = '55000';
      end if;

      session_client := gen_random_uuid();
      booking_payload := jsonb_build_object(
        'bookingId', null, 'revision', null, 'customerId', customer_uuid,
        'booking', jsonb_build_object('bookingType','regular','functionType','Synthetic acceptance - zero advance',
          'defaultVenue','Synthetic venue','cookingLocation','Synthetic test','ingredientsSuppliedBy','customer',
          'specialInstructions','','locationUrl','','vehicleCharge','0.00','additionalCharges','0.00',
          'discountType','fixed','discount','0.00','notes','Synthetic rollback acceptance'),
        'sessions', jsonb_build_array(jsonb_build_object('clientId',session_client,'sessionName','Synthetic lunch',
          'mealType','lunch','startsAt',test_date_one::text || 'T12:00:00+05:30',
          'endsAt',test_date_one::text || 'T13:00:00+05:30','expectedPlates',10,'billablePlates',10,
          'servedPlates',0,'pricingMode','per_plate','plateRate','100.00','fixedFee',null,
          'menuPending',true,'menu','[]'::jsonb)));
      request_uuid := gen_random_uuid(); request_hash := md5(request_uuid::text) || md5('sla-phase5:' || request_uuid::text);
      test_request_keys := array_append(test_request_keys, request_uuid);
      booking_result := public.confirm_booking_with_payment_details(booking_payload,0,null,null,null,null,
        '', 'Synthetic acceptance', '', null, null, '', request_uuid, request_hash);
      booking_no_advance := (booking_result->>'booking_id')::uuid;
      if booking_no_advance is null or booking_result->>'status' <> 'confirmed'
          or (booking_result->>'advance_amount')::numeric <> 0
          or not exists (select 1 from public.bookings where id = booking_no_advance and booking_status = 'confirmed')
          or exists (select 1 from public.money_movements where booking_id = booking_no_advance and movement_type = 'customer_advance') then
        raise exception 'Zero-advance booking or transaction-free persistence check failed' using errcode = '55000';
      end if;

      -- Create test accounts only after the zero-advance booking passed with
      -- no account or payment details in its actual confirmation call.
      select (public.create_receiving_account('SLA acceptance cash ' || left(run_uuid::text, 8), 'cash')->>'account_id')::uuid
        into cash_account;
      select (public.create_receiving_account('SLA acceptance bank ' || left(run_uuid::text, 8), 'bank')->>'account_id')::uuid
        into bank_account;

      session_client := gen_random_uuid();
      booking_payload := jsonb_set(booking_payload, '{booking,functionType}', '"Synthetic acceptance - advance"'::jsonb);
      booking_payload := jsonb_set(booking_payload, '{sessions,0,clientId}', to_jsonb(session_client::text));
      booking_payload := jsonb_set(booking_payload, '{sessions,0,startsAt}', to_jsonb(test_date_two::text || 'T12:00:00+05:30'));
      booking_payload := jsonb_set(booking_payload, '{sessions,0,endsAt}', to_jsonb(test_date_two::text || 'T13:00:00+05:30'));
      request_uuid := gen_random_uuid(); request_hash := md5(request_uuid::text) || md5('sla-phase5:' || request_uuid::text);
      test_request_keys := array_append(test_request_keys, request_uuid);
      booking_result := public.confirm_booking_with_payment_details(booking_payload,1000,'cash',cash_account,
        current_date,current_time,'','Synthetic acceptance advance','',null,null,'',request_uuid,request_hash);
      booking_advance := (booking_result->>'booking_id')::uuid;
      if booking_advance is null or (booking_result->>'advance_amount')::numeric <> 1000
          or not exists (select 1 from public.bookings where id = booking_advance and booking_status = 'confirmed')
          or (select count(*) from public.money_movements where booking_id = booking_advance and movement_type = 'customer_advance' and amount = 1000) <> 1 then
        raise exception 'Advance booking or persisted advance check failed' using errcode = '55000';
      end if;
      booking_ok := true;
      details := jsonb_set(details,'{stage_b}',jsonb_build_object('status','passed',
        'customer_creation','passed','zero_advance_booking','passed','advance_booking','passed','booking_persistence','passed'));

      current_stage := 'C: Outside Vanta and wage workflows';
      session_client := gen_random_uuid();
      booking_payload := jsonb_set(booking_payload, '{booking,bookingType}', '"outside_vanta"'::jsonb);
      booking_payload := jsonb_set(booking_payload, '{booking,functionType}', '"Synthetic Outside Vanta acceptance"'::jsonb);
      booking_payload := jsonb_set(booking_payload, '{booking,cookingLocation}', '"Synthetic venue"'::jsonb);
      booking_payload := jsonb_set(booking_payload, '{sessions,0,clientId}', to_jsonb(session_client::text));
      booking_payload := jsonb_set(booking_payload, '{sessions,0,startsAt}', to_jsonb(test_date_three::text || 'T12:00:00+05:30'));
      booking_payload := jsonb_set(booking_payload, '{sessions,0,endsAt}', to_jsonb(test_date_three::text || 'T13:00:00+05:30'));
      staff_payload := jsonb_build_array(jsonb_build_object('id',null,'workerName','Synthetic Acceptance Worker',
        'mobileNumber',null,'workerRole','Server','workDate',test_date_three,'agreedSalary','1000.00',
        'notes','Synthetic rollback acceptance','sessionClientIds',jsonb_build_array(session_client)));
      request_uuid := gen_random_uuid(); request_hash := md5(request_uuid::text) || md5('sla-phase5:' || request_uuid::text);
      test_request_keys := array_append(test_request_keys, request_uuid);
      outside_result := public.confirm_booking_with_staff_and_payment_details(booking_payload,staff_payload,0,
        null,null,null,null,'','Synthetic acceptance','',null,null,'',request_uuid,request_hash);
      outside_booking := (outside_result->>'booking_id')::uuid;
      select id into staff_assignment from public.booking_staff where booking_id = outside_booking;
      if outside_booking is null or outside_result->>'status' <> 'confirmed' or staff_assignment is null
          or not exists (select 1 from public.bookings where id=outside_booking and booking_type='outside_vanta' and booking_status='confirmed') then
        raise exception 'Outside Vanta event or worker assignment check failed' using errcode = '55000';
      end if;
      request_uuid := gen_random_uuid(); request_hash := md5(request_uuid::text) || md5('sla-phase5:' || request_uuid::text);
      test_request_keys := array_append(test_request_keys, request_uuid);
      wage_result := public.confirm_staff_wage_incurred(staff_assignment,true,'Synthetic work confirmed',request_uuid,request_hash);
      if wage_result->>'expense_id' is null or not exists (
        select 1 from public.expenses where id=(wage_result->>'expense_id')::uuid and source_type='booking_staff' and status='incurred' and amount=1000
      ) then raise exception 'Staff wage obligation creation check failed' using errcode = '55000'; end if;
      request_uuid := gen_random_uuid(); request_hash := md5(request_uuid::text) || md5('sla-phase5:' || request_uuid::text);
      test_request_keys := array_append(test_request_keys, request_uuid);
      payment_one := public.record_staff_salary_payment(staff_assignment,300,'cash',cash_account,current_date,current_time,
        '',null,'','','','Synthetic partial salary',request_uuid,request_hash);
      if (payment_one->>'paid_total')::numeric <> 300 or (payment_one->>'pending')::numeric <> 700 then
        raise exception 'Partial salary payment balance check failed' using errcode = '55000';
      end if;
      request_uuid := gen_random_uuid(); request_hash := md5(request_uuid::text) || md5('sla-phase5:' || request_uuid::text);
      test_request_keys := array_append(test_request_keys, request_uuid);
      payment_full := public.record_staff_salary_payment(staff_assignment,700,'cash',cash_account,current_date,current_time,
        '',null,'','','','Synthetic final salary',request_uuid,request_hash);
      if (payment_full->>'paid_total')::numeric <> 1000 or (payment_full->>'pending')::numeric <> 0 then
        raise exception 'Full salary settlement balance check failed' using errcode = '55000';
      end if;
      wage_ok := true;
      details := jsonb_set(details,'{stage_c}',jsonb_build_object('status','passed',
        'outside_vanta_event','passed','staff_wage_creation','passed','partial_salary','passed','full_salary_settlement','passed'));

      current_stage := 'D: Finance workflows';
      request_uuid := gen_random_uuid(); test_request_keys := array_append(test_request_keys, request_uuid);
      owner_result := public.record_owner_transaction('contribution',20000,cash_account,'cash',current_date,current_time,
        '','Synthetic acceptance funding','',null,null,request_uuid,repeat('a',64));
      if owner_result->>'movement_id' is null then raise exception 'Owner contribution check failed' using errcode = '55000'; end if;

      request_uuid := gen_random_uuid(); test_request_keys := array_append(test_request_keys, request_uuid);
      booking_result := public.save_supplier(jsonb_build_object('shop_name','Synthetic Acceptance Supplier '||left(run_uuid::text,8),
        'contact_person','','mobile_number','','alternate_mobile','','address','','category','other','notes','Synthetic rollback acceptance'),
        request_uuid,repeat('b',64));
      supplier_uuid := (booking_result->>'supplier_id')::uuid;
      if supplier_uuid is null then raise exception 'Synthetic supplier creation failed' using errcode = '55000'; end if;
      expense_payload := jsonb_build_object('supplier_id',supplier_uuid,'supplier_name','Synthetic acceptance supplier',
        'supplier_mobile','','bill_number','','category_id',null,'category','other','description','Synthetic credit purchase',
        'purchase_date',current_date,'purchase_time',current_time,'incurred_date',current_date,
        'booking_id',null,'booking_session_id',null,'classification','unallocated','quick_amount','1600.00',
        'bill_discount','0.00','additional_charges','0.00','delivery_charges','0.00','rounding_adjustment','0.00',
        'total_amount','1600.00','due_date',null,'bill_missing_reason','No document; synthetic acceptance rollback','notes','Synthetic rollback acceptance','attachment_paths','[]'::jsonb);
      request_uuid := gen_random_uuid(); test_request_keys := array_append(test_request_keys, request_uuid);
      booking_result := public.save_finance_expense(expense_payload,'[]'::jsonb,'[]'::jsonb,null,
        request_uuid,repeat('c',64));
      supplier_expense := (booking_result->>'expense_id')::uuid;
      if supplier_expense is null or not exists (select 1 from public.expenses where id=supplier_expense and amount=1600 and status='incurred') then
        raise exception 'Expense creation or supplier-credit purchase check failed' using errcode = '55000';
      end if;

      expense_payload := jsonb_build_object('supplier_id',supplier_uuid,'supplier_name','Synthetic acceptance supplier',
        'supplier_mobile','','bill_number','','category_id',null,'category','other','description','Synthetic detailed purchase',
        'purchase_date',current_date,'purchase_time',current_time,'incurred_date',current_date,
        'booking_id',null,'booking_session_id',null,'classification','unallocated','quick_amount','0.00',
        'bill_discount','0.00','additional_charges','0.00','delivery_charges','0.00','rounding_adjustment','0.00',
        'total_amount','5100.00','due_date',null,'bill_missing_reason','No document; synthetic acceptance rollback','notes','Synthetic rollback acceptance','attachment_paths','[]'::jsonb);
      request_uuid := gen_random_uuid(); test_request_keys := array_append(test_request_keys, request_uuid);
      booking_result := public.save_finance_expense(expense_payload,
        '[{"item_name":"Synthetic rice","quantity":"20.000","unit":"kg","unit_price":"150.00","display_order":1},{"item_name":"Synthetic flour","quantity":"10.000","unit":"kg","unit_price":"100.00","display_order":2},{"item_name":"Synthetic oil","quantity":"10.000","unit":"litre","unit_price":"110.00","display_order":3}]'::jsonb,
        '[]'::jsonb,null,request_uuid,repeat('2',64));
      detailed_expense := (booking_result->>'expense_id')::uuid;
      if detailed_expense is null or (select count(*) from public.expense_items where expense_id=detailed_expense)<>3
          or (select sum(line_amount) from public.expense_items where expense_id=detailed_expense)<>5100 then
        raise exception 'Detailed expense item total or exact-decimal calculation check failed' using errcode = '55000';
      end if;

      request_uuid := gen_random_uuid(); request_hash := md5(request_uuid::text) || md5('sla-phase5:' || request_uuid::text);
      test_request_keys := array_append(test_request_keys, request_uuid);
      payment_one := public.record_supplier_payment(supplier_expense,600,cash_account,'cash',current_date,current_time,
        '','Synthetic partial supplier settlement',null,null,request_uuid,request_hash);
      payment_duplicate := public.record_supplier_payment(supplier_expense,600,cash_account,'cash',current_date,current_time,
        '','Synthetic partial supplier settlement',null,null,request_uuid,request_hash);
      select count(*) into duplicate_count from public.money_movements
        where expense_id=supplier_expense and movement_type='supplier_payment' and idempotency_key=request_uuid;
      if payment_one->>'movement_id' is distinct from payment_duplicate->>'movement_id' or duplicate_count <> 1
          or (payment_duplicate->>'due')::numeric <> 1000 then
        raise exception 'Duplicate supplier transaction prevention check failed' using errcode = '55000';
      end if;
      request_uuid := gen_random_uuid(); request_hash := md5(request_uuid::text) || md5('sla-phase5:' || request_uuid::text);
      test_request_keys := array_append(test_request_keys, request_uuid);
      payment_full := public.record_supplier_payment(supplier_expense,1000,cash_account,'cash',current_date,current_time,
        '','Synthetic final supplier settlement',null,null,request_uuid,request_hash);
      if (payment_full->>'due')::numeric <> 0 then raise exception 'Full supplier settlement check failed' using errcode = '55000'; end if;

      request_uuid := gen_random_uuid(); test_request_keys := array_append(test_request_keys, request_uuid);
      owner_result := public.record_owner_transaction('withdrawal',500,cash_account,'cash',current_date,current_time,
        '','Synthetic acceptance withdrawal','',null,null,request_uuid,repeat('d',64));
      owner_movement := (owner_result->>'movement_id')::uuid;
      if owner_movement is null then raise exception 'Owner withdrawal check failed' using errcode = '55000'; end if;
      request_uuid := gen_random_uuid(); test_request_keys := array_append(test_request_keys, request_uuid);
      transfer_result := public.transfer_funds(cash_account,bank_account,500,current_date,current_time,
        '','Synthetic acceptance transfer',request_uuid,repeat('e',64));
      if transfer_result->>'outgoing_movement_id' is null or transfer_result->>'incoming_movement_id' is null
          or not exists (select 1 from public.money_movements where transfer_group_id=(transfer_result->>'transfer_group_id')::uuid and movement_type='internal_transfer_out')
          or not exists (select 1 from public.money_movements where transfer_group_id=(transfer_result->>'transfer_group_id')::uuid and movement_type='internal_transfer_in') then
        raise exception 'Paired internal transfer check failed' using errcode = '55000';
      end if;

      duplicate_reference := 'SLA-ACCEPT-' || upper(left(run_uuid::text,12));
      request_uuid := gen_random_uuid(); test_request_keys := array_append(test_request_keys, request_uuid);
      owner_result := public.record_owner_transaction('contribution',100,bank_account,'bank_transfer',current_date,current_time,
        duplicate_reference,'Synthetic duplicate reference acceptance','',null,'imps',request_uuid,repeat('3',64));
      if owner_result->>'movement_id' is null then raise exception 'Reference uniqueness setup contribution failed' using errcode = '55000'; end if;
      begin
        request_uuid := gen_random_uuid(); test_request_keys := array_append(test_request_keys, request_uuid);
        perform public.record_owner_transaction('contribution',100,bank_account,'bank_transfer',current_date,current_time,
          duplicate_reference,'Synthetic duplicate reference retry','',null,'imps',request_uuid,repeat('4',64));
        raise exception 'Duplicate financial reference was not rejected' using errcode = '55000';
      exception when unique_violation then
        duplicate_reference_rejected := true;
      end;
      if not duplicate_reference_rejected then raise exception 'Duplicate reference prevention check failed' using errcode = '55000'; end if;

      actual_balance := private.payment_account_balance_as_of(cash_account,current_date);
      request_uuid := gen_random_uuid(); test_request_keys := array_append(test_request_keys, request_uuid);
      reconciliation_result := public.save_account_reconciliation(cash_account,current_date,actual_balance,
        'Synthetic acceptance exact balance',request_uuid,repeat('f',64));
      if (reconciliation_result->>'difference')::numeric <> 0 then raise exception 'Zero-difference reconciliation check failed' using errcode = '55000'; end if;
      request_uuid := gen_random_uuid(); test_request_keys := array_append(test_request_keys, request_uuid);
      reversal_result := public.reverse_finance_movement(owner_movement,current_date,
        'Synthetic acceptance reversal',request_uuid,repeat('1',64));
      if reversal_result->>'reversal_id' is null or not exists (
        select 1 from public.money_movements where id=(reversal_result->>'reversal_id')::uuid
          and movement_type='reversal' and original_transaction_id=owner_movement
      ) then raise exception 'Linked financial reversal check failed' using errcode = '55000'; end if;
      finance_ok := true;
      details := jsonb_set(details,'{stage_d}',jsonb_build_object('status','passed',
        'quick_expense_creation','passed','detailed_expense_items','passed','supplier_credit_purchase','passed','partial_supplier_payment','passed',
        'full_supplier_payment','passed','duplicate_transaction_prevention','passed','owner_contribution','passed',
        'duplicate_financial_reference_rejected','passed','owner_withdrawal','passed','internal_transfer','passed',
        'account_reconciliation','passed','financial_reversal','passed'));

      -- Deliberately unwind every synthetic account, customer, booking, wage,
      -- expense, movement, mutation request and audit row in this subtransaction.
      raise exception using errcode = 'PZ001', message = 'phase5 acceptance tests completed; rollback required';
    exception
      when sqlstate 'PZ001' then
        rollback_ok := true;
      when others then
        get stacked diagnostics sql_state = returned_sqlstate, safe_error = message_text;
        rollback_ok := true;
        details := jsonb_set(details,'{failure}',jsonb_build_object('stage',current_stage,'sqlstate',sql_state,
          'message',left(coalesce(safe_error,'Acceptance test failed'),500)));
        if current_stage like 'B:%' then details := jsonb_set(details,'{stage_b,status}','"failed"'::jsonb);
        elsif current_stage like 'C:%' then details := jsonb_set(details,'{stage_c,status}','"failed"'::jsonb);
        else details := jsonb_set(details,'{stage_d,status}','"failed"'::jsonb); end if;
    end;
  else
    details := jsonb_set(details,'{failure}',jsonb_build_object('stage',current_stage,
      'message','Structural prerequisites, Phase 3 policy verification or Phase 4 gate check failed.'));
  end if;

  if cash_account is not null and exists (select 1 from public.accounts where id=cash_account) then rollback_ok := false; end if;
  if bank_account is not null and exists (select 1 from public.accounts where id=bank_account) then rollback_ok := false; end if;
  if customer_uuid is not null and exists (select 1 from public.customers where id=customer_uuid) then rollback_ok := false; end if;
  if booking_no_advance is not null and exists (select 1 from public.bookings where id=booking_no_advance) then rollback_ok := false; end if;
  if booking_advance is not null and exists (select 1 from public.bookings where id=booking_advance) then rollback_ok := false; end if;
  if outside_booking is not null and exists (select 1 from public.bookings where id=outside_booking) then rollback_ok := false; end if;
  if supplier_expense is not null and exists (select 1 from public.expenses where id=supplier_expense) then rollback_ok := false; end if;
  if detailed_expense is not null and exists (select 1 from public.expenses where id=detailed_expense) then rollback_ok := false; end if;
  if supplier_uuid is not null and exists (select 1 from public.suppliers where id=supplier_uuid) then rollback_ok := false; end if;
  if staff_assignment is not null and exists (select 1 from public.booking_staff where id=staff_assignment) then rollback_ok := false; end if;
  if staff_assignment is not null and exists (select 1 from public.expenses where source_type='booking_staff' and source_id=staff_assignment) then rollback_ok := false; end if;
  if cardinality(test_request_keys) > 0 and exists (
    select 1 from public.mutation_requests where actor_id=actor and request_key=any(test_request_keys)
  ) then rollback_ok := false; end if;
  if cardinality(test_request_keys) > 0 and exists (
    select 1 from public.money_movements where idempotency_key=any(test_request_keys)
  ) then rollback_ok := false; end if;
  details := jsonb_set(details,'{rollback}',jsonb_build_object('confirmed',rollback_ok,
    'synthetic_business_rows_remaining',not rollback_ok));

  insert into public.phase5_acceptance_runs(id,requested_by,structural_pass,booking_pass,wage_pass,finance_pass,rollback_confirmed,details)
  values(run_uuid,actor,structural_ok,booking_ok,wage_ok,finance_ok,rollback_ok,details);
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
  values(actor,'phase5.acceptance_test_completed','phase5_acceptance_run',run_uuid::text,
    jsonb_build_object('structural_pass',structural_ok,'booking_pass',booking_ok,'wage_pass',wage_ok,
      'finance_pass',finance_ok,'rollback_confirmed',rollback_ok));
  return jsonb_build_object('run_id',run_uuid,'structural_pass',structural_ok,'booking_pass',booking_ok,
    'wage_pass',wage_ok,'finance_pass',finance_ok,'rollback_confirmed',rollback_ok,'details',details);
end;
$$;
revoke all on function public.run_phase5_acceptance_tests() from public, anon;
grant execute on function public.run_phase5_acceptance_tests() to authenticated;

create function public.get_phase5_acceptance_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare latest_run jsonb; readiness jsonb;
begin
  if not private.active_owner(true) then raise exception 'Phase 5 acceptance status requires the active Super Admin at AAL2' using errcode='42501'; end if;
  readiness := public.get_finance_readiness();
  select to_jsonb(r) into latest_run from public.phase5_acceptance_runs r order by created_at desc,id desc limit 1;
  return jsonb_build_object('latest_run',latest_run,'phase4_enabled',coalesce((readiness->>'phase4_enabled')::boolean,false),
    'phase5_enabled',coalesce((readiness->>'phase5_enabled')::boolean,false),
    'business_policy_verified',coalesce((readiness->>'phase3_verified')::boolean,false),
    'database_ready',to_regprocedure('public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)') is not null
      and to_regprocedure('public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)') is not null
      and to_regclass('public.phase5_acceptance_runs') is not null);
end;
$$;
revoke all on function public.get_phase5_acceptance_status() from public, anon;
grant execute on function public.get_phase5_acceptance_status() to authenticated;

create function public.approve_phase5_acceptance(p_run_id uuid,p_owner_acknowledged boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); run_row public.phase5_acceptance_runs%rowtype;
begin
  if not private.active_owner(true) then raise exception 'Owner approval requires the active Super Admin at AAL2' using errcode='42501'; end if;
  if p_owner_acknowledged is distinct from true then raise exception 'Explicit Super Admin acknowledgement is required' using errcode='22023'; end if;
  select * into run_row from public.phase5_acceptance_runs where id=p_run_id for update;
  if not found or run_row.id is distinct from (select r.id from public.phase5_acceptance_runs r order by r.created_at desc,r.id desc limit 1)
     or not run_row.structural_pass or not run_row.booking_pass or not run_row.wage_pass
     or not run_row.finance_pass or not run_row.rollback_confirmed then
    raise exception 'All structural, booking, wage, finance and rollback tests must pass before owner approval' using errcode='55000';
  end if;
  if run_row.requested_by is distinct from actor then raise exception 'Only the Super Admin who ran acceptance can approve that run' using errcode='42501'; end if;
  if not private.phase4_transactions_enabled() then raise exception 'Phase 4 posting must remain enabled after its owner acceptance' using errcode='55000'; end if;
  update public.phase5_acceptance_runs set owner_approved_by=actor,owner_approved_at=now()
    where id=p_run_id and owner_approved_at is null;
  if not found then raise exception 'This acceptance run was already approved; refresh current status' using errcode='55000'; end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
  values(actor,'phase5.acceptance_owner_approved','phase5_acceptance_run',p_run_id::text,
    jsonb_build_object('booking_pass',run_row.booking_pass,'wage_pass',run_row.wage_pass,'finance_pass',run_row.finance_pass,
      'rollback_confirmed',run_row.rollback_confirmed));
  return jsonb_build_object('run_id',p_run_id,'owner_approved',true,'owner_approved_at',now());
end;
$$;
revoke all on function public.approve_phase5_acceptance(uuid,boolean) from public, anon;
grant execute on function public.approve_phase5_acceptance(uuid,boolean) to authenticated;

create function public.activate_phase5_posting(p_run_id uuid,p_owner_acknowledged boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); run_row public.phase5_acceptance_runs%rowtype; readiness jsonb;
begin
  if not private.active_owner(true) then raise exception 'Posting activation requires the active Super Admin at AAL2' using errcode='42501'; end if;
  if p_owner_acknowledged is distinct from true then raise exception 'Explicit Super Admin activation acknowledgement is required' using errcode='22023'; end if;
  select * into run_row from public.phase5_acceptance_runs where id=p_run_id for update;
  if not found or run_row.id is distinct from (select r.id from public.phase5_acceptance_runs r order by r.created_at desc,r.id desc limit 1)
     or run_row.owner_approved_by is distinct from actor or run_row.owner_approved_at is null
     or not run_row.structural_pass or not run_row.booking_pass or not run_row.wage_pass
     or not run_row.finance_pass or not run_row.rollback_confirmed then
    raise exception 'A passing acceptance run approved by this Super Admin is required' using errcode='55000';
  end if;
  if not private.phase4_transactions_enabled() then raise exception 'Phase 4 posting is not enabled' using errcode='55000'; end if;
  readiness := public.get_finance_readiness();
  if not coalesce((readiness->>'phase3_verified')::boolean,false)
     or not coalesce((readiness->>'bill_bucket_exists')::boolean,false) then
    raise exception 'Verified business policy and private bill bucket are required at activation time' using errcode='55000';
  end if;
  update private.feature_gates set enabled=true,updated_at=now(),updated_by=actor
    where gate_name='phase5_financial_posting' and enabled=false;
  if not found then raise exception 'Phase 5 posting gate is missing or already enabled; review live status' using errcode='55000'; end if;
  update public.phase5_acceptance_runs set posting_activated_by=actor,posting_activated_at=now()
    where id=p_run_id and posting_activated_at is null;
  if not found then raise exception 'Acceptance run was already activated; review audit history' using errcode='55000'; end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
  values(actor,'phase5.posting_gate_enabled','feature_gate','phase5_financial_posting',
    jsonb_build_object('acceptance_run_id',p_run_id,'phase4_gate_verified',true,'owner_approval',true,'mfa','aal2'));
  return jsonb_build_object('run_id',p_run_id,'phase5_enabled',true,'activated_by',actor,'activated_at',now());
end;
$$;
revoke all on function public.activate_phase5_posting(uuid,boolean) from public, anon;
grant execute on function public.activate_phase5_posting(uuid,boolean) to authenticated;

create function public.verify_phase5_post_activation(p_run_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); enabled boolean; run_row public.phase5_acceptance_runs%rowtype; readiness jsonb;
begin
  if not private.active_owner(true) then raise exception 'Post-activation verification requires the active Super Admin at AAL2' using errcode='42501'; end if;
  select * into run_row from public.phase5_acceptance_runs where id=p_run_id for update;
  if not found or run_row.posting_activated_by is distinct from actor then raise exception 'The selected run was not activated by this Super Admin' using errcode='42501'; end if;
  readiness := public.get_finance_readiness();
  enabled := coalesce((readiness->>'phase4_enabled')::boolean,false)
    and coalesce((readiness->>'phase5_enabled')::boolean,false)
    and coalesce((readiness->>'phase3_verified')::boolean,false)
    and coalesce((readiness->>'bill_bucket_exists')::boolean,false);
  update public.phase5_acceptance_runs set post_activation_pass=enabled where id=p_run_id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
  values(actor,'phase5.post_activation_verified','phase5_acceptance_run',p_run_id::text,
    jsonb_build_object('passed',enabled,'phase4_enabled',readiness->'phase4_enabled',
      'phase5_enabled',readiness->'phase5_enabled','policy_verified',readiness->'phase3_verified'));
  return jsonb_build_object('run_id',p_run_id,'post_activation_pass',enabled,'readiness',readiness,
    'expense_form_expected_enabled',enabled);
end;
$$;
revoke all on function public.verify_phase5_post_activation(uuid) from public, anon;
grant execute on function public.verify_phase5_post_activation(uuid) to authenticated;

do $$
begin
  if to_regprocedure('public.run_phase5_acceptance_tests()') is null
     or to_regprocedure('public.get_phase5_acceptance_status()') is null
     or to_regprocedure('public.approve_phase5_acceptance(uuid,boolean)') is null
     or to_regprocedure('public.activate_phase5_posting(uuid,boolean)') is null
     or to_regprocedure('public.verify_phase5_post_activation(uuid)') is null
     or not (select relrowsecurity from pg_class where oid='public.phase5_acceptance_runs'::regclass)
     or exists(select 1 from unnest(array[
       'public.run_phase5_acceptance_tests()','public.get_phase5_acceptance_status()',
       'public.approve_phase5_acceptance(uuid,boolean)','public.activate_phase5_posting(uuid,boolean)',
       'public.verify_phase5_post_activation(uuid)']) as required(signature)
       where to_regprocedure(signature) is null
         or has_function_privilege('anon',to_regprocedure(signature),'execute')
         or not has_function_privilege('authenticated',to_regprocedure(signature),'execute')) then
    raise exception 'Phase 5 acceptance workflow verification failed; migration transaction will roll back';
  end if;
  if (select enabled from private.feature_gates where gate_name='phase5_financial_posting') is distinct from false then
    raise exception 'Phase 5 posting must remain unchanged and disabled during acceptance workflow installation';
  end if;
end;
$$;

insert into public.app_schema_versions(version) values ('20261228002400');
notify pgrst, 'reload schema';
commit;
