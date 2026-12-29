# Role and permission model

The database `app_permissions` registry and `app_role_permissions` templates are the authoritative live policy. `src/lib/auth/permissions.ts` mirrors the registry for UI rendering and has unit coverage; the Server Actions and PostgreSQL checks remain authoritative.

## Evaluation order

1. Authenticate with Supabase Auth.
2. Read the current `profiles` row and require `active = true` and an enabled `app_roles` record.
3. Keep any `owner_only` permission restricted to `super_admin` regardless of overrides.
4. Enforce row scope in RLS or a scoped RPC.
5. Apply an explicit per-user denial or grant.
6. Apply the role template.
7. Deny when no rule grants access.

`public.has_permission(text)` reads current database rows on every call; it does not use role data from user-editable metadata or trust a cached role claim. `requirePermission()` calls this RPC in server code. `requireOwner()` additionally requires AAL2. Ordinary permission customization cannot create or assign a Super Admin.

The migration adds explicit override records with reason, actor, timestamp and profile access revision. Saving changes compares the expected revision and rejects stale edits. The database rejects owner-only permissions, self-edit and Super Admin profile changes. The partial unique index protects the last active Super Admin.

## Enforcement boundary

Phase 9 adds role-aware customer and booking reads for Admin/Accountant, Accountant finance reads, an Admin event dashboard RPC and a Staff assignment dashboard RPC. The RPCs do not return customer finance to Staff, and the Staff RPC only follows an explicitly verified `worker_profile_links` row. Existing booking, payment, wage and finance mutations still require the previous owner/AAL2 checks. They must not be described as enabled for Admin or Accountant until each action has a permission-specific RPC and RLS review.

When the migration is hosted, verify allowed and denied calls using synthetic accounts. A sidebar omission is only presentation; it is never the authorization boundary.
