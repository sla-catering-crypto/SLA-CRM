# Phase 2 hosted backup and recovery

Supabase Cloud database backups are useful, but database backups exclude Storage object contents. SLA_CRM therefore needs independent encrypted copies of both the PostgreSQL database and private bill objects. The approved project is the only application project; no Docker or local PostgreSQL server is required. `pg_dump`/`pg_restore` clients may run in a protected CI runner or operator workstation.

## Prepared backup path

`scripts/backup-cloud.mjs` streams a custom-format `pg_dump` through AES-256-GCM encryption without writing plaintext to disk. It inventories every bucket marked private by Supabase Storage, recursively downloads each object's bytes, encrypts them, and writes an encrypted manifest with bucket IDs, object paths and SHA-256 hashes. A `complete.json` marker is written only after the database and all private objects finish. On failure the incomplete backup directory is removed. `scripts/verify-cloud-backup.mjs <backup-directory>` decrypts and checks all hashes and the bucket manifest without restoring data. Manifest format 2 covers all private buckets; the verifier continues to accept format 1 archives.

The backup runner needs protected environment values: `PGDATABASE` as the existing hosted connection string, `SUPABASE_SERVICE_ROLE_KEY` for server-side Storage export, `BACKUP_ENCRYPTION_KEY` as a base64-encoded 32-byte key, `NEXT_PUBLIC_SUPABASE_URL`, and `BACKUP_DIR` on independent storage. These values are not available in this checkout and must be provisioned in a secret manager, never in source or chat. The runner also needs a compatible `pg_dump` client; no local server is required. A private GitHub Actions artifact or an approved external encrypted object store can hold the output, but the owner must approve retention, access, destination, and failure alerts before enabling a schedule.

`.github/workflows/cloud-backup.yml` is a prepared daily schedule that stays inactive until repository variable `SLA_BACKUP_ENABLED=true`. It stores encrypted output as a private GitHub Actions artifact for 30 days and opens/updates a GitHub issue on job failure. Before enabling it, provision repository variable `NEXT_PUBLIC_SUPABASE_URL` and protected secrets `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, and `BACKUP_ENCRYPTION_KEY`; verify that the runner's `pg_dump` client supports the hosted PostgreSQL major version. Confirm that the repository and issue visibility, artifact retention, backup destination and notification path meet the owner's policy. The workflow has not run.

## Required operations before Phase 2 completion

1. Check the Supabase Cloud plan's database backup/PITR availability and configure it in Dashboard.
2. Provision an independent encrypted backup destination, protected runner secrets, a scheduled job, and failure notification to an accountable operator. Verify a successful run and a deliberately failed run that triggers the alert.
3. Run `verify-cloud-backup.mjs` against a completed backup. Record database archive and object counts and hashes privately.
4. Restore the archive with `pg_restore` and the objects for every recorded private bucket into an approved isolated recovery environment. Never restore over the production project or run a destructive reset. Compare table counts, bucket/object counts and file hashes, then test a sign-in and an authorized read. Remove the isolated copy when approved.
5. Record the restore date, operator, elapsed time, findings, and next drill date. Review encryption-key rotation and retention policy.

No hosted backup job, failure alert, or sample restore has been executed in this session because database access, privileged Storage access, an independent destination, and an isolated restore target are unavailable. This is a Phase 2 completion blocker, not a passed check.
