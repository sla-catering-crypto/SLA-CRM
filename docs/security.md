# Security Design and Verification

## Boundaries

- Supabase Cloud is the only Auth, database and Storage backend. `.env.local` stays ignored, `.env.example` contains placeholders, and no service-role key is exposed to browser code.
- Legacy Phase 2–8 workspace pages and server actions require the live Auth user, active Super Admin profile and MFA AAL2. New Phase 9 role-aware routes use a live active profile and database permission check; sensitive user-management RPCs still require Super Admin/AAL2. SQL security-definer functions use an empty `search_path`.
- Exposed application tables use RLS. Sensitive writes use validated owner-only RPCs; financial history and payment details are append-only.
- Mutation request keys provide actor-scoped idempotency. Booking confirmation wraps booking/session/menu changes and its optional initial payment in one PostgreSQL transaction.
- Safe local recovery serializes only the six approved session fields. It excludes customer identity, venue, menus, prices and payments.

## Phase 3.13 safeguards

Migrations 011–013 are prepared locally but have not been applied or verified against hosted Supabase. The client and confirmation RPC require `get_business_policy_status()` to report `verified`; there is no client-side bypass. This identifies the immediate code-level gate, not the hosted reason for the user-visible warning. That requires the owner-authenticated RPC result and reviewed migration history.

Bank details are in an RLS-protected table with direct grants revoked. List RPCs return only the last four account digits; the full number is returned only by the owner-only edit RPC. Audit rows omit full bank details. UPI configurations link to active Bank accounts and never hold a balance. A one-time opening balance is an append-only `opening_balance` movement, not revenue.

The payment-artifact route requires active owner/AAL2, validates image signatures and caps files at 5 MB. The bucket is private and its policies scope object paths to the authenticated owner. Unreferenced staged-file cleanup is implemented as an Edge Function but has not been deployed or scheduled. Its config disables gateway JWT checks for that function only, so deployment must set a strong `PAYMENT_ARTIFACT_CLEANUP_TOKEN` and `SUPABASE_SERVICE_ROLE_KEY` as private function secrets; the handler checks the former before using the latter.

## Hosted verification and operations

Run `supabase/tests/phase3.12-preflight.sql` and `supabase/tests/phase3.13-preflight.sql` before selecting installation stages. Compare the migration rows, objects and policies to the reviewed SQL. Parts 1–2 contain migration 011, parts 3–6 contain 012, and parts 7–9 contain 013. Markers are written by parts 2, 6 and 9. Run only missing stages after review and authorization; inspect hosted state after any error and never rerun committed stages. Run `supabase/tests/phase3-policy-checks.sql` after the final applicable stage.

Public signup must be disabled in Supabase Dashboard. A prior read-only Auth settings check reported signup enabled; current Dashboard state is unverified. Hosted RLS, owner MFA, policy verification, payment/storage access, backups and restoration have not passed review in this session. Payment artifacts must remain private. Database backups do not contain private Storage objects; keep independent encrypted database and object backups, alert on failures and verify restoration in isolation.

Never copy passwords or private keys into source, logs or chat. Do not include production bank/account details in test fixtures. Use synthetic records for hosted acceptance.

## Phase 9 security boundary

Migration 018 is prepared, not hosted. It preserves the current owner profile, adds a live database permission evaluator, owner-only invitation/profile/override RPCs, least-privilege role reads, and an explicitly linked Staff dashboard scope. User-provided metadata and JWT role claims are not authorization inputs. `SUPABASE_SECRET_KEY` is server-only and is not currently configured in `.env.local`.

Account deactivation is enforced by a live profile lookup in app helpers and RLS. The optional Auth ban blocks new sign-ins but does not revoke already-issued access JWTs; database guards must stay live. Cross-user session revocation, notification recipient checks for the new roles, and permission-specific booking/finance mutation RPCs are incomplete. Do not claim the phase is complete or enable those role workflows until the permission matrix, direct database denial tests, exports/PDF checks and hosted synthetic identity suite pass.

## Phase 5 finance and bill controls

Finance read routes require the active Super Admin owner. Financial Server Actions use owner/AAL2 validation and Zod parsing, then call security-definer database RPCs that independently check `private.active_owner()`, policy-approved methods, active account type, idempotency request keys, row locks, payment limits and the Phase 4/Phase 5 gates. Direct authenticated table mutation privileges are revoked. Expense, movement and adjustment history is preserved; corrections use linked reversals or an audited adjustment record.

The `sla-private-bills` bucket is private with an owner-folder-scoped policy. The Node route checks the session and AAL2, enforces 10 MB and permitted MIME signatures, uses random storage names and SHA-256 metadata, and returns short-lived signed URLs only after owner authorization. Posting gate status is checked by controls and RPCs. The Phase 5 gate is initialized false. No gate was enabled or hosted data written in this workspace session.

Read-only ACL/RLS/storage checks are in `supabase/manual/verify_phase5.sql`. Hosted RLS denial tests, owner concurrency, bill upload/download and signed URL expiry remain unverified. The orphan cleanup Edge Function is not deployed or scheduled.

## Phase 4 owner-only staff and wage controls

Worker rows are daily booking records and do not create Auth users. Staff assignments, session links, wage expenses, adjustment history and payment metadata have RLS enabled with owner-only read policies. Authenticated direct insert/update/delete privileges are revoked; booking and wage writes are restricted to owner/MFA checked security-definer RPCs. RPCs validate active accounts, policy-allowed payment methods, exact paise amounts, assignment state, idempotency keys, duplicate bank/UPI references, and remaining wage balance. Salary payments are serialized on the wage expense row and reversals are linked ledger movements.

The Phase 4 private posting gate is inserted false. It is checked by the database RPCs and the Outside Vanta UI. No UI setting can enable it. SQL Editor verification reads the active policy record because its session is not an authenticated owner; the owner-only status RPC and business workflow must be checked in the application. The prepared gate-enabling script remains unexecuted pending the documented Phase 3.14 acceptance.
# Phase 7 document and report access

Document issue/finalize and schedule acknowledgement RPCs require the active owner. Direct authenticated document writes and deletes are revoked; RLS restricts document metadata and conflict acknowledgement rows to active owners. The private document storage policies scope object paths to the authenticated owner's UUID. PDF preview/download routes verify owner access on every request and stream private bytes with no-store headers. CSV and PDF report routes also require the owner guard and validate date input. CSV formula cells are escaped.

Migration 016 is prepared but has not been run. The effective hosted RLS, Storage policy and unauthorized download denial remain unverified until the owner runs the verifier and a two-session access check.

## Phase 8 browser and notification boundary

The service worker caches only the generic offline page and public icons. It does not cache app HTML/RSC/API responses, Supabase responses, identity state, private documents or financial information. Push subscription endpoints and encryption keys are not readable by authenticated clients; owner-only RPCs return device labels and masked endpoint hosts. The Edge Function uses the hosted service role, VAPID private key and a separate worker token from protected secrets. Cron reads the worker token from Supabase Vault. A deployment must not start until migration 016 is verified, then 017 is reviewed and installed. No hosted worker or Cron is configured by this code change.

## Phase 13 local hardening

- Workspace permission-RPC errors now deny all roles, including Super Admin. The workspace layout no longer synthesizes every permission when the permission-list RPC fails.
- High-impact Phase 12.4 actions previously checked `auth_time`, which can predate the new TOTP challenge. Forward migration 028 checks a recent `totp` entry in the JWT `amr` claim, requires AAL2, limits it to five minutes with a small future-clock allowance, and preserves owner-only execute grants. Migration 028 is prepared but not hosted.
- Cookie-authenticated upload and document POST routes reject a mismatched browser Origin and parse bodies under explicit byte limits before file processing. Next Server Actions keep the documented 1 MB body ceiling.
- The enforced CSP uses a fresh nonce; `script-src` has no `unsafe-inline`. `style-src-attr` permits Carbon inline style attributes. `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN` preserve the app's same-origin PDF preview.
- The service worker displays fixed generic push text regardless of payload fields. The backup script now archives every private Supabase Storage bucket discovered at run time, rather than only the bill bucket.
- All changes are local. Hosted Auth settings, RLS, Storage policies, migrations 027/028, the scheduled backup, and restoration remain unverified.
