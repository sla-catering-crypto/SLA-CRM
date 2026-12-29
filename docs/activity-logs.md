# Activity logs

The `/settings/activity-logs` page is available to the active Super Admin at AAL2. It reads the append-only audit table and provides date, actor, module, action and text filters plus pagination. The UI displays the latest 500 records in its current implementation.

Phase 9 invitation, profile, permission and worker-link RPCs append their audit event in the same database transaction as the change. Events carry actor, target, timestamp, action and sanitized details/reason. The user directory resolves actor IDs to current profile names; a missing profile is labelled `Former profile`.

The page applies a second presentation-level redaction to keys matching password/token/secret/private key/account number/routing/MFA and to JWT-like strings. This is defense in depth; writers must not include credentials, invitation tokens, MFA secrets, refresh tokens or unmasked account details in audit JSON. Ordinary application clients have no direct audit write/delete privilege.

Legacy financial audit entries are visible only to the owner. The hosted migration's effective append-only behavior and role denial tests require verification.
