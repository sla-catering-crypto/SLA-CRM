# Supabase Cloud Phase 2 installation

Target: existing project `rjjhcmoquthgzwxlmmlq`. This procedure changes no database until an operator runs SQL. Use a current hosted backup and review existing objects before installation. Do not use Docker, a local PostgreSQL server, `supabase start`, `supabase db reset`, or another Supabase project.

## 1. Local environment

Copy `.env.example` to ignored `.env.local` and fill the three named public variables from the existing project. The app URL is the browser origin, such as `http://localhost:3000` locally and the approved HTTPS production origin in deployment settings. Never put a database password or service-role key in a `NEXT_PUBLIC_` variable. Do not paste secrets into chat.

## 2. Review hosted state first

In Supabase Dashboard SQL Editor, run **read-only** queries and save the results privately:

```sql
select table_schema, table_name from information_schema.tables
where table_schema in ('public', 'private', 'storage', 'supabase_migrations')
order by table_schema, table_name;
select schemaname, tablename, policyname from pg_policies
where schemaname in ('public', 'storage') order by schemaname, tablename, policyname;
select id, name, public from storage.buckets order by id;
select version from supabase_migrations.schema_migrations order by version;
select version, installed_at from public.app_schema_versions order by version; -- only if it exists
```

The final two queries may report missing tables on an untouched project; record that as absent. Compare names and definitions with all ten migration files. Stop if objects conflict, if a bucket with the same ID is public, or if earlier versions have already been installed. Do not overwrite existing business records.

If an authenticated Supabase CLI session becomes available, `supabase link --project-ref rjjhcmoquthgzwxlmmlq`, `supabase migration list --remote`, and `supabase db push --dry-run --remote` provide a read-only review. Do not run `db pull` or `db diff` because those workflows require Docker. Apply migrations only after authorization. SQL Editor execution does not automatically update the CLI migration table; reconcile history with `supabase migration repair --status applied <version>` only after confirming each installed version. Never push the same migration twice.

## 3. Dashboard Auth configuration

1. In Authentication settings, disable public registration/signups. Keep email/password sign-in and password recovery enabled. Configure a working SMTP sender and appropriate hosted Auth rate limits.
2. Set the project Site URL and allowed redirect URLs to the approved app origins, including `<app-origin>/auth/callback` for recovery. Avoid wildcard production redirects.
3. Enable TOTP MFA. The application requires AAL2 before workspace entry. Review session lifetime, refresh and revocation settings for the owner account.
4. Create the initial owner Auth user in Dashboard using the authorized owner address recorded in `supabase/owner-bootstrap.sql`. Generate a new unique password there. Verify the email and copy its Auth UUID from Dashboard. The previously shared chat password must not be used.

## 4. Install and bootstrap

Review `supabase/install_phase2.sql` (generated from migrations 001–010 by `node scripts/generate-phase2-install.mjs`). The SQL Editor path runs all ten migrations in one transaction. Run it only after the hosted-state review and authorization. Then replace the UUID placeholder in `supabase/owner-bootstrap.sql` with the verified Auth identity and run that script in SQL Editor. It checks the authorized email/UUID match and rejects a second active Super Admin. Do not put a password in SQL.

The separate files in `supabase/migrations/` are the version-controlled source. Never use the consolidated script and CLI push for the same migration set. The install script writes `public.app_schema_versions` as an independent installation record.

## 5. Verify before use

- Sign in as the owner, enroll a TOTP factor, sign out, and sign back in. Confirm a password-only session redirects to `/mfa` and cannot read business settings.
- Test forgot/reset password with the configured mail sender and confirm the old session is revoked.
- Confirm an anonymous and a synthetic non-owner session cannot read profiles/settings/audit records or list/download private files; an owner AAL2 session can read its allowed records. `supabase/tests/phase2-policy-checks.sql` includes SQL grant and policy assertions; it has not been run against hosted data.
- Verify settings mutation creates exactly one matching audit row. Verify duplicate mutation keys return `false` and a conflicting hash is rejected.
- Check Dashboard Auth logs, configured rate limits, backup jobs, and one isolated sample restore before marking Phase 2 complete.

## Rollback and limits

Do not use a destructive down migration against the shared hosted project. If install fails, the consolidated transaction rolls back. If a later defect is found, pause writes, take a backup, and prepare a reviewed forward migration. Owner bootstrap is separate and should not be rerun casually because it appends an audit event. No live schema changes have been made by this repository work.
