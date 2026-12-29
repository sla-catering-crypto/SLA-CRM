# Final security audit

## Local controls reviewed

- Supabase Cloud remains the only backend. Browser code receives the publishable key only; service-role/secret keys are not included in client bundles.
- Owner-sensitive pages and actions call the active-profile/owner checks; `requireOwner()` requires MFA AAL2.
- Financial, policy and storage permissions use RLS, restricted direct table grants and owner-checked database RPCs. Existing owner-only finance behavior remains in force.
- Phase 10 SQL uses additive tables, owner-only SELECT policies, no direct authenticated writes, owner/MFA checks in RPCs, append-only allocation/closure records, idempotency keys and audit events.
- Recycle-bin UI lists archived customer fields only and calls an owner/MFA RPC to restore. It never deletes booking, payment, expense, document or audit history.
- XLSX exports use the existing owner-guarded report read model, private no-store responses and inline string cells. The workbook contains no formulas or external relationships.
- System information exposes only runtime/version and public service host names; it does not display environment keys or private object paths.

## Not verified

No live Supabase security test was run. Phase 9 role acceptance, direct database denial, invitation lifecycle, existing-session deactivation, authenticated export checks, Storage object checks and Phase 10 RPC grants remain hosted verification tasks. Phase 10 migration 021 has not been installed. The application has not been deployed or externally penetration-tested.

The security audit is therefore **partial**, not a production security sign-off.
