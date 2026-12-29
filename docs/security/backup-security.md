# Backup Security Review

## Code-level protections

- PostgreSQL is streamed through AES-256-GCM; private Storage objects are independently AES-256-GCM encrypted. SHA-256 hashes are stored in an encrypted manifest.
- `complete.json` is written only after the database dump and all private objects succeed. Failed incomplete directories are removed. Backup output is limited to its directory path; credentials, object paths and business data are not printed.
- Manifest format 2 records every private bucket returned by Supabase Storage and each object bucket/path/hash. Verification supports prior format 1 and validates ciphertext authentication, hashes, counts and format 2 bucket membership.
- Backup credentials stay in protected CI/operator environment variables. `SUPABASE_SERVICE_ROLE_KEY` is server-side only; it is never included in application/browser bundles.

## Operational status

The daily GitHub Actions workflow remains disabled until `SLA_BACKUP_ENABLED=true`. It has not run. Supabase plan/PITR configuration, actual artifact visibility/retention, independent destination, credentials, pg_dump compatibility, backup failure alert test, archive verification and isolated restoration remain unverified. GitHub artifact retention currently declares 30 days; the owner must approve that destination and retention. No production database or Storage object was queried or changed.

## Required owner steps

1. Review whether GitHub Actions artifacts meet privacy and retention requirements; choose an approved independent destination.
2. Configure backup secrets/variables and enable the schedule only after separate review. Confirm all currently private buckets appear in the encrypted manifest.
3. Verify a successful archive and a deliberate failure alert without exposing credentials or manifest paths.
4. Restore PostgreSQL and each private bucket into an isolated approved environment; compare table/object counts and hashes, test authorized access, record RPO/RTO, and remove the isolated copy.
