# SLA_CRM administrator manual

## Identity and access

Use Supabase Dashboard to create the initial Auth identity and keep public registration disabled. Invitations, roles, profile activation and permissions must be managed by the authorized Super Admin. Test each role with a controlled identity before granting live access. Deactivation, existing JWT behavior and target-session revocation require role acceptance review.

## Business and financial controls

Review business policy and payment accounts before enabling confirmation. Keep Phase 4/5 posting gates disabled until their owner acceptance criteria pass. Configure reconciliation dates and account balances carefully. Period close requires prior-month account reconciliations with exact zero differences and four review acknowledgements. Reopening requires owner MFA and a reason; the event remains in audit history.

## Hosted migrations

Run read-only preflight SQL first. Compare markers to actual objects and permissions. Do not edit migration markers to conceal missing objects. Phase 10 install is migration 021 and depends on markers 015–020. Back up PostgreSQL and private Storage objects before authorized installation; run its verifier after install.

## Backup and recovery

Database backups do not include private object contents. Keep encrypted database dumps and private-object archives independently, keep keys separate, monitor job failures and rehearse restoration to an isolated target. The current archive verifier does not restore data. Do not restore over production without an explicit recovery decision.

## Operations

Review Auth signup/MFA settings, redirect allowlists, Edge Function status, Vault secret names, schedule history, failed notifications, storage policies, account reconciliations, unresolved expense allocations and owner audit events. Do not put secrets in SQL Editor history or chat. Do not enable a gate to clear a UI warning.
