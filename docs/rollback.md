# Rollback Plan — Release 1.0

## Application rollback

1. Pause new release promotion and capture the release ID, deployment time, and sanitized error details.
2. If the defect affects authorization or financial accuracy, keep the affected database posting gate closed using the separately reviewed owner process. Do not improvise SQL changes during an incident.
3. Repoint Vercel to the last known compatible application deployment after owner/operator approval.
4. Confirm that the prior application version is compatible with every migration already applied. Database changes are forward-only unless a reviewed, non-destructive repair is approved.
5. Run sign-in, MFA, owner authorization, read-only finance, private file access, and error-monitoring smoke checks.
6. Reconcile any possibly committed requests by their idempotency key and transaction history. Do not repeat a payment because a browser response was lost.

## Database and finance safeguards

- Never reset or restore over the active hosted database as a rollback.
- Never drop tables/columns, delete ledger movements, rewrite migration markers, or remove posted financial history to reverse a release.
- Correct posted financial errors with approved linked reversals/adjustments and audit history through existing guarded RPCs.
- Restore only into an isolated authorized recovery environment during a rehearsal. A production recovery needs a separate incident decision, verified backup, data-loss assessment and owner approval.
- Keep database and Storage recovery coordinated; restoring SQL alone does not restore private bill/photo objects.

## Current limitation

No deployment or rollback was performed. The Vercel project and production domain have not been exercised in this audit.
