# Security Audit — Phase 6

## Verified in repository

- Supabase browser configuration uses the public publishable key; administrative/service-role credentials are not referenced by browser code.
- `.env.local` is ignored and `.env.example` uses placeholders.
- Protected Server Components and Server Actions use active Super Admin/AAL2 validation; SQL mutations are expected to repeat authorization and use narrow grants.
- Payment-artifact upload checks authenticated owner, AAL2, size, MIME and file signature. Bills are held in private storage and accessed through a 60-second signed redirect. The redirect now includes `Cache-Control: private, no-store` and `Referrer-Policy: no-referrer`.
- Next response headers now include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, a restrictive `Permissions-Policy`, and production HSTS.
- Network failures in reviewed MFA, owner movement, supplier, payment-account and policy actions now clear busy state and return sanitized messages.
- Test routes no longer embed the owner’s real Auth UUID. Owner-state E2E suites require explicit isolated-environment opt-in.

## Owner-supplied hosted evidence

Prior user-supplied SQL output reported no anon SELECT on selected sensitive tables, no direct authenticated insert/update on policy and money-movement tables, no anon staff reads or salary RPC execution, and authenticated salary RPC execution. It also reported authenticated-only RPC grants and owner RLS read policies for finance tables. These results have not been freshly queried by this workspace and do not prove non-owner row isolation or actual route behavior.

## Outstanding security checks

- Supabase Auth configuration must be checked in Dashboard. The most recent reported settings showed public signup enabled; it must be disabled and read back before release.
- Verify all RLS policies and storage folder restrictions using separate synthetic owner and non-owner identities.
- Verify MFA enrollment, recovery redirect, session revocation, password policy, Auth rate limits, and email delivery.
- Verify production callback/redirect allowlists, domain HTTPS, Vercel secret scope, error monitoring, and spend alerts.
- No Content Security Policy is configured. Set and validate one in staging after confirming Carbon assets, Next scripts, and Supabase endpoints.
- Rate limiting for application RPCs and request correlation/production telemetry are not fully verified.
- No audit has been run from a production-like deployed origin or assistive technology.

No hosted data or security setting was changed during this audit.
