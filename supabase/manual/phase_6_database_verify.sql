-- Phase 6 database parity verification. Read-only; no marker, gate, schema, or row writes.
begin transaction read only;

-- 1. Migration marker inventory. Markers are reported, never repaired by this script.
with expected(version, migration) as (
  values
    ('20261226000100','001'),('20261226000200','002'),('20261226000300','003'),
    ('20261226000400','004'),('20261226000500','005'),('20261226000600','006'),
    ('20261226000700','007'),('20261226000800','008'),('20261226000900','009'),
    ('20261226001000','010'),('20261226001100','011'),('20261226001200','012'),
    ('20261226001300','013'),('20261226001400','014'),('20261227001500','015')
)
select e.migration, e.version,
       exists(select 1 from public.app_schema_versions m where m.version = e.version) as marker_present
from expected e order by e.version;

-- 2. Phase 3-5 marker/object parity for the critical relations and public RPCs.
with expected(migration, version, object_kind, object_name) as (
  values
    ('011','20261226001100','relation','customers'),
    ('011','20261226001100','relation','bookings'),
    ('011','20261226001100','relation','booking_sessions'),
    ('011','20261226001100','relation','booking_menu_items'),
    ('011','20261226001100','relation','booking_status_history'),
    ('011','20261226001100','relation','booking_adjustments'),
    ('011','20261226001100','function','search_customers'),
    ('011','20261226001100','function','save_customer'),
    ('011','20261226001100','function','archive_customer'),
    ('011','20261226001100','function','save_booking_draft'),
    ('012','20261226001200','relation','business_policy_versions'),
    ('012','20261226001200','function','save_incomplete_booking_draft'),
    ('012','20261226001200','function','save_booking_draft'),
    ('012','20261226001200','function','get_business_policy'),
    ('012','20261226001200','function','get_business_policy_history'),
    ('012','20261226001200','function','set_business_policy'),
    ('012','20261226001200','function','create_receiving_account'),
    ('012','20261226001200','function','confirm_booking'),
    ('012','20261226001200','function','record_booking_payment'),
    ('012','20261226001200','function','reverse_booking_movement'),
    ('012','20261226001200','function','cancel_booking'),
    ('012','20261226001200','function','complete_booking_session'),
    ('013','20261226001300','relation','bank_account_details'),
    ('013','20261226001300','relation','upi_payment_accounts'),
    ('013','20261226001300','relation','money_movement_payment_details'),
    ('013','20261226001300','bucket','payment-artifacts'),
    ('013','20261226001300','function','get_business_policy_status'),
    ('013','20261226001300','function','get_payment_accounts'),
    ('013','20261226001300','function','save_payment_account'),
    ('013','20261226001300','function','confirm_booking_with_payment_details'),
    ('013','20261226001300','function','record_booking_payment_with_details'),
    ('014','20261226001400','relation','booking_staff'),
    ('014','20261226001400','relation','booking_staff_sessions'),
    ('014','20261226001400','relation','staff_salary_payment_details'),
    ('014','20261226001400','function','get_phase4_readiness'),
    ('014','20261226001400','function','save_booking_with_staff_draft'),
    ('014','20261226001400','function','confirm_booking_with_staff_and_payment_details'),
    ('014','20261226001400','function','confirm_staff_wage_incurred'),
    ('014','20261226001400','function','adjust_staff_wage'),
    ('014','20261226001400','function','record_staff_salary_payment'),
    ('014','20261226001400','function','reverse_staff_salary_payment'),
    ('015','20261227001500','relation','suppliers'),
    ('015','20261227001500','relation','expense_categories'),
    ('015','20261227001500','relation','expense_items'),
    ('015','20261227001500','relation','expense_allocations'),
    ('015','20261227001500','relation','expense_attachments'),
    ('015','20261227001500','bucket','sla-private-bills'),
    ('015','20261227001500','relation','account_reconciliations'),
    ('015','20261227001500','relation','account_reconciliation_revisions'),
    ('015','20261227001500','function','get_finance_readiness'),
    ('015','20261227001500','function','save_finance_expense'),
    ('015','20261227001500','function','save_supplier'),
    ('015','20261227001500','function','set_supplier_active'),
    ('015','20261227001500','function','record_supplier_payment'),
    ('015','20261227001500','function','adjust_supplier_expense_amount'),
    ('015','20261227001500','function','register_expense_attachment'),
    ('015','20261227001500','function','record_owner_transaction'),
    ('015','20261227001500','function','transfer_funds'),
    ('015','20261227001500','function','save_account_reconciliation'),
    ('015','20261227001500','function','reverse_finance_movement')
)
select e.migration, e.object_kind, e.object_name,
       exists(select 1 from public.app_schema_versions m where m.version = e.version) as marker_present,
       case e.object_kind
         when 'relation' then to_regclass(format('public.%I', e.object_name)) is not null
         when 'function' then to_regproc(format('public.%I', e.object_name)) is not null
         when 'bucket' then exists(select 1 from storage.buckets b where b.id = e.object_name and not b.public)
       end as object_present,
       case
         when exists(select 1 from public.app_schema_versions m where m.version = e.version)
          and (case e.object_kind
            when 'relation' then to_regclass(format('public.%I', e.object_name)) is not null
            when 'function' then to_regproc(format('public.%I', e.object_name)) is not null
            when 'bucket' then exists(select 1 from storage.buckets b where b.id = e.object_name and not b.public) end)
           then 'MARKER_AND_OBJECT_PRESENT'
         when exists(select 1 from public.app_schema_versions m where m.version = e.version)
           then 'MARKER_PRESENT_OBJECT_MISSING'
         when (case e.object_kind
            when 'relation' then to_regclass(format('public.%I', e.object_name)) is not null
            when 'function' then to_regproc(format('public.%I', e.object_name)) is not null
            when 'bucket' then exists(select 1 from storage.buckets b where b.id = e.object_name and not b.public) end)
           then 'OBJECT_PRESENT_MARKER_ABSENT'
         else 'MARKER_AND_OBJECT_ABSENT'
       end as status
from expected e order by e.migration, e.object_kind, e.object_name;

-- 3. Required public RPC effective privileges. Any anon or PUBLIC execution is a finding.
with expected(name) as (
  values ('search_customers'),('save_customer'),('archive_customer'),
    ('save_booking_draft'),('save_incomplete_booking_draft'),('get_business_policy'),('get_business_policy_history'),
    ('set_business_policy'),('confirm_booking'),('record_booking_payment'),('reverse_booking_movement'),
    ('create_receiving_account'),('cancel_booking'),('complete_booking_session'),('get_business_policy_status'),
    ('ensure_initial_business_policy'),('get_payment_accounts'),('get_payment_account_for_edit'),
    ('save_payment_account'),('set_payment_account_active'),('set_default_payment_account'),
    ('record_account_opening_balance'),('reverse_account_opening_balance'),('save_upi_payment_account'),
    ('set_upi_payment_account_state'),('confirm_booking_with_payment_details'),
    ('record_booking_payment_with_details'),('get_phase4_readiness'),('save_booking_with_staff_draft'),
    ('confirm_staff_wage_incurred'),('adjust_staff_wage'),('record_staff_salary_payment'),
    ('reverse_staff_salary_payment'),('get_finance_readiness'),('save_finance_expense'),
    ('save_supplier'),('set_supplier_active'),('record_supplier_payment'),('adjust_supplier_expense_amount'),
    ('register_expense_attachment'),('record_owner_transaction'),('transfer_funds'),
    ('save_account_reconciliation'),('reverse_finance_movement')
), rpc as (
  select e.name, p.oid,
         has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
         exists(select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                where a.grantee = 0 and a.privilege_type = 'EXECUTE') as public_execute
  from expected e left join pg_proc p on p.pronamespace = 'public'::regnamespace and p.proname = e.name
)
select name, oid is not null as rpc_present, coalesce(anon_execute, false) as anon_execute,
       coalesce(authenticated_execute, false) as authenticated_execute,
       coalesce(public_execute, false) as public_execute,
       case when oid is null then 'MISSING'
            when anon_execute or public_execute then 'OVEREXPOSED'
            when not authenticated_execute then 'AUTHENTICATED_EXECUTE_MISSING'
            else 'EXPECTED_GRANT_SHAPE' end as status
from rpc order by name;

-- 4. Sensitive relation RLS and direct API-role table privileges.
with expected(name) as (
  values ('customers'),('bookings'),('booking_sessions'),('booking_adjustments'),('business_policy_versions'),
    ('accounts'),('bank_account_details'),('upi_payment_accounts'),('money_movement_payment_details'),
    ('money_movements'),('mutation_requests'),('booking_staff'),('booking_staff_sessions'),('expenses'),
    ('staff_salary_payment_details'),('suppliers'),('expense_items'),('expense_allocations'),
    ('expense_attachments'),('account_reconciliations'),('account_reconciliation_revisions')
)
select e.name,
       c.oid is not null as relation_present,
       coalesce(c.relrowsecurity, false) as rls_enabled,
       coalesce(c.relforcerowsecurity, false) as rls_forced,
       coalesce(has_table_privilege('anon', c.oid, 'SELECT'), false) as anon_select,
       coalesce(has_table_privilege('authenticated', c.oid, 'INSERT'), false) as authenticated_insert,
       coalesce(has_table_privilege('authenticated', c.oid, 'UPDATE'), false) as authenticated_update,
       coalesce(has_table_privilege('authenticated', c.oid, 'DELETE'), false) as authenticated_delete
from expected e left join pg_class c on c.relnamespace = 'public'::regnamespace and c.relname = e.name
order by e.name;

-- 5. Policy and storage availability summaries; no attachment paths are read.
select policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and (policyname ilike '%private%bill%' or policyname ilike '%payment%artifact%')
order by policyname;

select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets where id in ('payment-artifacts','sla-private-bills') order by id;

-- 6. Active business-policy presence and posting gate values (read only).
select count(*) as policy_versions,
       count(*) filter (where effective_at <= now()) as effective_policy_versions,
       max(version) filter (where effective_at <= now()) as active_version
from public.business_policy_versions;

select gate_name, enabled
from private.feature_gates
where gate_name in ('phase4_financial_posting','phase5_financial_posting') order by gate_name;

rollback;
