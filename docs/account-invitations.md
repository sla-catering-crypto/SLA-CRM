# Account invitations

The initial owner remains the existing verified Super Admin. Ordinary invitations can create only Admin, Accountant and Staff profiles. There is no public signup route. The invitation form requires name, email, role and an audit reason; mobile, designation and joining date are optional.

The server sequence is: verify active Super Admin and AAL2; validate and normalize fields; reserve a one-hour database invitation; call Supabase Auth `inviteUserByEmail` with an allowlisted callback URL; bind the returned Auth UUID to a new inactive profile; record an audit event. A successful email link is identity-bound to that Auth UUID and email. The invitee sets their own password; only then does `accept_user_invitation(uuid)` activate the profile. Role values are stored by the server and are never read from the URL or editable user metadata.

Supabase's Auth Admin API is server-only and requires a project secret key. Set `SUPABASE_SECRET_KEY` only in `.env.local` or the deployment secret manager. The source and `.env.example` contain no key. Do not use a public environment variable for it.

The migration lease is one hour; configure the Dashboard's Auth email invitation/OTP expiry to the same value. The Auth redirect allowlist must include the app callback URL. Public user creation/sign-up remains disabled; invitation-only account creation is intentional.

If email delivery fails, the reserved row is revoked. If Auth creates and emails a user but the follow-up database bind fails, the account remains unable to use the CRM because no active profile was created. The owner must inspect the invitation and Auth user before retrying; never bypass profile validation or create a replacement profile by name.

No real invitations were sent during local verification. Hosted invitation, expiry, resend, revocation and acceptance tests still require controlled synthetic mailboxes.
