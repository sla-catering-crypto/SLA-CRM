# Access Control Matrix

Authorization must be enforced in the server action/route and again in RLS or the database RPC for sensitive reads/writes. UI visibility is not authority.

| Operation | Anonymous | Super Admin | Admin | Accountant | Staff | Evidence / remaining work |
|---|---|---|---|---|---|---|
| Login, password recovery/reset, Auth callback | Allowed for account flow only | Allowed | Allowed if invited/active | Allowed if invited/active | Allowed if invited/active | Supabase Auth. No registration route. Dashboard signup setting is unverified. |
| Workspace shell | Denied | Active profile + affirmative `workspace.access`; AAL2 for legacy owner shell | Active profile + workspace permission | Active profile + workspace permission | Active profile + workspace permission | App checks live profile and permission RPC. RPC errors now deny. Hosted identities untested. |
| User invitations, profiles, roles, overrides, deactivation | Denied | Owner and AAL2; protected DB RPC | Denied | Denied | Denied | Auth Admin key is server-only. Invite/ban behavior and cross-user session revocation need hosted tests. |
| Customer and booking read/write | Denied | Active owner/AAL2 in legacy paths; owner-only SQL mutation | Some role-aware read/dashboard surface; legacy writes remain owner-only | Limited authorized reads | Assigned scope only where explicitly linked | Phase 9 role migration/workflow is incomplete; do not infer full role access from menu templates. |
| Finance, account, owner movement, reconciliation and period controls | Denied | Owner/AAL2; authoritative SQL checks and feature gates | Denied in legacy finance workflow | Some role-template read capability only; current finance pages are owner guarded | Denied | Posting gates remain unchanged. Current gate state needs hosted owner verification. |
| Wage and staff payments | Denied | Owner/AAL2 and protected wage RPC | Legacy wage mutation denied | Template may read/pay, but current RPCs remain owner-only | Own assignment only where link/permission is enabled | Isolated per-role and payroll tests pending. |
| Bill/payment image upload and private download | Denied | Active owner/AAL2; bucket path scoped to owner | Denied | Denied | Denied | Signature/size checked. Body cap and Origin check local. Hosted Storage RLS denial pending. |
| Customer PDFs and reports/CSV/XLSX | Denied | Owner guard; documents use generated snapshots; exports no-store | Denied in current route handlers | Template read capability not wired to these legacy handlers | Assigned documents only in template, current route authorization is owner-only | Formula escaping exists. Cross-role export/privacy tests pending. |
| Record archive/remove/restore/permanent delete | Denied | Owner. Destructive action additionally checks exact confirmation, dependencies and fresh TOTP (after migration 028). | Denied | Denied | Denied | Owner reports 026 security checks; 027 and 028 are not hosted. Direct destructive acceptance not run. |
| Audit history | Denied | Owner read; immutable trigger blocks update/delete | Denied | Denied | Denied | Owner reports marker 026 trigger. Fresh hosted check pending. |
| Own notification/device state | Denied | Own rows; current app actions require owner/AAL2 except logout cleanup | Intended own scope | Intended own scope | Intended own scope | Role-aware delivery/recipient checks are incomplete. |
| Backup and recovery | Denied | Owner-managed policy, but actual workflow is operator/secret-manager controlled | Denied | Denied | Denied | Workflow is disabled; restore not verified. |

## Default-deny invariants

- Workspace access needs an active profile and `has_permission('workspace.access') === true`; an RPC error is denial.
- A user cannot self-promote through profile metadata, client state or a permission override. Mandatory owner-only permission codes remain protected in SQL.
- Database grants, RLS and RPC permission checks must match the same operation. A hidden button alone never satisfies this matrix.
- Inactive profiles are rejected by live server checks. Existing Auth JWTs do not replace live profile/RLS checks.

The role-template registry does not mean every Admin, Accountant or Staff workflow is implemented. The current supported production boundary remains the active Super Admin owner until isolated role tests pass.
