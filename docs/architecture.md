# SLA_CRM Architecture

## Application shape

SLA_CRM is a modular monolith in one Next.js App Router application. Pages and shared layouts use Server Components by default. Interactive Carbon controls, theme state, responsive navigation, form state, network status and safe local draft recovery use Client Components at narrow boundaries. Phase 2 uses the existing Supabase Cloud project directly; Docker and local PostgreSQL are outside the approved workflow.

```mermaid
flowchart TD
    Browser[Browser: Carbon UI, theme, operational workflows] --> AppRouter[Next.js App Router]
    AppRouter --> Shell[Protected workspace shell: live active profile]
    Shell --> Features[Feature modules: dashboard, bookings, customers, finance]
    Features --> Pure[Pure validation, formatting and draft allowlist utilities]
    Features --> Services[Server actions and service layer]
    Services --> Supabase[Hosted Supabase Auth, Postgres, Storage]
```

## Current implementation boundaries

- `src/app`: root document and nested `(workspace)` route/layout segments.
- `src/components`: shared Carbon-based shell and reusable UI states.
- `src/features/bookings`: live booking form, exact summary, owner-authorized confirmation/payment/lifecycle actions and payment history.
- `src/features/settings`: versioned owner business policy editor, policy status/history and Cash, Bank and UPI account management.
- `src/features/customers`: customer validation, audited server actions, directory and archive controls.
- `src/lib/money`: exact decimal booking, collection, allocation, refund and synthetic earned-revenue calculations.
- `src/features/drafts`: allowlist serialization and IndexedDB adapter. No server code or auth dependency.
- `src/features/dashboard`: owner-authorized customer, booking and session queries. The owner dashboard has a small PostgreSQL summary RPC; the owner supplied hosted verification for migration 023 and its grants/MFA guard. The existing read-model fallback remains if the RPC fails. Financial totals remain provisional where the documented allocation decision is unresolved.
- `src/lib/format`: Indian currency, number, date and time presentation helpers.
- `src/styles`: shared Sass rules. Carbon owns component styling and theme tokens.

Phase 3 replaces customer, booking and session demonstration flows with owner-authorized Supabase reads and writes. Drafts persist through `save_booking_draft`; confirmations and advances use a separate atomic RPC. Versioned policy snapshots attach to confirmed bookings. Payment, refund, cancellation, reversal and session-completion RPCs recalculate and validate in PostgreSQL. The draft adapter remains an explicit allowlist of non-sensitive session fields.

## Phase 2 security and data flow

- `src/proxy.ts` refreshes Supabase SSR cookies with signature-verified `getClaims()`. Protected server work retains `getUser()` so Auth can enforce session revocation, then reads the active profile and live database permission. React `cache()` deduplicates matching checks only inside the current Server Component request; every later request repeats the Auth/profile/permission checks. Owner operations retain the database and server-side AAL2 checks.
- Login, logout, password recovery and reset use Supabase Auth. MFA enrollment and challenge verification use TOTP. Dashboard Auth settings must disable public signup; no registration route exists.
- The browser receives only the Supabase publishable key. SQL functions run with a fixed empty `search_path` and recheck owner/AAL2. RLS and restricted storage policies are defined in migrations; their full non-owner runtime behavior still requires isolated hosted tests.
- Business-settings and financial writes use restricted database functions with mutation-request keys/hashes and transactional audit/history records.
- The app reads `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_APP_URL` from `.env.local` locally and protected deployment environment variables in Vercel. No secret appears in tracked source.
- The hosted migration workflow and owner bootstrap are in `docs/supabase-cloud-setup.md`; backup and restoration responsibilities are in `docs/backup-recovery.md`.

## Phase 6 release boundary

- Vercel and the existing Supabase Cloud project remain the production targets. This repository contains no local database requirement.
- `supabase/manual/phase_6_database_audit.sql` and `phase_6_database_verify.sql` are read-only diagnostics. They inspect marker/object parity, catalog definitions, RLS/grants, storage, policy availability, and posting gates without changing hosted state.
- The current release is blocked until isolated owner/non-owner workflows, Phase 3.14 booking acceptance, Phase 4/5 financial acceptance, and a complete database plus private-object restore rehearsal pass.
- The full finance read model still pages historical rows for reports and as a dashboard fallback. Migration 023 adds an owner/MFA-only dashboard summary RPC, but hosted SQL review and synthetic financial parity verification are required before relying on it as the normal path.
- `SLA_PERF_LOG=1` enables redacted server Supabase request timing. It logs operation labels and durations only; request bodies, query values and private object paths are omitted.
- Chart CSS is scoped to chart-bearing component routes, while protected shell navigation opts out of automatic multi-route prefetch.
- Baseline response security headers are configured in `next.config.ts`. A nonce-based CSP and same-origin, no-store behavior for HTML/session responses are applied in `src/proxy.ts`. Public routes use dynamic rendering to receive the request nonce; hosted CSP behavior and production latency remain owner/staging checks.

## Phase 3 data flow and boundaries

- Customer actions validate with Zod, hash a mutation request, and call owner-only SQL functions for create, update and archive. Customer search, sort and pagination run in a restricted SQL function; customer phone numbers are not unique.
- Booking drafts validate in the Server Action and are written through a security-definer database function. PostgreSQL independently validates rows and recomputes numeric totals. Confirm Booking saves a draft, then calls an atomic confirmation RPC that locks it, snapshots policy/terms and optionally inserts one advance. A zero advance creates no movement.
- Existing confirmed/in-progress overlap blocks confirmation until rescheduled. Later payments, linked reversals, case-by-case cancellations/refunds and session completion are append-only/idempotent RPC operations. UPI and bank transfer require a bank account; Cash requires a cash account.
- Migration 012 stores append-only business policy versions and policy snapshots. GST remains disabled. The owner confirmed the percentage-discount basis is the full pre-discount subtotal. Allocation of shared charges/discounts across sessions remains unresolved, so completion does not post session earned revenue yet.
- Migrations 011–013 and nine generated SQL Editor stages are prepared locally. Hosted schema history, migration application and owner RLS/payment tests remain unverified; review `supabase/tests/phase3.12-preflight.sql` and `supabase/tests/phase3.13-preflight.sql` before any installation.
- `get_business_policy_status()` is the source for the settings status panel and booking form. Confirmation stays disabled unless the hosted status reports `verified`; no client-side override exists. The local code explains the immediate gate, but the hosted cause remains unknown until an authenticated status response and migration history are reviewed.
- Payment account secrets stay in a no-direct-grant bank detail table. Owner-only RPCs return masked details to lists and the full account number only to the authenticated Super Admin edit flow. UPI IDs point to a real bank account and never create a second balance.
- Confirmation now uses `confirm_booking_with_payment_details()` to save/refresh the booking, sessions and menu, confirm it, insert an optional advance and attach payment metadata in one PostgreSQL transaction. A zero advance inserts no movement. Subsequent receipts use the matching details-aware RPC.
- The private `payment-artifacts` bucket accepts owner/MFA scoped QR and proof uploads through `/api/payment-artifacts`, with file size and signature checks. Staged-file cleanup code exists as an Edge Function, but deployment and scheduling are still manual and unverified.

## Theme flow

An inline pre-hydration initializer reads the allowlisted theme preference and system color scheme, then sets Carbon's `cds--g10`/`cds--g100` class on the document element. A Client Component owns the preference UI and storage updates. `system`, `g10`, and `g100` are the only values. If storage is unavailable, the preference stays in memory and system mode follows `prefers-color-scheme`.

## Phase 9 access boundary

`requireActiveProfile()` checks the current Supabase Auth identity and active profile for the shared shell. `requireOwner()` preserves the existing Super Admin and AAL2 boundary for Phase 2–8 workflows. `requirePermission()` calls the database's live permission evaluator for new role-aware flows. This prevents an ordinary role from inheriting owner-only RPC behavior through the new workspace shell.

Migration 018 adds permission templates and overrides, one-hour invitations, explicitly verified worker links, and limited Admin/Staff dashboard RPCs. Accountant read policies are permission-checked at query time. Existing mutations, exports, document downloads and notifications have not all been migrated to this permission model and remain owner-only or incomplete. Do not use the role registry alone as evidence that every feature is available to each role.

## Draft flow

Only `mealType`, `date`, `startTime`, `endTime`, `expectedPlates`, and `billablePlates` for each session cross the IndexedDB boundary. Customer identity/contact, venue, pricing, notes, menus and all other fields are excluded by an explicit serializer. A versioned envelope expires after 24 hours. Malformed, unsupported, expired, or wrong-identity data is discarded. Storage errors are surfaced in the UI. No service worker or financial write queue is introduced.

## Phase 1 route and UI structure

- The `(workspace)` route group provides the shared Carbon shell, sidebar, page spacing and route loading state.
- `src/features/dashboard` contains explicitly synthetic summary and table data; it performs no business calculations.
- `src/features/bookings` owns the UI-only one-booking-to-many-sessions prototype, Zod schema and React Hook Form state.
- `src/components/page-layout.tsx` owns shared page, summary, state and form-section components; specialized shell, table, search, amount and modal components have focused files.
- `src/lib/format` formats INR without floating-point arithmetic and renders Indian date/time values in the Asia/Kolkata timezone.

## Phase 4 shared booking and wage flow

Outside Vanta uses the same customer, booking, session, menu, payment-account, and customer movement records as regular catering. `booking_type` distinguishes the event; the form's staff rows are sent to owner-only booking RPCs and linked to session client references. A worker-day is a separate row from an Auth profile and may link to multiple same-date sessions.

Wage incurrence creates one `expenses` row for the worker-day. Salary movements use the existing `money_movements` ledger and point to that expense; payment metadata is stored separately and is not a second settlement ledger. Exact-decimal wage summaries separate agreed, incurred, paid and pending amounts. An audited adjustment records before/after values. The private feature gate is checked in PostgreSQL and defaults off until Phase 3.14 owner acceptance passes.

The Outside Vanta, regular booking, and staff payment pages read only owner-authorized records. Hosted migration 014, RLS behavior, and gate activation are not verified or applied by this workspace.
## Phase 8 PWA, notifications and budgets

The PWA shell uses the App Router manifest, a static public service worker and a generic offline document. Sensitive app routes and APIs are network-only. Notification preference/device actions require the active owner and MFA; scheduled delivery runs in a Supabase Edge Function using a protected worker token. Budget reads use owner RLS and summary RPCs; revisions and approval are owner/AAL2 RPCs. Budget totals and expense timing come from PostgreSQL numeric(16,2). Migration 017 depends on hosted migration 016 and remains prepared until both hosted prerequisites and owner acceptance are verified.

## Phase 10 prepared financial controls

Migration 021 adds append-only financial period closure/reopening events and explicit multi-booking expense allocation revisions. Close/reopen/allocation operations require an active Super Admin at AAL2 and continue to respect the Phase 5 gate. Database triggers reject writes dated in closed periods. Archived-customer restoration is a soft recovery operation; customer, booking and payment history is retained. Quotation revision numbers increment under a booking row lock. These SQL objects are prepared locally only and do not count as hosted installation or financial acceptance. XLSX report downloads use the same owner-authenticated read model as CSV and preserve money values as text.
