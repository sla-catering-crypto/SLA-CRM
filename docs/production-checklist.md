# Production Checklist — Release 1.0

## Application and hosting

- [ ] Vercel project is linked to the reviewed repository and production branch.
- [ ] Node 24 LTS and pnpm 10.31.0 are selected; install uses frozen lockfile.
- [ ] Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_APP_URL` in the correct Vercel environment scope. Never put a service-role key in client-visible variables.
- [ ] Production URL is `https://crm.srilakshmicatering.com`; confirm TLS and redirect behavior after owner-approved DNS work.
- [ ] Verify Supabase Auth site URL, callback allowlist and password recovery redirects for production and staging.
- [ ] Disable public registration in Supabase Auth and verify the setting after save.
- [ ] Verify owner profile, MFA, password recovery, Auth rate limits and session revocation.
- [ ] Confirm security headers, CSP plan, error monitoring, hosting usage alerts and spend limits.

## Database and security

- [ ] Run `phase_6_database_audit.sql` and `phase_6_database_verify.sql` in Supabase SQL Editor; archive outputs.
- [ ] Confirm markers match migration objects and review exact RPC signatures, grants, RLS, policies, constraints, indexes and storage buckets.
- [ ] Do not rerun installed migrations or edit markers to mask missing objects.
- [ ] Keep Phase 4/5 financial gates closed until their hosted owner acceptance procedures pass.
- [ ] Complete synthetic owner/non-owner access tests in an isolated authorized hosted environment.
- [ ] Verify private object access, upload validation, signed URL expiry, and no anonymous access.

## Financial and recovery

- [ ] Resolve session allocation and any accountant-reviewed tax decisions before affected financial reports/posting are accepted.
- [ ] Run workflows A–G with synthetic records and compare DB results, screen values and independent calculations.
- [ ] Verify idempotency, concurrency, stale revisions, corrections, linked reversals and zero-advance confirmation.
- [ ] Complete encrypted database and private-object backup run, failure-alert drill, and isolated restore with counts, hashes, RLS and app smoke test.
- [ ] Document actual RPO/RTO evidence. Proposed targets remain 24 hours/4 hours until measured.

## Release gate

- [ ] Required CI checks pass on the release commit.
- [ ] Current responsive, keyboard, assistive-technology and performance evidence is attached.
- [ ] Owner accepts the application in a controlled staging environment.
- [ ] Owner separately approves production deployment. No production deployment or DNS change is authorized by this checklist.
