# User management

Phase 9 adds the Super Admin-only directory under `/settings/users`, invitation history, profile editing, role review, permission overrides and staff identity links. User-management Server Actions recheck an active Super Admin profile and AAL2; the SQL RPCs repeat `private.active_owner()`.

The profile directory is returned by a restricted RPC. It does not query `auth.users` from the browser and never returns passwords, tokens or authentication metadata. Profile identifiers, email, role, active state, last sign-in time and audit timestamps are shown. A profile is inactive until its invitation is accepted and password setup completes.

Creating and resending invitations requires a server-only `SUPABASE_SECRET_KEY`. Configure it in the local ignored environment and deployment secret store. Do not use a `NEXT_PUBLIC_` name, add it to a client bundle or put it in chat. The repository's `.env.example` has only an empty placeholder. The current `.env.local` variable-name inventory did not contain this key, so invitation delivery is expected to remain unavailable until the owner configures it.

Invitation email expiry is one hour in the database. Set Supabase Auth's email OTP/invitation expiry to one hour as well. Public sign-up must stay disabled in Supabase Dashboard. No test action sends invitations automatically.

Account deactivation sets the live database profile inactive and disables that profile's push subscriptions. Existing application and RLS helpers read the profile on each protected request, so they deny application access immediately. Supabase access-token JWTs are stateless and cannot be remotely invalidated by user ID through the invitation API. A server-side Auth ban is attempted when the secret key is configured, but that does not itself revoke already-issued access JWTs. Keep the application's live-profile database checks in place.

The owner can manually link a Staff profile to a specific existing Phase 4 worker assignment after identity confirmation. The form does not match by name or phone. Revoking a link removes future scoped dashboard access while retaining booking, wage and audit history.

## Hosted setup

1. Run `supabase/manual/preflight_phase9.sql` and review the existing markers and object shapes.
2. Stop if marker 018 or any Phase 9 object/column already exists without matching migration history.
3. Review and run `supabase/manual/install_phase9.sql` once in the Supabase SQL Editor.
4. Run `supabase/manual/verify_phase9.sql` and retain the results.
5. In Supabase Dashboard, confirm public sign-up is disabled, the invitation redirect URL is allowlisted, and invitation email delivery and one-hour expiry are configured.
6. Add `SUPABASE_SECRET_KEY` to the trusted server environment only. Never paste it into chat or commit it.
7. Use controlled synthetic mailboxes for invitation acceptance and role isolation. Hosted checks are not complete until each permitted and denied action is exercised.

The SQL installation is prepared only. This workspace did not connect to or modify hosted Supabase.
