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

## Phase 9 multi-user authentication

Invited Admin, Accountant and Staff accounts use the same SSR Auth service. Login requires a live active profile and an enabled role via `public.has_permission('workspace.access')`; invitation-created profiles remain inactive until the verified Auth identity sets a password and accepts the bound invitation. Role claims in user metadata are not used. The existing Super Admin profile and UUID are retained, and ordinary invitation/profile actions cannot assign Super Admin.

Admin invitations use `auth.admin.inviteUserByEmail` from the server-only client. Configure `SUPABASE_SECRET_KEY` only in a protected server environment. It is absent from the current `.env.local` variable-name inventory, and no invitations have been sent. The Supabase Dashboard still needs review for public signup disabled, callback URL allowlisting, email delivery, and one-hour invitation expiry. See `docs/account-invitations.md`.

The shell now checks a live active profile. Legacy Phase 2–8 application routes still call `requireOwner()` and remain Super Admin/AAL2-only. New role dashboards and permission pages use the live permission registry, but hosted identity and denial tests have not run.

## Phase 13 fail-closed behavior

Workspace access and login now require a successful `has_permission('workspace.access')` RPC result for every role. An RPC error no longer admits an active Super Admin through the compatibility fallback. The workspace shell also returns no effective navigation permissions if `get_my_effective_permissions()` fails.

The Phase 12.4 permanent-delete and bulk-action helper in hosted migration 026 checks `auth_time`, which may describe the earlier password session rather than the fresh TOTP challenge. Prepared forward migration 028 checks the signed JWT `amr` TOTP method timestamp in the five-minute window and keeps the `aal2` and active-owner checks. It has not been applied. The current hosted helper therefore remains a likely cause of the repeated recent-MFA denial until migration 028 is reviewed, applied by the owner, and verified in an isolated synthetic flow.
