-- Read-only Phase 7 verification. Run in the Supabase SQL Editor as project owner.
begin transaction read only;

select exists(select 1 from public.app_schema_versions where version='20261227001600') as phase7_marker_present;

with required(name, present) as (
  values
    ('public.customer_documents', to_regclass('public.customer_documents') is not null),
    ('public.schedule_conflict_acknowledgements', to_regclass('public.schedule_conflict_acknowledgements') is not null),
    ('private.booking_schedule_conflict_hash(uuid)', to_regprocedure('private.booking_schedule_conflict_hash(uuid)') is not null),
    ('public.acknowledge_booking_schedule_conflicts(uuid,text)', to_regprocedure('public.acknowledge_booking_schedule_conflicts(uuid,text)') is not null),
    ('public.begin_customer_document_issue(text,uuid,uuid,uuid,uuid,text,jsonb,jsonb)', to_regprocedure('public.begin_customer_document_issue(text,uuid,uuid,uuid,uuid,text,jsonb,jsonb)') is not null),
    ('public.finalize_customer_document_issue(uuid,text,bigint)', to_regprocedure('public.finalize_customer_document_issue(uuid,text,bigint)') is not null),
    ('storage bucket sla-private-documents', exists(select 1 from storage.buckets where id='sla-private-documents' and not public))
)
select name, present from required order by name;

select column_name, data_type, is_nullable
from information_schema.columns
where table_schema='public' and table_name='business_settings'
  and column_name in ('owner_name','phone_primary','phone_secondary','website','tagline','logo_object_path','quotation_valid_days','customer_terms')
order by column_name;

select table_name, rls_enabled, rls_forced
from (
  select c.relname as table_name, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname in ('customer_documents','schedule_conflict_acknowledgements')
) tables order by table_name;

select p.tablename, p.policyname, p.roles, p.cmd
from pg_policies p
where (p.schemaname='public' and p.tablename in ('customer_documents','schedule_conflict_acknowledgements'))
   or (p.schemaname='storage' and p.tablename='objects' and p.policyname like 'sla_private_documents_owner_%')
order by p.schemaname,p.tablename,p.policyname;

select p.proname, has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
  has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('acknowledge_booking_schedule_conflicts','begin_customer_document_issue','finalize_customer_document_issue')
order by p.proname;

select n.nspname as schema_name, p.proname,
  has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
  has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where (n.nspname='private' and p.proname in ('booking_schedule_conflict_hash','booking_schedule_conflicts_acknowledged','reject_customer_document_mutation'))
   or (n.nspname='public' and p.proname in ('acknowledge_booking_schedule_conflicts','begin_customer_document_issue','finalize_customer_document_issue'))
order by n.nspname,p.proname;

select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets where id='sla-private-documents';

select pg_get_functiondef('public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)'::regprocedure)
  like '%booking_schedule_conflicts_acknowledged%' as confirmation_checks_current_schedule_acknowledgement;

select has_table_privilege('anon','public.customer_documents','select') as anon_document_read,
  has_table_privilege('authenticated','public.customer_documents','insert') as direct_document_insert,
  has_table_privilege('authenticated','public.customer_documents','update') as direct_document_update,
  has_table_privilege('authenticated','public.customer_documents','delete') as direct_document_delete;

rollback;
