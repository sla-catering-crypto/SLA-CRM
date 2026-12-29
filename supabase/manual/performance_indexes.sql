-- Phase 11 reviewed index installation. Run performance_preflight.sql first.
-- Review relation sizes and current query plans. Index creation can hold write
-- locks during the build; schedule this short transaction in an owner-approved
-- low-traffic window after confirming table sizes. Do not run on a production
-- project if the preflight shows schema drift or an unexpected migration marker.

begin;

do $$
declare
  bookings_rel regclass := to_regclass('public.bookings');
  movements_rel regclass := to_regclass('public.money_movements');
  attachments_rel regclass := to_regclass('public.expense_attachments');
begin
  if to_regclass('public.app_schema_versions') is null then
    raise exception 'app_schema_versions is missing; stop for hosted schema review';
  end if;
  if exists (select 1 from public.app_schema_versions where version = '20261228002200') then
    raise exception 'Performance migration 022 is already marked; run performance_verify.sql instead';
  end if;
  if bookings_rel is null or movements_rel is null or attachments_rel is null then
    raise exception 'A performance target table is missing; run performance_preflight.sql and review';
  end if;
  if not exists (select 1 from pg_attribute where attrelid = bookings_rel and attname = 'created_at' and attnum > 0 and not attisdropped)
    or not exists (select 1 from pg_attribute where attrelid = bookings_rel and attname = 'id' and attnum > 0 and not attisdropped)
    or not exists (select 1 from pg_attribute where attrelid = movements_rel and attname = 'transaction_date' and attnum > 0 and not attisdropped)
    or not exists (select 1 from pg_attribute where attrelid = movements_rel and attname = 'id' and attnum > 0 and not attisdropped)
    or not exists (select 1 from pg_attribute where attrelid = attachments_rel and attname = 'uploaded_at' and attnum > 0 and not attisdropped)
    or not exists (select 1 from pg_attribute where attrelid = attachments_rel and attname = 'id' and attnum > 0 and not attisdropped) then
    raise exception 'A required indexed column is missing; stop for manual schema review';
  end if;

  if not exists (
    select 1 from pg_index i join pg_class ix on ix.oid = i.indexrelid join pg_am am on am.oid = ix.relam
    where i.indrelid = bookings_rel and i.indisvalid and i.indisready and i.indpred is null and i.indexprs is null
      and i.indnkeyatts >= 2 and am.amname = 'btree'
      and i.indoption[0] = i.indoption[1]
      and i.indkey[0] = (select attnum from pg_attribute where attrelid = bookings_rel and attname = 'created_at' and not attisdropped)
      and i.indkey[1] = (select attnum from pg_attribute where attrelid = bookings_rel and attname = 'id' and not attisdropped)
  ) then
    execute 'create index bookings_created_recent_perf_idx on public.bookings (created_at desc, id desc)';
  end if;

  if not exists (
    select 1 from pg_index i join pg_class ix on ix.oid = i.indexrelid join pg_am am on am.oid = ix.relam
    where i.indrelid = movements_rel and i.indisvalid and i.indisready and i.indpred is null and i.indexprs is null
      and i.indnkeyatts >= 2 and am.amname = 'btree'
      and i.indoption[0] = i.indoption[1]
      and i.indkey[0] = (select attnum from pg_attribute where attrelid = movements_rel and attname = 'transaction_date' and not attisdropped)
      and i.indkey[1] = (select attnum from pg_attribute where attrelid = movements_rel and attname = 'id' and not attisdropped)
  ) then
    execute 'create index money_movements_date_recent_perf_idx on public.money_movements (transaction_date desc, id desc)';
  end if;

  if not exists (
    select 1 from pg_index i join pg_class ix on ix.oid = i.indexrelid join pg_am am on am.oid = ix.relam
    where i.indrelid = attachments_rel and i.indisvalid and i.indisready and i.indpred is null and i.indexprs is null
      and i.indnkeyatts >= 2 and am.amname = 'btree'
      and i.indoption[0] = i.indoption[1]
      and i.indkey[0] = (select attnum from pg_attribute where attrelid = attachments_rel and attname = 'uploaded_at' and not attisdropped)
      and i.indkey[1] = (select attnum from pg_attribute where attrelid = attachments_rel and attname = 'id' and not attisdropped)
  ) then
    execute 'create index expense_attachments_recent_perf_idx on public.expense_attachments (uploaded_at desc, id desc)';
  end if;

  insert into public.app_schema_versions(version) values ('20261228002200');
end;
$$;

notify pgrst, 'reload schema';
commit;

-- Rollback only after confirming the marker and these three indexes belong to
-- migration 022. This affects indexes and the marker only; it leaves all records.
-- begin;
-- drop index if exists public.bookings_created_recent_perf_idx;
-- drop index if exists public.money_movements_date_recent_perf_idx;
-- drop index if exists public.expense_attachments_recent_perf_idx;
-- delete from public.app_schema_versions where version = '20261228002200';
-- commit;
