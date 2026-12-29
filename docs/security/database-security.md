# Database Security Review

## Scope and current evidence

Reviewed local Supabase migrations 001–028, lifecycle permissions and RLS verification scripts. Supabase Cloud is the sole database target. No local database, Docker, reset, or hosted query was used in this audit. The owner previously shared Phase 12.4 migration 026 results (17 checks passed), but those results are not independent current evidence and the reported `get_record_lifecycle` runtime call failed.

`supabase/manual/phase13_security_verification.sql` is read-only and returns catalog metadata only: application relations/RLS/grants, function definitions/settings/effective execute privileges, Storage bucket metadata/policies, the recent-MFA helper definition, and audit trigger metadata. It does not return business rows or file contents.

## Source controls observed

- Exposed application tables generally enable RLS; owner and permission helpers are used by policies and RPCs.
- Sensitive SQL uses `SECURITY DEFINER` with `search_path=''` and schema-qualified relations. The manual verifier emits every local hosted function's search path and API-role execute grants for review.
- Direct authenticated mutation is revoked for financial, audit, policy, role and lifecycle tables; protected changes route through typed owner/permission RPCs.
- Financial records are appended or corrected by linked reversals/adjustments; audit history has an immutable update/delete trigger in migration 026.
- Protected permissions are owner-only and the permission evaluator rejects non-owner override grants for those codes.
- Migration 027 repairs the Recycle Bin `UNION` ordering. Prepared migration 028 changes the recent TOTP check from `auth_time` to an `amr` TOTP timestamp. Neither is proven hosted in this workspace.

## Hosted status

| Check | Status |
|---|---|
| Markers 001–026 and source object parity | Owner-reported, not independently queried |
| Marker 027 / Recycle Bin order repair | Prepared; hosted status unverified |
| Marker 028 / TOTP recency repair | Prepared; not hosted |
| RLS, grants, view security and all definer paths | Local source reviewed; hosted catalog output pending |
| Anonymous and non-owner direct read/write tests | Not run; needs isolated hosted identities |
| Storage bucket privacy and owner path behavior | Local migration source; hosted runtime unverified |
| Financial RPC concurrency, idempotency and gate behavior | Local tests/source; hosted synthetic suite pending |

No SQL was applied. Review migration 028 and current hosted state before applying it. Never rerun migrations 026/027/028 when their markers already exist; use the read-only verifier first.
