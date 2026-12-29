# Security Incident Response Runbook

Use this runbook for suspected account compromise, leaked credentials, private-document exposure, unexplained financial activity, or backup failure. Preserve evidence and business records. Do not reset production data.

## Suspected owner/session compromise

1. Use a trusted device to change the owner password in Supabase Auth and revoke other refresh-token sessions. If access is uncertain, use the trusted Supabase Dashboard to suspend the Auth account and preserve logs.
2. Review active TOTP factors and recovery access from the trusted account. Revoke and re-enroll a factor only if its seed or recovery material may be exposed. A one-time TOTP code visible in a screenshot expires quickly; never repeat or log the code.
3. Confirm the active profile, role, recent audit entries and Supabase Auth logs. Verify public signup remains disabled.
4. Keep the financial posting gates unchanged unless an authorized owner follows the documented audited procedure.

## Suspected secret exposure

1. Identify the affected variable name and storage scope without copying its value into chat, tickets or logs.
2. Restrict affected deployment/CI/Edge Function access. Rotate only through the provider's protected secret manager after owner authorization, then update dependent services and verify access.
3. If a database/service-role or backup key was exposed, treat stored data and backups as potentially affected; preserve encrypted evidence and review access logs.
4. Remove the value from active configuration and repository history through an approved secret-removal procedure. Do not force-push automatically.

## Suspected document or financial incident

1. Stop the affected workflow or leave the existing database gate closed. Do not delete evidence or reverse a transaction without a linked audited correction.
2. Identify the record by safe internal ID, preserve the original history and access logs, and test access only with synthetic isolated identities.
3. If an object link was exposed, remove/revoke the object or wait for the short-lived signed URL to expire as appropriate; investigate how it was issued.
4. Reconcile ledger and backup evidence before restoring service. Restore only into an isolated environment until counts, hashes and authorization are checked.

## Notifications and follow-up

Record the time, operator, affected service, safe record references, containment, owner decision and verification evidence in the approved private incident log. Never record passwords, tokens, TOTP values, private keys, full bank numbers or file contents. Review the immutable audit trail and notify the owner through the approved business channel. No external notification is sent by this runbook automatically.
