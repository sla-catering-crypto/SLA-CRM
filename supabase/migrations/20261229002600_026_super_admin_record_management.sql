begin;

do $$
begin
  if not exists(select 1 from public.app_schema_versions where version='20261227001800')
    or not exists(select 1 from public.app_schema_versions where version='20261227002100')
    or not exists(select 1 from public.app_schema_versions where version='20261227001500')
    or not exists(select 1 from public.app_schema_versions where version='20261226001400')
    or not exists(select 1 from public.app_schema_versions where version='20261227001600')
    or not exists(select 1 from public.app_schema_versions where version='20261227001700') then
    raise exception 'Phase 4 staff, Phase 5 finance, Phase 7 documents, Phase 8 budgets, Phase 9 permissions, and Phase 10 recovery must be installed first';
  end if;
  if exists(select 1 from public.app_schema_versions where version='20261229002600')
    or to_regclass('public.record_lifecycle') is not null then
    raise exception 'Phase 12.4 objects already exist; run verify_phase12_4.sql instead of reinstalling';
  end if;
  if to_regprocedure('private.active_owner(boolean)') is null
    or to_regprocedure('public.has_permission(text)') is null
    or to_regprocedure('public.claim_mutation_request(uuid,text,text)') is null then
    raise exception 'Phase 12.4 security or idempotency prerequisites are missing';
  end if;
end;
$$;

alter table public.customers
  add column archived_by uuid references public.profiles(id) on delete restrict,
  add column archive_reason text not null default '' check(length(archive_reason)<=500);

insert into public.app_permissions(code,module,label,owner_only) values
  ('records.archive','records','Archive business records',true),
  ('records.remove','records','Move records to the Recycle Bin',true),
  ('records.restore','records','Restore records from the Recycle Bin',true),
  ('records.permanent_delete','records','Permanently delete eligible records',true),
  ('records.bulk_archive','records','Archive selected business records',true),
  ('records.bulk_remove','records','Move selected records to the Recycle Bin',true),
  ('attachments.remove','attachments','Remove or archive uploaded attachments',true),
  ('attachments.replace','attachments','Replace uploaded attachments',true),
  ('financial.reverse','finance','Create linked reversals for posted finance records',true)
on conflict(code) do update set module=excluded.module,label=excluded.label,owner_only=true;

insert into public.app_role_permissions(role_code,permission_code)
select 'super_admin',code from public.app_permissions
where code in ('records.archive','records.remove','records.restore','records.permanent_delete',
  'records.bulk_archive','records.bulk_remove','attachments.remove','attachments.replace','financial.reverse')
on conflict do nothing;

create table public.record_lifecycle (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check(entity_type in ('customer','booking','outside_vanta','meal_session','staff_assignment',
    'supplier','expense','purchase_record','bill_attachment','payment_attachment','quotation','customer_document','document',
    'budget_draft','profile')),
  entity_id uuid not null,
  current_state text not null check(current_state in ('archived','recycle_bin','active','permanently_deleted')),
  record_label text not null check(length(record_label) between 1 and 240),
  actor_id uuid not null references public.profiles(id) on delete restrict,
  reason text not null check(length(reason) between 3 and 500),
  dependencies jsonb not null default '{}'::jsonb check(jsonb_typeof(dependencies)='object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(entity_type,entity_id)
);
create index record_lifecycle_state_date_idx on public.record_lifecycle(current_state,updated_at desc);
create index record_lifecycle_type_date_idx on public.record_lifecycle(entity_type,updated_at desc);
alter table public.record_lifecycle enable row level security;
revoke all on public.record_lifecycle from public,anon,authenticated;
grant select on public.record_lifecycle to authenticated;
create policy owner_read_record_lifecycle on public.record_lifecycle for select to authenticated
  using((select private.active_owner(false)));

create function private.reject_audit_log_mutation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  raise exception 'audit history is immutable' using errcode='55000';
end;
$$;
revoke all on function private.reject_audit_log_mutation() from public,anon,authenticated;
create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function private.reject_audit_log_mutation();

create function private.phase12_4_recent_owner_mfa()
returns boolean language sql stable security definer set search_path='' as $$
  select private.active_owner(false)
    and coalesce(auth.jwt()->>'aal','')='aal2'
    and coalesce(nullif(auth.jwt()->>'auth_time','')::bigint,0) >= floor(extract(epoch from now()))::bigint-300
$$;
revoke all on function private.phase12_4_recent_owner_mfa() from public,anon,authenticated;
grant execute on function private.phase12_4_recent_owner_mfa() to authenticated;

create function public.preview_record_lifecycle(p_entity_type text,p_entity_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare label_value text; state_value text; business_state text; dependency_value jsonb:='{}'::jsonb; eligible_value boolean:=false;
  protected_reason text:='This record is retained because it can affect business or financial history.';
begin
  if not private.active_owner(false) then raise exception 'Super Admin access is required' using errcode='42501'; end if;
  if p_entity_id is null then raise exception 'record id is required' using errcode='22023'; end if;

  select l.current_state into state_value from public.record_lifecycle l
    where l.entity_type=p_entity_type and l.entity_id=p_entity_id;
  state_value:=coalesce(state_value,'active');

  if p_entity_type='customer' then
    select c.customer_code||' · '||c.full_name,case when c.archived_at is not null then 'archived' else state_value end
      into label_value,state_value from public.customers c where c.id=p_entity_id;
    if not found then return jsonb_build_object('exists',false,'entity_type',p_entity_type,'entity_id',p_entity_id); end if;
    select jsonb_build_object('bookings',count(distinct b.id),
      'payments',count(distinct m.id) filter(where m.movement_type in ('customer_advance','customer_payment','refund','reversal')),
      'documents',count(distinct d.id),
      'open_bookings',count(distinct b.id) filter(where b.booking_status not in ('cancelled','completed')))
      into dependency_value from public.customers c left join public.bookings b on b.customer_id=c.id
      left join public.money_movements m on m.booking_id=b.id left join public.customer_documents d on d.customer_id=c.id
      where c.id=p_entity_id;
    eligible_value:=coalesce((dependency_value->>'bookings')::integer,0)=0 and coalesce((dependency_value->>'documents')::integer,0)=0;
    if not eligible_value then protected_reason:='Bookings or issued documents depend on this customer. Archive the profile to preserve history.'; end if;
  elsif p_entity_type in ('booking','outside_vanta') then
    select b.booking_code||' · '||b.function_type,b.booking_status into label_value,business_state from public.bookings b
      where b.id=p_entity_id and (p_entity_type<>'outside_vanta' or b.booking_type='outside_vanta');
    if not found then return jsonb_build_object('exists',false,'entity_type',p_entity_type,'entity_id',p_entity_id); end if;
    select jsonb_build_object('payments', (select count(*) from public.money_movements m where m.booking_id=p_entity_id),
      'expenses',(select count(*) from public.expenses e where e.booking_id=p_entity_id),
      'documents',(select count(*) from public.customer_documents d where d.booking_id=p_entity_id),
      'staff_assignments',(select count(*) from public.booking_staff s where s.booking_id=p_entity_id),
      'sessions',(select count(*) from public.booking_sessions s where s.booking_id=p_entity_id),
      'adjustments',(select count(*) from public.booking_adjustments a where a.booking_id=p_entity_id),
      'expense_allocations',(select count(*) from public.expense_booking_allocations a where a.booking_id=p_entity_id)) into dependency_value;
    eligible_value:=business_state='draft' and (dependency_value->>'payments')::integer=0 and (dependency_value->>'expenses')::integer=0
      and (dependency_value->>'documents')::integer=0 and (dependency_value->>'staff_assignments')::integer=0
      and (dependency_value->>'expense_allocations')::integer=0 and (dependency_value->>'adjustments')::integer=0;
    if not eligible_value then protected_reason:='Only unposted draft bookings with no payment, wage, expense, document, adjustment, or allocation dependencies can be permanently deleted.'; end if;
  elsif p_entity_type='meal_session' then
    select s.session_code||' · '||s.session_name,s.session_status into label_value,business_state from public.booking_sessions s where s.id=p_entity_id;
    if not found then return jsonb_build_object('exists',false,'entity_type',p_entity_type,'entity_id',p_entity_id); end if;
    select jsonb_build_object('expense_allocations',(select count(*) from public.expense_allocations a where a.booking_session_id=p_entity_id),
      'staff_assignments',(select count(*) from public.booking_staff_sessions a where a.booking_session_id=p_entity_id),
      'completed',(select count(*) from public.booking_sessions s where s.id=p_entity_id and s.session_status='completed')) into dependency_value;
    eligible_value:=business_state='scheduled' and (dependency_value->>'expense_allocations')::integer=0 and (dependency_value->>'staff_assignments')::integer=0;
    if not eligible_value then protected_reason:='Completed sessions and sessions with expenses or staff assignments are retained.'; end if;
  elsif p_entity_type='staff_assignment' then
    select s.worker_name||' · '||to_char(s.work_date,'YYYY-MM-DD'),s.assignment_status into label_value,business_state from public.booking_staff s where s.id=p_entity_id;
    if not found then return jsonb_build_object('exists',false,'entity_type',p_entity_type,'entity_id',p_entity_id); end if;
    select jsonb_build_object('expenses',(select count(*) from public.expenses e where e.source_type='booking_staff' and e.source_id=p_entity_id),
      'sessions',(select count(*) from public.booking_staff_sessions a where a.staff_assignment_id=p_entity_id)) into dependency_value;
    eligible_value:=business_state='planned' and (dependency_value->>'expenses')::integer=0 and (dependency_value->>'sessions')::integer=0;
    if not eligible_value then protected_reason:='Confirmed or paid staff assignments are retained with their wage history.'; end if;
  elsif p_entity_type='supplier' then
    select s.supplier_code||' · '||s.shop_name,case when s.active then 'active' else 'inactive' end into label_value,business_state from public.suppliers s where s.id=p_entity_id;
    if not found then return jsonb_build_object('exists',false,'entity_type',p_entity_type,'entity_id',p_entity_id); end if;
    select jsonb_build_object('purchases',(select count(*) from public.expenses e where e.supplier_id=p_entity_id),
      'movements',(select count(*) from public.money_movements m where m.supplier_id=p_entity_id)) into dependency_value;
    eligible_value:=(dependency_value->>'purchases')::integer=0 and (dependency_value->>'movements')::integer=0;
    if not eligible_value then protected_reason:='Purchases or settlements reference this supplier. Archive the profile to preserve balances.'; end if;
  elsif p_entity_type in ('expense','purchase_record') then
    select e.expense_code||' · '||coalesce(nullif(e.description,''),e.category),e.status into label_value,business_state from public.expenses e where e.id=p_entity_id;
    if not found then return jsonb_build_object('exists',false,'entity_type',p_entity_type,'entity_id',p_entity_id); end if;
    select jsonb_build_object('movements',(select count(*) from public.money_movements m where m.expense_id=p_entity_id),
      'attachments',(select count(*) from public.expense_attachments a where a.expense_id=p_entity_id),
      'allocations',(select count(*) from public.expense_allocations a where a.expense_id=p_entity_id),
      'booking_allocations',(select count(*) from public.expense_booking_allocation_sets a where a.expense_id=p_entity_id),
      'adjustments',(select count(*) from public.expense_adjustments a where a.expense_id=p_entity_id)) into dependency_value;
    eligible_value:=false;
    protected_reason:='Incurred expenses are financial history and cannot be permanently deleted. Use the linked reversal or correction workflow.';
  elsif p_entity_type='bill_attachment' then
    select a.original_name||' · revision '||a.revision into label_value from public.expense_attachments a where a.id=p_entity_id;
    if not found then return jsonb_build_object('exists',false,'entity_type',p_entity_type,'entity_id',p_entity_id); end if;
    select jsonb_build_object('expense_id',(select a.expense_id from public.expense_attachments a where a.id=p_entity_id),
      'replacement_references',(select count(*) from public.expense_attachments a where a.replaced_attachment_id=p_entity_id),
      'storage_object_retained',true) into dependency_value;
    eligible_value:=false; protected_reason:='Bill evidence stays in private storage and attachment history. Removal only hides it from active bill lists.';
  elsif p_entity_type in ('customer_document','document','quotation') then
    select d.document_number||' · '||d.document_type,d.status into label_value,business_state from public.customer_documents d
      where d.id=p_entity_id and (p_entity_type<>'quotation' or d.document_type='quotation');
    if not found then return jsonb_build_object('exists',false,'entity_type',p_entity_type,'entity_id',p_entity_id); end if;
    dependency_value:=jsonb_build_object('issued_document',true,'storage_object_retained',true);
    eligible_value:=false; protected_reason:='Issued document snapshots and their private objects are immutable and retained.';
  elsif p_entity_type='budget_draft' then
    select to_char(b.budget_year,'FM0000')||'-'||to_char(b.budget_month,'FM00')||' budget',b.status into label_value,business_state from public.monthly_budgets b where b.id=p_entity_id;
    if not found then return jsonb_build_object('exists',false,'entity_type',p_entity_type,'entity_id',p_entity_id); end if;
    select jsonb_build_object('revisions',(select count(*) from public.budget_revisions r where r.budget_id=p_entity_id),
      'alerts',(select count(*) from public.budget_alerts a where a.budget_id=p_entity_id)) into dependency_value;
    eligible_value:=business_state='draft' and (dependency_value->>'revisions')::integer=0 and (dependency_value->>'alerts')::integer=0;
    if not eligible_value then protected_reason:='Approved budgets and budget history are retained.'; end if;
  elsif p_entity_type='profile' then
    select p.display_name,case when p.active then 'active' else 'inactive' end into label_value,state_value from public.profiles p where p.id=p_entity_id;
    if not found then return jsonb_build_object('exists',false,'entity_type',p_entity_type,'entity_id',p_entity_id); end if;
    dependency_value:=jsonb_build_object('profile_retained',true,'auth_user_retained',true);
    eligible_value:=false; protected_reason:='Profile and Auth identity retention use the Super Admin user-deactivation workflow.';
  elsif p_entity_type='payment_attachment' then
    select 'Payment proof · '||m.transaction_code into label_value from public.money_movements m
      where m.id=p_entity_id and (exists(select 1 from public.staff_salary_payment_details d where d.money_movement_id=m.id and d.proof_path<>'')
        or exists(select 1 from public.money_movement_payment_details d where d.money_movement_id=m.id and d.proof_path<>''));
    if not found then return jsonb_build_object('exists',false,'entity_type',p_entity_type,'entity_id',p_entity_id); end if;
    dependency_value:=jsonb_build_object('money_movement_retained',true,'proof_path_retained',true,
      'staff_proof',exists(select 1 from public.staff_salary_payment_details d where d.money_movement_id=p_entity_id and d.proof_path<>''),
      'payment_proof',exists(select 1 from public.money_movement_payment_details d where d.money_movement_id=p_entity_id and d.proof_path<>''));
    eligible_value:=false; protected_reason:='Payment proof is retained with its posted salary movement.';
  else
    raise exception 'record type is not supported by Phase 12.4' using errcode='22023';
  end if;

  state_value:=coalesce(state_value,'active');
  return jsonb_build_object('exists',true,'entity_type',p_entity_type,'entity_id',p_entity_id,'record_label',label_value,
    'current_state',state_value,'business_state',business_state,'dependencies',dependency_value,'permanent_delete_eligible',eligible_value,
    'protected_reason',case when eligible_value then '' else protected_reason end);
end;
$$;
revoke all on function public.preview_record_lifecycle(text,uuid) from public,anon;
grant execute on function public.preview_record_lifecycle(text,uuid) to authenticated;

create function public.manage_record_lifecycle(p_entity_type text,p_entity_id uuid,p_action text,p_reason text,
  p_confirmation text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); preview_value jsonb; previous_state text; next_state text; required_permission text;
  label_value text; operation_value text; existing_result jsonb; attachment_expense uuid; safe_reason text;
begin
  if not private.active_owner(true) then raise exception 'active Super Admin MFA is required' using errcode='42501'; end if;
  if p_action not in ('archive','remove','restore','permanent_delete') then raise exception 'unsupported record action' using errcode='22023'; end if;
  if p_reason is null or length(btrim(p_reason)) not between 3 and 500 then raise exception 'a reason between 3 and 500 characters is required' using errcode='22023'; end if;
  safe_reason:=private.phase9_sanitize_reason(p_reason);
  if length(btrim(safe_reason))<3 then raise exception 'reason is empty after sensitive values were removed' using errcode='22023'; end if;
  if p_request_key is null or p_request_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid record request' using errcode='22023'; end if;
  required_permission:=case p_action when 'archive' then 'records.archive' when 'remove' then 'records.remove'
    when 'restore' then 'records.restore' else 'records.permanent_delete' end;
  if p_entity_type in ('bill_attachment','payment_attachment') and p_action in ('remove','archive') then required_permission:='attachments.remove'; end if;
  if p_entity_type in ('bill_attachment','payment_attachment') and p_action='restore' then required_permission:='attachments.remove'; end if;
  if not public.has_permission(required_permission) then raise exception 'required Super Admin permission is missing' using errcode='42501'; end if;
  if p_action='permanent_delete' and (p_confirmation is distinct from 'DELETE' or not private.phase12_4_recent_owner_mfa()) then
    raise exception 'type DELETE and complete recent Super Admin MFA before permanent deletion' using errcode='42501';
  end if;
  operation_value:='record_lifecycle_'||p_action;
  if not public.claim_mutation_request(p_request_key,operation_value,p_request_hash) then
    select result into existing_result from public.mutation_requests where actor_id=actor and operation=operation_value and request_key=p_request_key;
    if existing_result is null then raise exception 'duplicate record result is unavailable' using errcode='23505'; end if;
    return existing_result;
  end if;

  if p_entity_type='meal_session' then execute 'select 1 from public.booking_sessions where id=$1 for update' using p_entity_id;
  elsif p_entity_type='staff_assignment' then execute 'select 1 from public.booking_staff where id=$1 for update' using p_entity_id;
  elsif p_entity_type='supplier' then execute 'select 1 from public.suppliers where id=$1 for update' using p_entity_id;
  elsif p_entity_type in ('expense','purchase_record') then execute 'select 1 from public.expenses where id=$1 for update' using p_entity_id;
  elsif p_entity_type='bill_attachment' then execute 'select 1 from public.expense_attachments where id=$1 for update' using p_entity_id;
  elsif p_entity_type in ('customer_document','document','quotation') then execute 'select 1 from public.customer_documents where id=$1 for update' using p_entity_id;
  elsif p_entity_type='budget_draft' then execute 'select 1 from public.monthly_budgets where id=$1 for update' using p_entity_id;
  elsif p_entity_type='profile' then execute 'select 1 from public.profiles where id=$1 for update' using p_entity_id;
  elsif p_entity_type='payment_attachment' then
    execute 'select 1 from public.staff_salary_payment_details where money_movement_id=$1 for update' using p_entity_id;
    execute 'select 1 from public.money_movement_payment_details where money_movement_id=$1 for update' using p_entity_id;
  else execute 'select 1 from public.bookings where id=$1 for update' using p_entity_id;
  end if;

  preview_value:=public.preview_record_lifecycle(p_entity_type,p_entity_id);
  if coalesce((preview_value->>'exists')::boolean,false) is false then raise exception 'record does not exist or is outside the selected type' using errcode='P0002'; end if;
  label_value:=preview_value->>'record_label';
  select current_state into previous_state from public.record_lifecycle where entity_type=p_entity_type and entity_id=p_entity_id for update;
  if p_entity_type='customer' and exists(select 1 from public.customers where id=p_entity_id and archived_at is not null) then previous_state:='archived'; end if;
  previous_state:=coalesce(previous_state,'active');
  if p_action='archive' then
    if previous_state<>'active' then raise exception 'only active records can be archived' using errcode='40001'; end if;
    next_state:='archived';
  elsif p_action='remove' then
    if previous_state in ('recycle_bin','permanently_deleted') then raise exception 'record is already in the Recycle Bin or permanently deleted' using errcode='40001'; end if;
    next_state:='recycle_bin';
  elsif p_action='restore' then
    if previous_state not in ('archived','recycle_bin') then raise exception 'record is not archived or in the Recycle Bin' using errcode='40001'; end if;
    next_state:='active';
  else
    if previous_state not in ('archived','recycle_bin') then raise exception 'move a record to the Recycle Bin before permanent deletion' using errcode='40001'; end if;
    if coalesce((preview_value->>'permanent_delete_eligible')::boolean,false) is not true then
      raise exception '%',coalesce(preview_value->>'protected_reason','record has dependencies and cannot be permanently deleted') using errcode='55000';
    end if;
    next_state:='permanently_deleted';
  end if;

  if p_action='archive' and p_entity_type='customer' and coalesce((preview_value->'dependencies'->>'open_bookings')::integer,0)>0 then
    raise exception 'customer has active bookings; complete or cancel them before archiving' using errcode='23503';
  end if;
  if p_action='archive' and p_entity_type in ('booking','outside_vanta') and preview_value->>'business_state' not in ('completed','cancelled') then
    raise exception 'only completed or cancelled bookings can be archived; use the cancellation workflow for active bookings' using errcode='55000';
  end if;
  if p_action='archive' and p_entity_type='meal_session' and preview_value->>'business_state' not in ('completed','cancelled') then
    raise exception 'only completed or cancelled meal sessions can be archived' using errcode='55000';
  end if;
  if p_entity_type='budget_draft' and p_action in ('archive','remove') and preview_value->>'business_state'<>'draft' then
    raise exception 'only draft budgets can be archived or moved to the Recycle Bin' using errcode='55000';
  end if;
  if p_action='remove' and p_entity_type in ('booking','outside_vanta') and preview_value->>'business_state' not in ('draft','completed','cancelled') then
    raise exception 'confirm or cancel the active booking before moving it to the Recycle Bin' using errcode='55000';
  end if;

  if p_entity_type='customer' and p_action in ('archive','remove') then
    update public.customers set archived_at=now(),archived_by=actor,archive_reason=left(safe_reason,500),updated_at=now(),revision=revision+1 where id=p_entity_id;
  elsif p_entity_type='customer' and p_action='restore' then
    update public.customers set archived_at=null,archived_by=null,archive_reason='',updated_at=now(),revision=revision+1 where id=p_entity_id;
  elsif p_entity_type='bill_attachment' then
    select expense_id into attachment_expense from public.expense_attachments where id=p_entity_id;
    perform 1 from public.expenses where id=attachment_expense for update;
  elsif p_action='permanent_delete' then
    if p_entity_type='customer' then delete from public.customers where id=p_entity_id;
    elsif p_entity_type in ('booking','outside_vanta') then
      delete from public.booking_status_history where booking_id=p_entity_id;
      delete from public.booking_menu_items where booking_session_id in(select id from public.booking_sessions where booking_id=p_entity_id);
      delete from public.booking_staff_sessions where booking_id=p_entity_id;
      delete from public.booking_staff where booking_id=p_entity_id;
      delete from public.booking_sessions where booking_id=p_entity_id;
      delete from public.bookings where id=p_entity_id;
    elsif p_entity_type='meal_session' then
      delete from public.booking_menu_items where booking_session_id=p_entity_id;
      delete from public.booking_sessions where id=p_entity_id;
    elsif p_entity_type='staff_assignment' then delete from public.booking_staff where id=p_entity_id;
    elsif p_entity_type='supplier' then delete from public.suppliers where id=p_entity_id;
    elsif p_entity_type='budget_draft' then
      delete from public.budget_allocations where budget_id=p_entity_id;
      delete from public.monthly_budgets where id=p_entity_id;
    else raise exception 'this record class is retained and cannot be permanently deleted' using errcode='55000';
    end if;
  end if;

  insert into public.record_lifecycle(entity_type,entity_id,current_state,record_label,actor_id,reason,dependencies,updated_at)
    values(p_entity_type,p_entity_id,next_state,left(label_value,240),actor,left(safe_reason,500),coalesce(preview_value->'dependencies','{}'::jsonb),now())
    on conflict(entity_type,entity_id) do update set current_state=excluded.current_state,record_label=excluded.record_label,
      actor_id=excluded.actor_id,reason=excluded.reason,dependencies=excluded.dependencies,updated_at=excluded.updated_at;
  if attachment_expense is not null and p_action in ('archive','remove') and not exists(
    select 1 from public.expense_attachments a where a.expense_id=attachment_expense and not private.record_lifecycle_hidden('bill_attachment',a.id)
      and a.id<>p_entity_id
  ) then
    update public.expenses set bill_missing_reason='Bill attachment removed from the active list: '||left(safe_reason,400),revision=revision+1,updated_by=actor,updated_at=now()
      where id=attachment_expense;
  elsif attachment_expense is not null and p_action='restore' then
    update public.expenses set bill_missing_reason='',revision=revision+1,updated_by=actor,updated_at=now()
      where id=attachment_expense and bill_missing_reason like 'Bill attachment removed from the active list:%';
  end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(actor,'record.'||p_action,p_entity_type,p_entity_id::text,jsonb_build_object('reason',left(safe_reason,500),
      'previous_state',previous_state,'current_state',next_state,'dependencies',coalesce(preview_value->'dependencies','{}'::jsonb),
      'permanent_delete_eligible',coalesce((preview_value->>'permanent_delete_eligible')::boolean,false)));
  existing_result:=jsonb_build_object('entity_type',p_entity_type,'entity_id',p_entity_id,'record_label',label_value,
    'previous_state',previous_state,'current_state',next_state,'dependencies',preview_value->'dependencies');
  update public.mutation_requests set result=existing_result where actor_id=actor and operation=operation_value and request_key=p_request_key;
  return existing_result;
end;
$$;
revoke all on function public.manage_record_lifecycle(text,uuid,text,text,text,uuid,text) from public,anon;
grant execute on function public.manage_record_lifecycle(text,uuid,text,text,text,uuid,text) to authenticated;

create function public.preview_record_lifecycle_batch(p_entity_type text,p_entity_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare record_id uuid; result_value jsonb:='[]'::jsonb;
begin
  if not private.active_owner(false) then raise exception 'Super Admin access is required' using errcode='42501'; end if;
  if coalesce(array_length(p_entity_ids,1),0) not between 1 and 100 then raise exception 'select between one and 100 records' using errcode='22023'; end if;
  foreach record_id in array p_entity_ids loop
    result_value:=result_value||jsonb_build_array(public.preview_record_lifecycle(p_entity_type,record_id));
  end loop;
  return result_value;
end;
$$;
revoke all on function public.preview_record_lifecycle_batch(text,uuid[]) from public,anon;
grant execute on function public.preview_record_lifecycle_batch(text,uuid[]) to authenticated;

create function public.manage_record_lifecycle_batch(p_entity_type text,p_entity_ids uuid[],p_action text,p_reason text,
  p_confirmation text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare record_id uuid; result_value jsonb:='[]'::jsonb; entry jsonb; actor uuid:=auth.uid(); operation_value text:='record_lifecycle_batch_'||p_action;
begin
  if not private.active_owner(true) then raise exception 'active Super Admin MFA is required' using errcode='42501'; end if;
  if coalesce(array_length(p_entity_ids,1),0) not between 1 and 100 or cardinality(p_entity_ids)<>cardinality(array(select distinct unnest(p_entity_ids))) then
    raise exception 'select between one and 100 unique records' using errcode='22023';
  end if;
  if p_action not in ('archive','remove','restore','permanent_delete') then raise exception 'unsupported bulk action' using errcode='22023'; end if;
  if p_reason is null or length(btrim(p_reason)) not between 3 and 500 then raise exception 'a reason is required' using errcode='22023'; end if;
  if not private.phase12_4_recent_owner_mfa() then raise exception 'recent Super Admin MFA is required for bulk record actions' using errcode='42501'; end if;
  if p_action='permanent_delete' and p_confirmation is distinct from 'DELETE' then
    raise exception 'type DELETE before permanent bulk deletion' using errcode='42501';
  end if;
  if p_action='archive' and not public.has_permission('records.bulk_archive') then raise exception 'bulk archive permission is missing' using errcode='42501'; end if;
  if p_action='remove' and not public.has_permission('records.bulk_remove') then raise exception 'bulk removal permission is missing' using errcode='42501'; end if;
  if p_action='restore' and not public.has_permission('records.restore') then raise exception 'restore permission is missing' using errcode='42501'; end if;
  if p_action='permanent_delete' and not public.has_permission('records.permanent_delete') then raise exception 'permanent delete permission is missing' using errcode='42501'; end if;
  if not public.claim_mutation_request(p_request_key,operation_value,p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation=operation_value and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate bulk result is unavailable' using errcode='23505'; end if;
    return result_value;
  end if;
  foreach record_id in array p_entity_ids loop
    entry:=public.manage_record_lifecycle(p_entity_type,record_id,p_action,p_reason,p_confirmation,gen_random_uuid(),p_request_hash);
    result_value:=result_value||jsonb_build_array(entry);
  end loop;
  insert into public.audit_logs(actor_id,action,entity_type,details)
    values(actor,'record.bulk_'||p_action,p_entity_type,jsonb_build_object('selected_count',cardinality(p_entity_ids),'reason',left(private.phase9_sanitize_reason(p_reason),500)));
  update public.mutation_requests set result=result_value where actor_id=actor and operation=operation_value and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.manage_record_lifecycle_batch(text,uuid[],text,text,text,uuid,text) from public,anon;
grant execute on function public.manage_record_lifecycle_batch(text,uuid[],text,text,text,uuid,text) to authenticated;

create function public.get_record_lifecycle(p_entity_type text default null,p_query text default null,p_from date default null,
  p_to date default null,p_limit integer default 500)
returns table(entity_type text,entity_id uuid,current_state text,record_label text,removed_at timestamptz,
  removed_by text,reason text,dependencies jsonb,permanent_delete_eligible boolean,protected_reason text)
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.active_owner(false) then raise exception 'Super Admin access is required' using errcode='42501'; end if;
  if p_limit not between 1 and 1000 then raise exception 'invalid Recycle Bin page size' using errcode='22023'; end if;
  return query
    select l.entity_type,l.entity_id,l.current_state,l.record_label,l.updated_at,coalesce(p.display_name,'Super Admin'),l.reason,l.dependencies,
      coalesce((preview.info->>'permanent_delete_eligible')::boolean,false),coalesce(preview.info->>'protected_reason','')
    from public.record_lifecycle l left join public.profiles p on p.id=l.actor_id
    cross join lateral(select public.preview_record_lifecycle(l.entity_type,l.entity_id) as info) preview
    where l.current_state in ('archived','recycle_bin') and (p_entity_type is null or l.entity_type=p_entity_type)
      and (p_query is null or l.record_label ilike '%'||left(p_query,120)||'%')
      and (p_from is null or l.updated_at::date>=p_from) and (p_to is null or l.updated_at::date<=p_to)
    union all
    select 'customer',c.id,'archived',c.customer_code||' · '||c.full_name,c.archived_at,
      coalesce(p.display_name,'Super Admin'),coalesce(nullif(c.archive_reason,''),'Archived before Phase 12.4'),
      jsonb_build_object('bookings',(select count(*) from public.bookings b where b.customer_id=c.id),
        'payments',(select count(*) from public.money_movements m join public.bookings b on b.id=m.booking_id where b.customer_id=c.id),
        'documents',(select count(*) from public.customer_documents d where d.customer_id=c.id)),
      coalesce((preview.info->>'permanent_delete_eligible')::boolean,false),coalesce(preview.info->>'protected_reason','')
    from public.customers c left join public.profiles p on p.id=c.archived_by
    cross join lateral(select public.preview_record_lifecycle('customer',c.id) as info) preview
    where c.archived_at is not null and not exists(select 1 from public.record_lifecycle l where l.entity_type='customer' and l.entity_id=c.id)
      and (p_entity_type is null or p_entity_type='customer') and (p_query is null or (c.customer_code||' '||c.full_name) ilike '%'||left(p_query,120)||'%')
      and (p_from is null or c.archived_at::date>=p_from) and (p_to is null or c.archived_at::date<=p_to)
    order by removed_at desc limit p_limit;
end;
$$;
revoke all on function public.get_record_lifecycle(text,text,date,date,integer) from public,anon;
grant execute on function public.get_record_lifecycle(text,text,date,date,integer) to authenticated;

insert into public.record_lifecycle(entity_type,entity_id,current_state,record_label,actor_id,reason,dependencies,created_at,updated_at)
select 'customer',c.id,'archived',left(c.customer_code||' · '||c.full_name,240),coalesce(c.archived_by,
  (select a.actor_id from public.audit_logs a where a.entity_type='customer' and a.entity_id=c.id::text and a.action='customer.archived' order by a.occurred_at desc limit 1),c.created_by),
  coalesce(nullif(c.archive_reason,''),'Archived before Phase 12.4'),jsonb_build_object('bookings',(select count(*) from public.bookings b where b.customer_id=c.id)),
  coalesce(c.archived_at,now()),coalesce(c.archived_at,now()) from public.customers c where c.archived_at is not null
on conflict(entity_type,entity_id) do nothing;

create function private.audit_expense_attachment_replacement()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.replaced_attachment_id is not null then
    insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
      values(new.uploaded_by,'expense_attachment.replaced','expense_attachment',new.id::text,
        jsonb_build_object('expense_id',new.expense_id,'replaced_attachment_id',new.replaced_attachment_id,
          'new_revision',new.revision,'old_and_new_objects_retained',true));
  end if;
  return new;
end;
$$;
revoke all on function private.audit_expense_attachment_replacement() from public,anon,authenticated;
create trigger expense_attachment_replacement_audit after insert on public.expense_attachments
  for each row execute function private.audit_expense_attachment_replacement();

create or replace function public.register_expense_attachment(p_expense_id uuid,p_object_path text,p_original_name text,p_mime_type text,
  p_byte_size bigint,p_sha256 text,p_replaces uuid,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); attachment_uuid uuid; next_revision integer; result_value jsonb;
begin
  if not private.active_owner(true) then raise exception 'not authorized' using errcode='42501'; end if;
  if p_replaces is not null and not public.has_permission('attachments.replace') then raise exception 'attachment replacement permission is required' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_expense_id is null or p_object_path is null or split_part(p_object_path,'/',1)<>actor::text or split_part(p_object_path,'/',2)<>p_expense_id::text
    or p_mime_type not in ('image/jpeg','image/png','image/webp','application/pdf') or p_byte_size not between 1 and 10485760
    or p_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'expense attachment metadata is invalid' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'register_expense_attachment',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='register_expense_attachment' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate attachment result missing' using errcode='23505'; end if; return result_value;
  end if;
  perform 1 from public.expenses where id=p_expense_id and status='incurred' for update;
  if not found then raise exception 'expense was not found' using errcode='P0002'; end if;
  if private.record_lifecycle_hidden('expense',p_expense_id) or private.record_lifecycle_hidden('purchase_record',p_expense_id) then
    raise exception 'restore the expense before adding or replacing bill evidence' using errcode='55000';
  end if;
  if p_replaces is null and (select count(*) from public.expense_attachments where expense_id=p_expense_id and not private.record_lifecycle_hidden('bill_attachment',id))>=5 then
    raise exception 'an expense can have at most five active bill files' using errcode='22023';
  end if;
  if not exists(select 1 from storage.objects where bucket_id='sla-private-bills' and name=p_object_path) then raise exception 'uploaded private object was not found for this owner' using errcode='42501'; end if;
  select coalesce(max(revision),0)+1 into next_revision from public.expense_attachments where expense_id=p_expense_id;
  if p_replaces is not null and not exists(select 1 from public.expense_attachments where id=p_replaces and expense_id=p_expense_id
      and not private.record_lifecycle_hidden('bill_attachment',id)) then raise exception 'active replacement attachment does not belong to this expense' using errcode='42501'; end if;
  insert into public.expense_attachments(expense_id,object_path,original_name,mime_type,byte_size,content_sha256,revision,replaced_attachment_id,uploaded_by)
  values(p_expense_id,p_object_path,left(p_original_name,255),p_mime_type,p_byte_size,p_sha256,next_revision,p_replaces,actor) returning id into attachment_uuid;
  update public.expenses set bill_missing_reason='',revision=revision+1,updated_by=actor,updated_at=now() where id=p_expense_id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'expense.bill_attached','expense_attachment',attachment_uuid::text,
    jsonb_build_object('expense_id',p_expense_id,'revision',next_revision,'mime_type',p_mime_type,'byte_size',p_byte_size,'replaces_attachment_id',p_replaces));
  result_value:=jsonb_build_object('attachment_id',attachment_uuid,'revision',next_revision);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='register_expense_attachment' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text) from public,anon;
grant execute on function public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text) to authenticated;

create or replace function public.reverse_finance_movement(p_movement_id uuid,p_transaction_date date,p_reason text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); original_row public.money_movements%rowtype; reverse_uuid uuid; result_value jsonb; pair_row public.money_movements%rowtype; pair_reverse_uuid uuid;
begin
  if not private.active_owner(true) or not public.has_permission('financial.reverse') then raise exception 'Super Admin financial reversal permission is required' using errcode='42501'; end if;
  if not private.phase5_transactions_enabled() then raise exception 'Phase 5 financial posting is locked until hosted Phase 3.14 and Phase 4 acceptance passes' using errcode='55000'; end if;
  if p_transaction_date is null or length(btrim(coalesce(p_reason,'')))<3 then raise exception 'a reversal date and reason are required' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'reverse_finance_movement',p_request_hash) then
    select result into result_value from public.mutation_requests where actor_id=actor and operation='reverse_finance_movement' and request_key=p_request_key;
    if result_value is null then raise exception 'duplicate reversal result missing' using errcode='23505'; end if; return result_value;
  end if;
  select * into original_row from public.money_movements where id=p_movement_id and movement_type<>'reversal' for update;
  if not found then raise exception 'movement was not found' using errcode='P0002'; end if;
  if original_row.movement_type='opening_balance' then raise exception 'use the opening balance correction workflow to reverse an opening balance' using errcode='55000'; end if;
  if original_row.movement_type='staff_salary_payment' then raise exception 'use the staff payment reversal workflow' using errcode='55000'; end if;
  if exists(select 1 from public.money_movements where movement_type='reversal' and original_transaction_id=original_row.id) then raise exception 'movement was already reversed' using errcode='23505'; end if;
  insert into public.money_movements(booking_id,account_id,movement_type,amount,payment_method,transaction_date,reference_number,notes,original_transaction_id,idempotency_key,created_by,expense_id,supplier_id,transfer_group_id)
  values(original_row.booking_id,original_row.account_id,'reversal',original_row.amount,original_row.payment_method,p_transaction_date,'','Reversal: '||btrim(p_reason),original_row.id,p_request_key,actor,original_row.expense_id,original_row.supplier_id,original_row.transfer_group_id) returning id into reverse_uuid;
  if original_row.movement_type in ('internal_transfer_in','internal_transfer_out') then
    select * into pair_row from public.money_movements where transfer_group_id=original_row.transfer_group_id and id<>original_row.id and movement_type<>'reversal' for update;
    if not found or exists(select 1 from public.money_movements where movement_type='reversal' and original_transaction_id=pair_row.id) then raise exception 'paired transfer cannot be safely reversed' using errcode='55000'; end if;
    insert into public.money_movements(booking_id,account_id,movement_type,amount,payment_method,transaction_date,reference_number,notes,original_transaction_id,idempotency_key,created_by,transfer_group_id)
    values(pair_row.booking_id,pair_row.account_id,'reversal',pair_row.amount,pair_row.payment_method,p_transaction_date,'','Paired transfer reversal: '||btrim(p_reason),pair_row.id,gen_random_uuid(),actor,pair_row.transfer_group_id) returning id into pair_reverse_uuid;
  end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(actor,'finance.movement_reversed','money_movement',reverse_uuid::text,
    jsonb_build_object('original_movement_id',original_row.id,'paired_reversal_id',pair_reverse_uuid,'reason',btrim(p_reason)));
  result_value:=jsonb_build_object('reversal_id',reverse_uuid,'paired_reversal_id',pair_reverse_uuid,'original_movement_id',original_row.id);
  update public.mutation_requests set result=result_value where actor_id=actor and operation='reverse_finance_movement' and request_key=p_request_key;
  return result_value;
end;
$$;
revoke all on function public.reverse_finance_movement(uuid,date,text,uuid,text) from public,anon;
grant execute on function public.reverse_finance_movement(uuid,date,text,uuid,text) to authenticated;

create or replace function public.reverse_account_opening_balance(
  p_movement_id uuid,p_reversal_date date,p_reason text,p_request_key uuid,p_request_hash text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); original public.money_movements%rowtype; existing_result jsonb; reversal_id uuid;
begin
  if not private.active_owner(true) or not public.has_permission('financial.reverse') then
    raise exception 'Super Admin financial reversal permission is required' using errcode='42501';
  end if;
  if p_reversal_date is null or length(btrim(coalesce(p_reason,''))) not between 1 and 1000 then
    raise exception 'reversal date and reason are required' using errcode='22023';
  end if;
  if not public.claim_mutation_request(p_request_key,'reverse_account_opening_balance',p_request_hash) then
    select result into existing_result from public.mutation_requests
      where actor_id=actor and operation='reverse_account_opening_balance' and request_key=p_request_key;
    if existing_result is null then raise exception 'duplicate account reversal result missing' using errcode='23505'; end if;
    return existing_result;
  end if;
  select * into original from public.money_movements
    where id=p_movement_id and movement_type='opening_balance' and booking_id is null for update;
  if not found then raise exception 'opening balance movement was not found' using errcode='22023'; end if;
  if exists(select 1 from public.money_movements where original_transaction_id=p_movement_id and movement_type='reversal') then
    raise exception 'opening balance was already reversed' using errcode='23505';
  end if;
  insert into public.money_movements(booking_id,account_id,movement_type,amount,payment_method,transaction_date,
    reference_number,notes,original_transaction_id,idempotency_key,created_by)
  values(null,original.account_id,'reversal',original.amount,'other',p_reversal_date,'',btrim(p_reason),original.id,p_request_key,actor)
  returning id into reversal_id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(actor,'account.opening_balance_reversed','money_movement',original.id::text,
      pg_catalog.jsonb_build_object('reversal_id',reversal_id,'reason',btrim(p_reason)));
  existing_result:=pg_catalog.jsonb_build_object('reversal_id',reversal_id,'account_id',original.account_id);
  update public.mutation_requests set result=existing_result
    where actor_id=actor and operation='reverse_account_opening_balance' and request_key=p_request_key;
  return existing_result;
end;
$$;
revoke all on function public.reverse_account_opening_balance(uuid,date,text,uuid,text) from public,anon;
grant execute on function public.reverse_account_opening_balance(uuid,date,text,uuid,text) to authenticated;

-- Booking payment reversals use a legacy RPC separate from the Phase 5 finance RPC.
-- Keep its idempotency/result contract while applying the same Super Admin permission.
create or replace function public.reverse_booking_movement(
  p_movement_id uuid, p_reversal_date date, p_reason text, p_request_key uuid, p_request_hash text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); original public.money_movements%rowtype; existing_result jsonb; reversal_code text;
begin
  if not private.active_owner(true) or not public.has_permission('financial.reverse') then
    raise exception 'Super Admin financial reversal permission is required' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) not between 1 and 1000 or p_reversal_date is null then
    raise exception 'reversal date and reason are required' using errcode = '22023';
  end if;
  if not public.claim_mutation_request(p_request_key, 'reverse_booking_movement', p_request_hash) then
    select result into existing_result from public.mutation_requests
      where actor_id = actor and operation = 'reverse_booking_movement' and request_key = p_request_key;
    if existing_result is null then raise exception 'duplicate reversal result missing' using errcode = '23505'; end if;
    return existing_result;
  end if;
  select * into original from public.money_movements where id = p_movement_id;
  if not found or original.movement_type = 'reversal' then raise exception 'movement cannot be reversed' using errcode = '22023'; end if;
  perform 1 from public.bookings where id = original.booking_id for update;
  select * into original from public.money_movements where id = p_movement_id for update;
  if not found or original.movement_type = 'reversal' then raise exception 'movement cannot be reversed' using errcode = '22023'; end if;
  if exists (select 1 from public.money_movements where original_transaction_id = p_movement_id and movement_type = 'reversal') then
    raise exception 'movement was already reversed' using errcode = '23505';
  end if;
  insert into public.money_movements(booking_id, account_id, movement_type, amount, payment_method, transaction_date,
    reference_number, notes, original_transaction_id, idempotency_key, created_by)
  values (original.booking_id, original.account_id, 'reversal', original.amount, original.payment_method, p_reversal_date,
    original.reference_number, btrim(p_reason), original.id, p_request_key, actor) returning transaction_code into reversal_code;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (actor, 'booking.movement_reversed', 'money_movement', original.id::text,
      pg_catalog.jsonb_build_object('reversal_transaction_code', reversal_code, 'reason', btrim(p_reason)));
  existing_result := pg_catalog.jsonb_build_object('reversal_transaction_code', reversal_code, 'original_transaction_code', original.transaction_code);
  update public.mutation_requests set result = existing_result
    where actor_id = actor and operation = 'reverse_booking_movement' and request_key = p_request_key;
  return existing_result;
end;
$$;
revoke all on function public.reverse_booking_movement(uuid,date,text,uuid,text) from public,anon;
grant execute on function public.reverse_booking_movement(uuid,date,text,uuid,text) to authenticated;

-- Staff salary payments use a dedicated correction workflow; keep its wage and ledger semantics.
create or replace function public.reverse_staff_salary_payment(p_movement_id uuid,p_reason text,p_request_key uuid,p_request_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); original_row public.money_movements%rowtype; reversal_uuid uuid; existing_result jsonb;
begin
  if not private.active_owner(true) or not public.has_permission('financial.reverse') then
    raise exception 'Super Admin financial reversal permission is required' using errcode='42501';
  end if;
  if not private.phase4_transactions_enabled() then raise exception 'Phase 4 financial posting is blocked until Phase 3.14 verification passes' using errcode='55000'; end if;
  if length(btrim(coalesce(p_reason,'')))<3 then raise exception 'reversal reason is required' using errcode='22023'; end if;
  if not public.claim_mutation_request(p_request_key,'reverse_staff_salary_payment',p_request_hash) then
    select result into existing_result from public.mutation_requests
      where actor_id=actor and operation='reverse_staff_salary_payment' and request_key=p_request_key;
    if existing_result is null then raise exception 'duplicate salary reversal result missing' using errcode='23505'; end if;
    return existing_result;
  end if;
  select * into original_row from public.money_movements
    where id=p_movement_id and movement_type='staff_salary_payment' for update;
  if not found then raise exception 'salary payment was not found' using errcode='P0002'; end if;
  perform 1 from public.accounts where id=original_row.account_id for update;
  if exists(select 1 from public.money_movements where movement_type='reversal' and original_transaction_id=original_row.id) then
    raise exception 'salary payment was already reversed' using errcode='23505';
  end if;
  insert into public.money_movements(booking_id,account_id,movement_type,amount,payment_method,transaction_date,
    reference_number,notes,original_transaction_id,idempotency_key,created_by,expense_id)
  values(original_row.booking_id,original_row.account_id,'reversal',original_row.amount,original_row.payment_method,
    (now() at time zone 'Asia/Kolkata')::date,'','Salary payment reversal: '||btrim(p_reason),original_row.id,p_request_key,actor,original_row.expense_id)
  returning id into reversal_uuid;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
    values(actor,'staff_salary.payment_reversed','money_movement',reversal_uuid::text,
      pg_catalog.jsonb_build_object('original_movement_id',original_row.id,'expense_id',original_row.expense_id,
        'amount',original_row.amount,'reason',btrim(p_reason)));
  existing_result:=pg_catalog.jsonb_build_object('movement_id',reversal_uuid,'original_movement_id',original_row.id,'amount',original_row.amount::text);
  update public.mutation_requests set result=existing_result
    where actor_id=actor and operation='reverse_staff_salary_payment' and request_key=p_request_key;
  return existing_result;
end;
$$;
revoke all on function public.reverse_staff_salary_payment(uuid,text,uuid,text) from public,anon;
grant execute on function public.reverse_staff_salary_payment(uuid,text,uuid,text) to authenticated;

-- Restrictive policies keep archived records out of non-owner operational reads even when a role policy grants access.
create function private.record_lifecycle_hidden(p_entity_type text,p_entity_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.record_lifecycle l where l.entity_type=p_entity_type and l.entity_id=p_entity_id
    and l.current_state in ('archived','recycle_bin','permanently_deleted'))
$$;
revoke all on function private.record_lifecycle_hidden(text,uuid) from public,anon;
grant execute on function private.record_lifecycle_hidden(text,uuid) to authenticated;

drop policy if exists payment_artifacts_owner_read on storage.objects;
create policy payment_artifacts_owner_read on storage.objects for select to authenticated
  using(bucket_id='payment-artifacts' and (select private.active_owner()) and (storage.foldername(name))[1]=auth.uid()::text
    and not exists(select 1 from public.money_movement_payment_details d
      where d.proof_path=name and private.record_lifecycle_hidden('payment_attachment',d.money_movement_id))
    and not exists(select 1 from public.staff_salary_payment_details d
      where d.proof_path=name and private.record_lifecycle_hidden('payment_attachment',d.money_movement_id)));

create function private.lock_active_supplier_for_expense()
returns trigger language plpgsql security definer set search_path='' as $$
declare supplier_active boolean;
begin
  if new.supplier_id is null then return new; end if;
  select s.active into supplier_active from public.suppliers s where s.id=new.supplier_id for update;
  if not found or not supplier_active or private.record_lifecycle_hidden('supplier',new.supplier_id) then
    raise exception 'active supplier profile is required for a new purchase' using errcode='23503';
  end if;
  return new;
end;
$$;
revoke all on function private.lock_active_supplier_for_expense() from public,anon,authenticated;
create trigger expenses_require_active_supplier before insert or update of supplier_id on public.expenses
  for each row execute function private.lock_active_supplier_for_expense();

create function private.sync_customer_lifecycle()
returns trigger language plpgsql security definer set search_path='' as $$
declare actor uuid:=coalesce(auth.uid(),new.archived_by,new.created_by); next_state text;
begin
  if new.archived_at is null then
    update public.customers set archived_by=null,archive_reason='' where id=new.id and (archived_by is not null or archive_reason<>'');
    next_state:='active';
  else
    if new.archived_by is null or new.archive_reason='' then
      update public.customers set archived_by=actor,archive_reason=coalesce(nullif(new.archive_reason,''),'Archived through the customer recovery workflow') where id=new.id;
    end if;
    next_state:='archived';
  end if;
  insert into public.record_lifecycle(entity_type,entity_id,current_state,record_label,actor_id,reason,dependencies,updated_at)
  values('customer',new.id,next_state,left(new.customer_code||' · '||new.full_name,240),actor,
    case when next_state='active' then 'Customer restored' else coalesce(nullif(new.archive_reason,''),'Archived through the customer recovery workflow') end,
    jsonb_build_object('bookings',(select count(*) from public.bookings b where b.customer_id=new.id)),now())
  on conflict(entity_type,entity_id) do update set current_state=excluded.current_state,record_label=excluded.record_label,
    actor_id=excluded.actor_id,reason=excluded.reason,dependencies=excluded.dependencies,updated_at=excluded.updated_at;
  return new;
end;
$$;
revoke all on function private.sync_customer_lifecycle() from public,anon,authenticated;
create trigger customers_sync_record_lifecycle after update of archived_at on public.customers
  for each row when(old.archived_at is distinct from new.archived_at) execute function private.sync_customer_lifecycle();

create function private.lock_active_customer_for_booking()
returns trigger language plpgsql security definer set search_path='' as $$
declare archived_value timestamptz;
begin
  select c.archived_at into archived_value from public.customers c where c.id=new.customer_id for update;
  if not found or archived_value is not null then raise exception 'active customer is required for a booking' using errcode='23503'; end if;
  return new;
end;
$$;
revoke all on function private.lock_active_customer_for_booking() from public,anon,authenticated;
create trigger bookings_require_active_customer before insert or update of customer_id on public.bookings
  for each row execute function private.lock_active_customer_for_booking();

create function private.prevent_customer_archive_with_active_bookings()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.archived_at is null and new.archived_at is not null and exists(
    select 1 from public.bookings b where b.customer_id=new.id and b.booking_status not in ('completed','cancelled')) then
    raise exception 'customer has active bookings; complete or cancel them before archiving' using errcode='23503';
  end if;
  return new;
end;
$$;
revoke all on function private.prevent_customer_archive_with_active_bookings() from public,anon,authenticated;
create trigger customers_archive_requires_no_active_booking before update of archived_at on public.customers
  for each row when(old.archived_at is distinct from new.archived_at) execute function private.prevent_customer_archive_with_active_bookings();

create policy customers_hide_archived_non_owner on public.customers as restrictive for select to authenticated
  using(archived_at is null or (select private.active_owner(false)));
create policy bookings_hide_lifecycle_non_owner on public.bookings as restrictive for select to authenticated
  using((select private.active_owner(false)) or (not private.record_lifecycle_hidden('booking',id) and not private.record_lifecycle_hidden('outside_vanta',id)));
create policy sessions_hide_lifecycle_non_owner on public.booking_sessions as restrictive for select to authenticated
  using((select private.active_owner(false)) or not private.record_lifecycle_hidden('meal_session',id));
create policy staff_hide_lifecycle_non_owner on public.booking_staff as restrictive for select to authenticated
  using((select private.active_owner(false)) or not private.record_lifecycle_hidden('staff_assignment',id));
create policy suppliers_hide_lifecycle_non_owner on public.suppliers as restrictive for select to authenticated
  using((select private.active_owner(false)) or not private.record_lifecycle_hidden('supplier',id));
create policy expenses_hide_lifecycle_non_owner on public.expenses as restrictive for select to authenticated
  using((select private.active_owner(false)) or (not private.record_lifecycle_hidden('expense',id) and not private.record_lifecycle_hidden('purchase_record',id)));
create policy attachments_hide_lifecycle_non_owner on public.expense_attachments as restrictive for select to authenticated
  using((select private.active_owner(false)) or not private.record_lifecycle_hidden('bill_attachment',id));
create policy documents_hide_lifecycle_non_owner on public.customer_documents as restrictive for select to authenticated
  using((select private.active_owner(false)) or (not private.record_lifecycle_hidden('customer_document',id) and not private.record_lifecycle_hidden('document',id) and not private.record_lifecycle_hidden('quotation',id)));
create policy budgets_hide_lifecycle_non_owner on public.monthly_budgets as restrictive for select to authenticated
  using((select private.active_owner(false)) or not private.record_lifecycle_hidden('budget_draft',id));

do $$
begin
  if exists(select 1 from public.app_permissions where code in ('records.archive','records.remove','records.restore','records.permanent_delete',
    'records.bulk_archive','records.bulk_remove','attachments.remove','attachments.replace','financial.reverse') and not owner_only)
    or exists(select 1 from public.app_role_permissions rp join public.app_roles r on r.code=rp.role_code
      where rp.permission_code in ('records.archive','records.remove','records.restore','records.permanent_delete','records.bulk_archive',
        'records.bulk_remove','attachments.remove','attachments.replace','financial.reverse') and r.code<>'super_admin')
    or has_function_privilege('anon','public.manage_record_lifecycle(text,uuid,text,text,text,uuid,text)','execute')
    or not has_function_privilege('authenticated','public.manage_record_lifecycle(text,uuid,text,text,text,uuid,text)','execute')
    or position('financial.reverse' in pg_get_functiondef('public.reverse_booking_movement(uuid,date,text,uuid,text)'::regprocedure))=0
    or position('financial.reverse' in pg_get_functiondef('public.reverse_finance_movement(uuid,date,text,uuid,text)'::regprocedure))=0
    or position('financial.reverse' in pg_get_functiondef('public.reverse_account_opening_balance(uuid,date,text,uuid,text)'::regprocedure))=0
    or position('financial.reverse' in pg_get_functiondef('public.reverse_staff_salary_payment(uuid,text,uuid,text)'::regprocedure))=0
    or not exists(select 1 from pg_trigger where tgrelid='public.audit_logs'::regclass and tgname='audit_logs_immutable' and not tgisinternal) then
    raise exception 'Phase 12.4 permissions or audit protection failed verification';
  end if;
  insert into public.app_schema_versions(version) values('20261229002600');
end;
$$;

notify pgrst,'reload schema';
commit;
