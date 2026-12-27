-- Phase 6 hosted database audit. Read-only catalog and policy inspection.
-- Run as a Supabase SQL Editor role with catalog visibility. No business rows are returned.
begin transaction read only;

-- 1. Application migration markers (Phase 1 through Phase 5).
select version, installed_at
from public.app_schema_versions
where version in (
  '20261226000100','20261226000200','20261226000300','20261226000400','20261226000500',
  '20261226000600','20261226000700','20261226000800','20261226000900','20261226001000',
  '20261226001100','20261226001200','20261226001300','20261226001400','20261227001500'
)
order by version;

-- 2. Relations and RLS configuration in application schemas.
select n.nspname as schema_name, c.relname as object_name,
       case c.relkind when 'r' then 'table' when 'p' then 'partitioned table'
         when 'v' then 'view' when 'm' then 'materialized view' when 'S' then 'sequence' else c.relkind::text end as object_type,
       c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'private') and c.relkind in ('r','p','v','m','S')
  and n.nspname not in ('pg_catalog', 'information_schema')
order by n.nspname, c.relkind, c.relname;

-- 3. Column types, nullability, defaults, and generated-column metadata.
select table_schema, table_name, ordinal_position, column_name, data_type,
       udt_schema, udt_name, numeric_precision, numeric_scale, is_nullable,
       column_default, is_generated, generation_expression
from information_schema.columns
where table_schema in ('public', 'private')
order by table_schema, table_name, ordinal_position;

-- 4. Foreign keys, unique/check/primary-key constraints, and definitions.
select n.nspname as schema_name, c.relname as table_name, con.conname,
       con.contype, pg_get_constraintdef(con.oid, true) as definition, con.convalidated
from pg_constraint con
join pg_class c on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'private')
order by n.nspname, c.relname, con.conname;

-- 5. Index definitions and validity.
select ns.nspname as schema_name, tbl.relname as table_name, idx.relname as index_name,
       pg_get_indexdef(idx.oid) as index_definition, ix.indexprs is not null as expression_index,
       ix.indisvalid, ix.indisready
from pg_index ix
join pg_class idx on idx.oid = ix.indexrelid
join pg_class tbl on tbl.oid = ix.indrelid
join pg_namespace ns on ns.oid = tbl.relnamespace
where ns.nspname in ('public', 'private')
order by ns.nspname, tbl.relname, idx.relname;

-- 6. Every RLS policy in application schemas; expressions are policy code, not row data.
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname in ('public', 'private', 'storage')
order by schemaname, tablename, policyname;

-- 7. Function signatures, security-definer state, search path, and effective API grants.
select n.nspname as schema_name, p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as identity_arguments,
       pg_get_function_result(p.oid) as return_type,
       p.prosecdef as security_definer,
       coalesce(array_to_string(p.proconfig, ', '), '') as function_settings,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       exists (
         select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
         where a.grantee = 0 and a.privilege_type = 'EXECUTE'
       ) as public_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'private')
order by n.nspname, p.proname, pg_get_function_identity_arguments(p.oid);

-- 8. Non-internal triggers and their definitions.
select n.nspname as schema_name, c.relname as table_name, t.tgname,
       pg_get_triggerdef(t.oid, true) as definition, t.tgenabled
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where not t.tgisinternal and n.nspname in ('public', 'private')
order by n.nspname, c.relname, t.tgname;

-- 9. Storage bucket metadata only; no object names or file contents.
select id, name, public, file_size_limit, allowed_mime_types, created_at, updated_at
from storage.buckets
where id in ('payment-artifacts', 'sla-private-bills')
order by id;

-- 10. Versioned business-policy availability and safe configuration summary.
-- Does not return GST configuration or other policy JSON.
select count(*) as policy_version_count,
       count(*) filter (where effective_at <= now()) as effective_policy_count,
       max(version) filter (where effective_at <= now()) as active_version,
       max(effective_at) filter (where effective_at <= now()) as active_effective_at,
       bool_or(gst_registration_status = 'registered') filter (where effective_at <= now()) as active_policy_registered,
       bool_or(gst_collection_enabled) filter (where effective_at <= now()) as active_policy_collects_gst,
       bool_or(gst_tax_invoices_enabled) filter (where effective_at <= now()) as active_policy_enables_tax_invoices,
       bool_or(percentage_discount_basis = 'full_subtotal') filter (where effective_at <= now()) as active_discount_basis_approved
from public.business_policy_versions;

-- 11. Feature-gate state; this is diagnostic only and does not change either gate.
select gate_name, enabled, updated_at
from private.feature_gates
where gate_name in ('phase4_financial_posting', 'phase5_financial_posting')
order by gate_name;

rollback;
