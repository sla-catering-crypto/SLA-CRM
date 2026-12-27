# Backup and Recovery Test — Phase 6

## Current status

**BLOCKED — restoration not verified.** The repository includes `scripts/backup-cloud.mjs`, `scripts/verify-cloud-backup.mjs`, and a GitHub Actions workflow gated by `SLA_BACKUP_ENABLED`. The workflow is not evidenced as enabled or successfully run. No database or object backup was created in this audit.

The backup utility encrypts a database dump and private Storage objects and records checksums in an encrypted manifest. The verifier checks archive decryption/integrity; it does not restore a database or Storage bucket. A successful hash check alone is not a restoration rehearsal.

## Required isolated rehearsal

1. Create/authorize an isolated non-production Supabase recovery target and disposable application environment.
2. Retrieve the latest approved encrypted database and private-object archive; retrieve its key through a separately controlled channel. Never store the key beside the archive.
3. Verify the encrypted manifest and each object checksum before restore.
4. Restore PostgreSQL and the private objects to the isolated target only.
5. Compare source manifest and restored counts for customers, bookings, sessions, money movements, expenses, staff assignments, suppliers and attachments. Do not expose row contents in the report.
6. Compare every restored private object checksum and verify bucket privacy and owner-folder policies.
7. Test owner and non-owner RLS, sign-in/MFA, booking reads, expense/payment read models and one authorized synthetic workflow.
8. Record backup timestamp, restore start/end, actual elapsed recovery time, count/hash results, errors and alert receipt.
9. Trigger a controlled backup failure and verify an alert reaches its configured recipient.

## Objectives and evidence

Proposed objectives are RPO ≤24 hours and RTO ≤4 hours. They remain targets only until a real isolated rehearsal records actual recovery-point age and elapsed restore time. No restore counts, hashes, RLS results or recovery times are claimed in this report.
