-- Phase 7: authorized schedule acknowledgement and immutable customer documents.
-- This migration is additive. It does not change booking/payment posting gates.
begin;

do $$
begin
  if to_regclass('public.app_schema_versions') is null
    or to_regclass('public.business_settings') is null
    or to_regclass('public.bookings') is null
    or to_regclass('public.booking_sessions') is null
    or to_regclass('public.money_movements') is null
    or to_regprocedure('private.active_owner(boolean)') is null
    or to_regprocedure('public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)') is null then
    raise exception 'Phase 7 requires the verified Phase 2–5 hosted schema';
  end if;
  if (select count(*) from public.app_schema_versions where version in (
    '20261226000100','20261226000200','20261226000300','20261226000400','20261226000500',
    '20261226000600','20261226000700','20261226000800','20261226000900','20261226001000',
    '20261226001100','20261226001200','20261226001300','20261226001400','20261227001500')) <> 15 then
    raise exception 'Expected migration markers 001–015 are not all present; inspect hosted migration history before Phase 7';
  end if;
  if exists (select 1 from public.app_schema_versions where version = '20261227001600') then
    raise exception 'Phase 7 marker already exists; run read-only verification instead of reinstalling';
  end if;
end;
$$;

alter table public.business_settings
  add column owner_name text not null default 'G. Harsha' check (length(btrim(owner_name)) between 1 and 120),
  add column phone_primary text not null default '9949295623' check (phone_primary ~ '^[0-9+() -]{8,24}$'),
  add column phone_secondary text not null default '8179864623' check (phone_secondary ~ '^[0-9+() -]{8,24}$'),
  add column website text not null default 'https://srilakshmicatering.com' check (website ~ '^https://'),
  add column tagline text not null default 'Continuing a Legacy • Serving with Tradition' check (length(tagline) <= 240),
  add column logo_object_path text not null default '/assets/logo.jpeg' check (length(logo_object_path) <= 500),
  add column quotation_valid_days integer check (quotation_valid_days is null or quotation_valid_days between 1 and 365),
  add column customer_terms text check (customer_terms is null or length(customer_terms) <= 8000);

insert into public.business_settings(singleton, business_name, timezone, currency)
values (true, 'Sri Lakshmi Ammavari Catering Services', 'Asia/Kolkata', 'INR')
on conflict (singleton) do nothing;

create sequence private.customer_document_number_sequence start with 1;

create table public.schedule_conflict_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  conflict_hash text not null check (conflict_hash ~ '^[0-9a-f]{32}$'),
  reason text not null check (length(btrim(reason)) between 3 and 1000),
  acknowledged_by uuid not null references public.profiles(id) on delete restrict,
  acknowledged_at timestamptz not null default now(),
  unique (booking_id, conflict_hash)
);
alter table public.schedule_conflict_acknowledgements enable row level security;
revoke all on public.schedule_conflict_acknowledgements from public, anon, authenticated;
grant select on public.schedule_conflict_acknowledgements to authenticated;
create policy owner_read_schedule_conflict_acknowledgements on public.schedule_conflict_acknowledgements
  for select to authenticated using ((select private.active_owner()));

create function private.booking_schedule_conflict_hash(p_booking_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  with conflicts as (
    select own.id::text || ':' || other.id::text || ':' || own.starts_at::text || ':' || own.ends_at::text || ':' || other.starts_at::text || ':' || other.ends_at::text as item
    from public.booking_sessions own
    join public.booking_sessions other on own.id <> other.id and own.starts_at < other.ends_at and own.ends_at > other.starts_at
    join public.bookings other_booking on other_booking.id = other.booking_id
    where own.booking_id = p_booking_id and own.session_status = 'scheduled' and other.session_status = 'scheduled'
      and (other_booking.id = p_booking_id or other_booking.booking_status in ('confirmed', 'in_progress'))
      and (other_booking.id <> p_booking_id or own.id < other.id)
  )
  select case when count(*) = 0 then null else md5(string_agg(item, '|' order by item)) end from conflicts;
$$;
revoke all on function private.booking_schedule_conflict_hash(uuid) from public, anon, authenticated;

create function private.booking_schedule_conflicts_acknowledged(p_booking_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.schedule_conflict_acknowledgements acknowledgement
    where acknowledgement.booking_id = p_booking_id
      and acknowledgement.conflict_hash = private.booking_schedule_conflict_hash(p_booking_id)
  );
$$;
revoke all on function private.booking_schedule_conflicts_acknowledged(uuid) from public, anon, authenticated;

create function public.acknowledge_booking_schedule_conflicts(p_booking_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); conflict_hash_value text;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_reason is null or length(btrim(p_reason)) < 3 or length(p_reason) > 1000 then
    raise exception 'acknowledgement reason must contain at least three characters' using errcode = '22023';
  end if;
  perform 1 from public.bookings where id = p_booking_id and booking_status = 'draft' for update;
  if not found then raise exception 'booking changed or is no longer a draft' using errcode = '40001'; end if;
  conflict_hash_value := private.booking_schedule_conflict_hash(p_booking_id);
  if conflict_hash_value is null then raise exception 'no current schedule overlap needs acknowledgement' using errcode = '22023'; end if;
  insert into public.schedule_conflict_acknowledgements(booking_id, conflict_hash, reason, acknowledged_by)
    values (p_booking_id, conflict_hash_value, btrim(p_reason), actor)
    on conflict (booking_id, conflict_hash) do nothing;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id)
    values (actor, 'booking.schedule_conflict_acknowledged', 'booking', p_booking_id::text);
  return jsonb_build_object('acknowledged', true, 'conflict_hash', conflict_hash_value);
end;
$$;
revoke all on function public.acknowledge_booking_schedule_conflicts(uuid, text) from public, anon;
grant execute on function public.acknowledge_booking_schedule_conflicts(uuid, text) to authenticated;

-- Replace only the exact existing overlap guard. Stop if hosted function text differs.
do $$
declare
  current_definition text;
  old_guard text := 'if conflicts > 0 then raise exception ''booking overlaps a confirmed event; resolve the schedule overlap before confirmation'' using errcode = ''23P01''; end if;';
  new_guard text := 'if private.booking_schedule_conflict_hash(p_booking_id) is not null and not private.booking_schedule_conflicts_acknowledged(p_booking_id) then raise exception ''booking overlaps a confirmed event; review and acknowledge the current schedule warning first'' using errcode = ''23P01''; end if;';
begin
  current_definition := pg_catalog.pg_get_functiondef('public.confirm_booking(uuid,integer,numeric,text,uuid,date,text,text,uuid,text)'::regprocedure);
  if pg_catalog.strpos(current_definition, old_guard) = 0 then
    raise exception 'The hosted confirm_booking overlap guard differs from migration 012; stop for manual review';
  end if;
  execute pg_catalog.replace(current_definition, old_guard, new_guard);
end;
$$;

create table public.customer_documents (
  id uuid primary key default gen_random_uuid(),
  document_type text not null check (document_type in ('quotation','confirmation','receipt')),
  document_number text not null unique check (document_number ~ '^SLA-(QTN|BCF|RCP)-[0-9]{6,}$'),
  revision integer not null default 1 check (revision > 0),
  customer_id uuid not null references public.customers(id) on delete restrict,
  booking_id uuid references public.bookings(id) on delete restrict,
  transaction_id uuid references public.money_movements(id) on delete restrict,
  request_key uuid not null,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  customer_snapshot jsonb not null check (jsonb_typeof(customer_snapshot) = 'object'),
  business_snapshot jsonb not null check (jsonb_typeof(business_snapshot) = 'object'),
  data_snapshot jsonb not null check (jsonb_typeof(data_snapshot) = 'object'),
  bucket_id text not null default 'sla-private-documents' check (bucket_id = 'sla-private-documents'),
  object_path text not null unique,
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[0-9a-f]{64}$'),
  byte_size bigint check (byte_size is null or byte_size between 1 and 20971520),
  status text not null default 'pending' check (status in ('pending','ready')),
  generated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  unique (generated_by, request_key),
  check ((document_type = 'receipt' and transaction_id is not null and booking_id is not null)
      or (document_type = 'quotation' and transaction_id is null and booking_id is not null)
      or (document_type = 'confirmation' and transaction_id is null and booking_id is not null)),
  check ((status = 'pending' and ready_at is null) or (status = 'ready' and ready_at is not null and content_sha256 is not null and byte_size is not null))
);
create unique index customer_documents_one_receipt_per_transaction_uq
  on public.customer_documents(transaction_id) where document_type = 'receipt';
create index customer_documents_type_date_idx on public.customer_documents(document_type, created_at desc);
create index customer_documents_booking_idx on public.customer_documents(booking_id, created_at desc);
alter table public.customer_documents enable row level security;
revoke all on public.customer_documents from public, anon, authenticated;
grant select on public.customer_documents to authenticated;
create policy owner_read_customer_documents on public.customer_documents for select to authenticated
  using ((select private.active_owner()));

create function private.reject_customer_document_mutation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'issued customer documents cannot be deleted' using errcode = '55000'; end if;
  if old.status <> 'pending' or new.status <> 'ready'
    or (to_jsonb(new) - array['status','content_sha256','byte_size','ready_at']) <> (to_jsonb(old) - array['status','content_sha256','byte_size','ready_at']) then
    raise exception 'issued customer document snapshots are immutable' using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function private.reject_customer_document_mutation() from public, anon, authenticated;
create trigger customer_documents_immutable before update or delete on public.customer_documents
  for each row execute function private.reject_customer_document_mutation();

create function public.begin_customer_document_issue(
  p_document_type text, p_customer_id uuid, p_booking_id uuid, p_transaction_id uuid,
  p_request_key uuid, p_request_hash text, p_customer_snapshot jsonb, p_data_snapshot jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); existing_row public.customer_documents%rowtype; booking_status_value text; movement_booking_id uuid; actual_customer_id uuid;
  prefix text; number_value text; document_uuid uuid; business_value jsonb; next_revision integer;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_document_type not in ('quotation','confirmation','receipt') or p_request_key is null
    or p_request_hash !~ '^[0-9a-f]{64}$' or jsonb_typeof(p_customer_snapshot) <> 'object' or jsonb_typeof(p_data_snapshot) <> 'object' then
    raise exception 'invalid customer document request' using errcode = '22023';
  end if;
  select * into existing_row from public.customer_documents where generated_by = actor and request_key = p_request_key;
  if found then
    if existing_row.request_hash <> p_request_hash then raise exception 'document retry payload does not match the original request' using errcode = '23505'; end if;
    return jsonb_build_object('id',existing_row.id,'document_number',existing_row.document_number,'object_path',existing_row.object_path,'status',existing_row.status,
      'customer_snapshot',existing_row.customer_snapshot,'business_snapshot',existing_row.business_snapshot,'data_snapshot',existing_row.data_snapshot);
  end if;
  if p_document_type = 'receipt' then
    select movement.booking_id, booking.customer_id into movement_booking_id, actual_customer_id
    from public.money_movements movement join public.bookings booking on booking.id = movement.booking_id
    where movement.id = p_transaction_id and movement.movement_type in ('customer_advance','customer_payment','refund');
    if not found or movement_booking_id is distinct from p_booking_id or actual_customer_id is distinct from p_customer_id then
      raise exception 'receipt source is not a posted customer transaction for this booking' using errcode = '22023';
    end if;
    select * into existing_row from public.customer_documents where transaction_id = p_transaction_id and document_type = 'receipt';
    if found then return jsonb_build_object('id',existing_row.id,'document_number',existing_row.document_number,'object_path',existing_row.object_path,'status',existing_row.status,
      'customer_snapshot',existing_row.customer_snapshot,'business_snapshot',existing_row.business_snapshot,'data_snapshot',existing_row.data_snapshot); end if;
    prefix := 'SLA-RCP-';
  else
    select booking.booking_status, booking.customer_id into booking_status_value, actual_customer_id
    from public.bookings booking where booking.id = p_booking_id;
    if not found or actual_customer_id is distinct from p_customer_id
      or not exists(select 1 from public.booking_sessions session where session.booking_id = p_booking_id) then
      raise exception 'document source booking or customer is unavailable' using errcode = '22023';
    end if;
    if p_document_type = 'quotation' and exists(select 1 from public.bookings booking where booking.id=p_booking_id and booking.pricing_snapshot->>'status'='incomplete_draft') then
      raise exception 'quotation requires complete session and pricing information' using errcode = '22023';
    end if;
    if p_document_type = 'confirmation' and booking_status_value not in ('confirmed','in_progress','completed') then
      raise exception 'booking confirmation document requires an eligible confirmed booking' using errcode = '22023';
    end if;
    prefix := case when p_document_type = 'quotation' then 'SLA-QTN-' else 'SLA-BCF-' end;
  end if;
  select jsonb_build_object('business_name', business_name, 'owner_name', owner_name, 'phone_primary', phone_primary,
    'phone_secondary', phone_secondary, 'website', website, 'tagline', tagline, 'logo_object_path', logo_object_path,
    'timezone', timezone, 'currency', currency, 'quotation_valid_days', quotation_valid_days, 'customer_terms', customer_terms)
    into business_value from public.business_settings where singleton;
  if business_value is null then raise exception 'business document settings are unavailable' using errcode = '55000'; end if;
  if p_document_type = 'confirmation' then
    select coalesce(max(revision),0)+1 into next_revision from public.customer_documents where booking_id = p_booking_id and document_type = 'confirmation';
  else next_revision := 1; end if;
  document_uuid := gen_random_uuid();
  number_value := prefix || lpad(nextval('private.customer_document_number_sequence')::text,6,'0');
  insert into public.customer_documents(id,document_type,document_number,revision,customer_id,booking_id,transaction_id,
    request_key,request_hash,customer_snapshot,business_snapshot,data_snapshot,object_path,generated_by)
  values(document_uuid,p_document_type,number_value,next_revision,p_customer_id,p_booking_id,p_transaction_id,
    p_request_key,p_request_hash,p_customer_snapshot,business_value,p_data_snapshot,actor::text||'/'||document_uuid::text||'.pdf',actor);
  insert into public.audit_logs(actor_id,action,entity_type,entity_id)
    values(actor,'customer_document.issued','customer_document',document_uuid::text);
  return jsonb_build_object('id',document_uuid,'document_number',number_value,'object_path',actor::text||'/'||document_uuid::text||'.pdf','status','pending',
    'customer_snapshot',p_customer_snapshot,'business_snapshot',business_value,'data_snapshot',p_data_snapshot);
end;
$$;
revoke all on function public.begin_customer_document_issue(text,uuid,uuid,uuid,uuid,text,jsonb,jsonb) from public, anon;
grant execute on function public.begin_customer_document_issue(text,uuid,uuid,uuid,uuid,text,jsonb,jsonb) to authenticated;

create function public.finalize_customer_document_issue(p_document_id uuid, p_sha256 text, p_byte_size bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare document_row public.customer_documents%rowtype;
begin
  if not private.active_owner() then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_sha256 !~ '^[0-9a-f]{64}$' or p_byte_size < 1 or p_byte_size > 20971520 then
    raise exception 'generated PDF metadata is invalid' using errcode = '22023';
  end if;
  select * into document_row from public.customer_documents where id = p_document_id and generated_by = auth.uid() for update;
  if not found then raise exception 'document is unavailable' using errcode = '42501'; end if;
  if document_row.status = 'ready' then return jsonb_build_object('id',document_row.id,'status','ready'); end if;
  if not exists(select 1 from storage.objects object where object.bucket_id = document_row.bucket_id and object.name = document_row.object_path) then
    raise exception 'private PDF upload is not present' using errcode = '55000';
  end if;
  update public.customer_documents set status='ready', content_sha256=p_sha256, byte_size=p_byte_size, ready_at=now() where id=p_document_id;
  return jsonb_build_object('id',p_document_id,'status','ready');
end;
$$;
revoke all on function public.finalize_customer_document_issue(uuid,text,bigint) from public, anon;
grant execute on function public.finalize_customer_document_issue(uuid,text,bigint) to authenticated;

do $$
begin
  if exists(select 1 from storage.buckets where id='sla-private-documents' and public) then
    raise exception 'sla-private-documents exists as a public bucket; stop for manual storage review';
  end if;
  insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
    values('sla-private-documents','sla-private-documents',false,20971520,array['application/pdf'])
    on conflict(id) do nothing;
end;
$$;
create policy sla_private_documents_owner_read on storage.objects for select to authenticated
  using(bucket_id='sla-private-documents' and (select private.active_owner()) and (storage.foldername(name))[1]=(auth.uid())::text);
create policy sla_private_documents_owner_insert on storage.objects for insert to authenticated
  with check(bucket_id='sla-private-documents' and (select private.active_owner()) and (storage.foldername(name))[1]=(auth.uid())::text);
create policy sla_private_documents_owner_update_pending on storage.objects for update to authenticated
  using(bucket_id='sla-private-documents' and (select private.active_owner()) and (storage.foldername(name))[1]=(auth.uid())::text
    and exists(select 1 from public.customer_documents document where document.object_path=name and document.generated_by=auth.uid() and document.status='pending'))
  with check(bucket_id='sla-private-documents' and (select private.active_owner()) and (storage.foldername(name))[1]=(auth.uid())::text
    and exists(select 1 from public.customer_documents document where document.object_path=name and document.generated_by=auth.uid() and document.status='pending'));

insert into public.app_schema_versions(version) values ('20261227001600');
notify pgrst, 'reload schema';
commit;
