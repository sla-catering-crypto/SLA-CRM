# Final database installation and migration guide

## Environment

SLA_CRM uses the existing hosted Supabase Cloud project. It has no local PostgreSQL or Docker requirement. SQL Editor scripts are in `supabase/manual/`; timestamped version-controlled migrations are in `supabase/migrations/`. Do not apply scripts based on file presence alone. `public.app_schema_versions` and actual object definitions are the hosted source of evidence.

## Phase 8 repair prerequisite

The owner previously reported marker 019 and the removed interval defect. The budget RPC then failed with SQLSTATE `42702` due to ambiguous category column references. The latest owner-supplied marker rows include marker 020, but a successful budget RPC call has not been supplied. Run `supabase/manual/verify_phase8.sql` and confirm the budget summary RPC executes. Resolve the reported notification Edge Function 404 separately.

## Phase 10 SQL Editor sequence

1. Open the existing `SLA-CRM` project in Supabase Dashboard → SQL Editor.
2. Run `supabase/manual/preflight_phase10.sql` and save the results for owner review.
3. The owner reports markers 015–020 and 021. An earlier Phase 10 verifier output showed core tables/RPCs absent, while the latest diagnostic result set resolves their expected public names. This discrepancy still needs the complete result sets.
4. Run `supabase/manual/diagnose_phase10_marker_mismatch.sql` read-only and review all eight result sets, not just its final public-OID query. Do not rerun the installer or change marker 021.
5. Run `supabase/manual/verify_phase10.sql` in the same project/session. Review exact columns, RLS flags, direct grants, policies, function ACLs, triggers and migration versions.
6. Prepare a repair only if the complete same-session results show a real mismatch. Take authorized database and private-object backups before any repair.
7. Reload the application schema cache if the SQL Editor result does not refresh PostgREST. The install script sends `NOTIFY pgrst, 'reload schema'`.
8. Test using isolated synthetic records and a dedicated owner MFA session. Do not test against existing customer or financial records.

The installation script is intentionally not a blind rerun script. If marker 021 exists, run verification. If any object check fails, use `supabase/manual/diagnose_phase10_marker_mismatch.sql` and stop for a reviewed repair; if objects exist without the marker, stop for manual schema review. It does not reset schemas, delete records, disable RLS or change posting gates.

## Phase 10 SQL scope

Migration 021 prepares append-only monthly close/reopen events, owner/MFA RPCs, date guards for expenses, movements and meal sessions, append-only cross-booking allocation revisions, archived-customer restoration, and quotation revision sequencing. It does not itself establish hosted acceptance or enable Phase 4/5 posting.

## Hosted state known at this report

The owner supplied marker rows 015–020 and 021. An earlier Phase 10 output showed expected objects absent; the latest diagnostic result set shows the expected public tables and RPC signatures resolve. The owner has not supplied all diagnostic/verifier result sets, so RLS, grants, policies, triggers and object shapes remain unverified. No authenticated Supabase CLI/catalog connection is available to this workspace.
