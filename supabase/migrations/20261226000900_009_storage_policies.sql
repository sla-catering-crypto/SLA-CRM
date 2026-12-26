-- Reserved for later bill attachments. Private by default; no browser upload/read grant in P2.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sla-private-bills', 'sla-private-bills', false, 10485760, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;
do $$
begin
  if exists (select 1 from storage.buckets where id = 'sla-private-bills' and public) then
    raise exception 'Existing bucket is public; inspect before proceeding';
  end if;
end;
$$;
-- No storage.objects policy is added: even authenticated owners are denied until P5
-- has upload validation and object ownership rules.

insert into public.app_schema_versions(version) values ('20261226000900');
