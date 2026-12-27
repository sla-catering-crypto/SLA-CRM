# Security Design and Verification

## Boundaries

- Supabase Cloud is the only Auth, database and Storage backend. `.env.local` stays ignored, `.env.example` contains placeholders, and no service-role key is exposed to browser code.
- Workspace pages and server actions require the live Auth user, an active Super Admin profile and MFA AAL2. SQL security-definer functions repeat owner/AAL2 checks and use an empty `search_path`.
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

## Phase 5 finance and bill controls

Finance read routes require the active Super Admin owner. Financial Server Actions use owner/AAL2 validation and Zod parsing, then call security-definer database RPCs that independently check `private.active_owner()`, policy-approved methods, active account type, idempotency request keys, row locks, payment limits and the Phase 4/Phase 5 gates. Direct authenticated table mutation privileges are revoked. Expense, movement and adjustment history is preserved; corrections use linked reversals or an audited adjustment record.

The `sla-private-bills` bucket is private with an owner-folder-scoped policy. The Node route checks the session and AAL2, enforces 10 MB and permitted MIME signatures, uses random storage names and SHA-256 metadata, and returns short-lived signed URLs only after owner authorization. Posting gate status is checked by controls and RPCs. The Phase 5 gate is initialized false. No gate was enabled or hosted data written in this workspace session.

Read-only ACL/RLS/storage checks are in `supabase/manual/verify_phase5.sql`. Hosted RLS denial tests, owner concurrency, bill upload/download and signed URL expiry remain unverified. The orphan cleanup Edge Function is not deployed or scheduled.

## Phase 4 owner-only staff and wage controls

Worker rows are daily booking records and do not create Auth users. Staff assignments, session links, wage expenses, adjustment history and payment metadata have RLS enabled with owner-only read policies. Authenticated direct insert/update/delete privileges are revoked; booking and wage writes are restricted to owner/MFA checked security-definer RPCs. RPCs validate active accounts, policy-allowed payment methods, exact paise amounts, assignment state, idempotency keys, duplicate bank/UPI references, and remaining wage balance. Salary payments are serialized on the wage expense row and reversals are linked ledger movements.

The Phase 4 private posting gate is inserted false. It is checked by the database RPCs and the Outside Vanta UI. No UI setting can enable it. SQL Editor verification reads the active policy record because its session is not an authenticated owner; the owner-only status RPC and business workflow must be checked in the application. The prepared gate-enabling script remains unexecuted pending the documented Phase 3.14 acceptance.
