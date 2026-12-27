# Authentication and Authorization

## Provider and environment

SLA_CRM uses only the approved Supabase Cloud project. Local configuration is read from ignored `.env.local`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_APP_URL`. The browser key is publishable; service-role credentials are never used by the application. No Docker or local PostgreSQL is required.

## Session flow

- Email/password sign-in, sign-out, recovery, password reset and TOTP MFA use the hosted Supabase Auth service through `@supabase/ssr` and `@supabase/supabase-js`.
- `src/proxy.ts` refreshes Auth cookies. Server-rendered workspace pages and every Server Action independently call `requireOwner`.
- Workspace access requires a current Auth user, an active `super_admin` profile and AAL2. A password-only session is directed to MFA.
- There is no public registration route. Dashboard signup remains enabled at the time of the current read-only check (`disable_signup=false`) and must be disabled before production use.
- Initial account creation is a Dashboard operation. The verified owner UUID/email must match `supabase/owner-bootstrap.sql`; passwords are not stored in SQL or source.

## Verification state

The local publishable key now receives HTTP 200 from the hosted Auth settings endpoint. Hosted login, email confirmation, owner bootstrap execution, MFA enrollment, reset delivery, session revocation and RLS remain unverified. Public browser tests do not prove authenticated owner access.
