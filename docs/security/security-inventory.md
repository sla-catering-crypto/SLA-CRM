# Security Inventory

## Application boundaries

| Surface | Source | Current boundary |
|---|---|---|
| Public pages | `/login`, `/forgot-password`, `/reset-password`, `/mfa`, `/access-denied`, `/auth/accept-invitation`, `/auth/setup-password` | No public registration page. Passwords stay with Supabase Auth. Recovery/callback destinations are fixed allowlisted paths. |
| Workspace pages | 70 App Router page modules in `src/app/(workspace)` and public auth folders | Workspace layout checks a live active profile; Super Admin paths retain `requireOwner()`/AAL2. Per-page and data paths retain their own guards. Legacy Phase 2–8 mutations remain owner-only. |
| Business route families | `/`, `/bookings[/new|/[id]|/[id]/edit]`, `/budgets[/new|/analysis|/history|/[id]]`, `/calendar`, `/customers[/new|/[id]|/[id]/edit]`, `/documents[/confirmations|/quotations|/receipts|/view/[id]]`, `/finance` and its account/allocation/bill/expense/monthly/outstanding/owner/payment/period/staff/supplier/transaction routes, `/notifications`, `/outside-vanta[/new|/staff-payments|/[id]|/[id]/edit]`, `/reports[/[report]]`, and `/settings` with activity, policies, devices, install, notifications, payment accounts, profile, recycle bin, roles, sessions, system and user-management routes. | Page routes are not API authorization. Independent server and database guards are required and present for current owner operations. |
| Route Handlers | `POST /api/documents/issue`; `GET /api/documents/[id]`; `POST/GET /api/expense-bills[/[id]]`; `POST /api/payment-artifacts`; CSV/XLSX/PDF report GET routes; `GET /auth/callback` | Owner/AAL2 on sensitive documents, uploads and exports; callback only exchanges an Auth code and selects a fixed destination. POSTs now check Origin and bounded bodies where applicable. |
| Server Actions | 16 modules: auth, bookings, budgets, customers, finance, finance allocations, periods, notifications, records, business settings, payment accounts, Phase 5 acceptance, policies, staff, users, session management | Each domain module validates input and uses owner/profile/permission checks. Auth login/recovery are deliberately public actions with generic errors. Session revocation requires active profile and AAL2. |
| Supabase clients | `lib/supabase/browser.ts`, `server.ts`, `admin.ts` | Browser/server SSR clients use publishable key. Admin client imports `server-only`, requires `SUPABASE_SECRET_KEY`, and disables persisted auth state. No service-role key is used in browser code. |
| PostgreSQL | 28 local migrations; 54 declared tables; 139 declared function names | RLS, grants, `SECURITY DEFINER`, search paths and policies require the read-only hosted catalog verifier. Owner supplied marker 026 checks are not independent hosted evidence. |
| Storage | `payment-artifacts`, `sla-private-bills`, `sla-private-documents` | Migrations declare private owner-scoped access. Upload routes validate signatures/size; downloads use owner checks and short-lived signed URLs or no-store PDF streams. Runtime non-owner denial remains unverified. |
| Edge Functions | `cleanup-payment-artifacts`, `phase8-notification-worker` | Not deployed/verified here. Cleanup uses private token and server secret. Notification worker requires a separate high-entropy worker token and server VAPID key. |
| Jobs | GitHub Actions encrypted backup schedule; Supabase notification worker/Cron | Backup schedule is opt-in and disabled. Notification worker/Cron deployment is unverified. |
| Browser state | `public/sw.js`, theme/navigation localStorage, safe draft IndexedDB | Worker caches offline page/icons only. Draft serializer allowlists six nonsensitive session fields, scopes by identity and expires after 24 hours. No finance records or tokens are intentionally persisted. |
| Exports/documents | CSV, XLSX, PDF reports; generated quotation, confirmation and receipt PDFs; WhatsApp preview | Owner guards on reports and document handlers; CSV formula cells escaped; WhatsApp is a user-reviewed external link, not an automatic send. |

## Data classification

| Class | Examples | Handling |
|---|---|---|
| Public | Static icons, offline shell, app title, publishable Supabase key, VAPID public key | May be served publicly. |
| Internal | Role templates, aggregate navigation state, generic notifications and operational settings | Active-profile/permission checks; do not log payloads. |
| Confidential | Customer name/mobile/venue, staff assignment, user profiles, generated customer documents | Owner or explicit role scope, RLS, no public Storage, no-store private responses. |
| Financial | Payment methods/references, balances, expenses/bills, wages, bank details, budgets, account movement history and exports | Exact-decimal server/database writes, owner guards, RLS and append-only corrections. Hosted behavior is not fully verified. |
| Authentication-sensitive | Passwords, Auth cookies/tokens, TOTP factors/codes, service/secret keys, VAPID private key, worker token, backup key and database URL | Never log or commit. Only `.env.local` is used locally; it is ignored. Report only variable names. |

## Local schema inventory

Tables are grouped by domain; the exact hosted catalog query is in `supabase/manual/phase13_security_verification.sql`.

- Foundation/access: `app_schema_versions`, `profiles`, `app_roles`, `app_permissions`, `app_role_permissions`, `user_permission_overrides`, `user_invitations`, `worker_profile_links`, `user_preferences`, `business_settings`, `audit_logs`, `mutation_requests`, `private.feature_gates`, `private.financial_posting_gate`.
- Customers/bookings: `customers`, `bookings`, `booking_sessions`, `booking_menu_items`, `booking_status_history`, `booking_adjustments`, `booking_staff`, `booking_staff_sessions`, `schedule_conflict_acknowledgements`.
- Payments/accounts: `accounts`, `money_movements`, `money_movement_payment_details`, `bank_account_details`, `upi_payment_accounts`.
- Expenses/finance: `suppliers`, `expenses`, `expense_categories`, `expense_items`, `expense_attachments`, `expense_adjustments`, `expense_allocations`, `expense_booking_allocation_sets`, `expense_booking_allocations`, `staff_salary_payment_details`, `account_reconciliations`, `account_reconciliation_revisions`, `monthly_budgets`, `budget_allocations`, `budget_revisions`, `budget_alerts`, `financial_period_closures`.
- Documents/notifications/administration: `customer_documents`, `notifications`, `notification_preferences`, `notification_jobs`, `notification_deliveries`, `push_subscriptions`, `phase5_acceptance_runs`, `record_lifecycle`.

## Third parties and environment

- Supabase Cloud Auth, Postgres, Storage, SQL RPCs, Edge Functions and Cron.
- Vercel/Next.js app host; GitHub Actions for the currently disabled backup workflow.
- IBM Carbon font CDN (`1.www.s81c.com`); Web Push provider endpoints and user-initiated WhatsApp preview links.
- Tracked configuration names: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_APP_URL`, `SUPABASE_SECRET_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `SLA_PERF_LOG`.
- Backup-only names: `PGDATABASE`, `SUPABASE_SERVICE_ROLE_KEY`, `BACKUP_ENCRYPTION_KEY`, `BACKUP_DIR`, GitHub variable `SLA_BACKUP_ENABLED`, and private worker token. No secret values are recorded here.

## Requirements checklist

- [x] Public and protected routes, Route Handlers and Server Action modules inventoried.
- [x] Supabase client boundaries, Edge Functions, jobs, service worker, exports and administrative operations identified.
- [x] Data classes and expected owner/profile/permission boundaries documented.
- [x] Read-only hosted verifier prepared for RLS, table grants, views, function grants/search paths, Storage buckets/policies and audit trigger.
- [ ] Hosted configuration, all-role direct access tests and privileged Auth settings verified by owner.
- [ ] Backup job, failure alert and isolated restore verified.
