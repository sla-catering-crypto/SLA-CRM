-- Read-only Phase 12.4 / Phase 13 marker check. Run by itself in Supabase SQL Editor.
begin transaction read only;

select version,installed_at
from public.app_schema_versions
where version in ('20261229002600','20261229002700','20261229002800')
order by version;

rollback;
