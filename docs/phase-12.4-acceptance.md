# Phase 12.4 — Super Admin Record Management

Status: **OWNER-SUPPLIED HOSTED STRUCTURE CONFIRMS 026–028; SYNTHETIC LIST/DELETE WORKFLOW PENDING**

Migration `20261229002600` and its original 17 read-only checks were owner-reported. After the earlier HTTP 400 from `get_record_lifecycle`, owner-supplied verifier output now shows markers 026, 027, and 028. The returned RPC definition wraps the union and orders by `lifecycle_rows.removed_at desc`. The current runtime list and permanent-delete flows still need a synthetic-record check.

The owner later reran the 026 installer and received its expected P0001 guard because Phase 12.4 objects already exist. That transaction stopped before reinstalling objects; do not rerun 026 or 027. Owner-supplied output confirms marker 028 and the helper definition: active owner, AAL2, recent TOTP `amr` timestamp, `anon_execute=false`, and `authenticated_execute=true`. The actual permanent-delete result remains unverified.

## Implemented scope

| Area | Implementation | Local evidence | Hosted / browser status |
|---|---|---|---|
| Owner permissions | Nine protected permission codes are owner-only and included in Super Admin defaults. Server actions and RPCs check authorization; non-owner overrides are denied by the existing permission function. | Permission unit tests; migration assertions | Owner-supplied verifier: owner-only permissions and non-owner role assignment checks passed; behavioral cross-role denial not run |
| Archive, Recycle Bin and restore | Shared lifecycle registry with single and bulk previews/actions; reason, actor, timestamp, state and dependency snapshot are stored. | TypeScript and source tests | Synthetic owner workflow not run |
| Customers | Legacy customer archive columns and recovery workflow sync into lifecycle state. Active booking creation against archived customers is blocked with row-lock protection. | Migration/source review | Archive, restore, payment settlement and report parity not run |
| Bookings and sessions | Completed/cancelled events can be archived; active bookings require cancellation first. Permanent deletion is limited to dependency-free draft bookings and eligible scheduled sessions. | Migration dependency guards; action menus | Concurrent posting and synthetic deletion checks not run |
| Staff and suppliers | Planned staff assignments and unreferenced suppliers can be deleted permanently after recycle-bin review. Other records remain recoverable or retained. | Migration dependency guards; menu integration | Hosted dependency and RLS checks not run |
| Expenses and bills | Expenses remain financial history. Bills can be moved to the Recycle Bin and restored; the final active bill sets a missing-bill reason. Replacement is permission checked and audited. | API/server/RPC checks; list and detail integration | Upload/replace/remove and storage verification not run |
| Payment proof | Recycle Bin state controls owner Storage reads for customer and salary proof paths. Posted movement and attachment rows are retained. | Migration policy assertions | Owner-supplied verifier reports the lifecycle-aware Storage policy and private bill bucket checks passed; actual access tests not run |
| Issued documents and profiles | Issued documents and user/Auth profiles are retained; existing profile deactivation remains the user lifecycle workflow. | Dependency guards | Owner acceptance not run |
| Budgets | Draft budget deletion is allowed only with no revision/alert history; approved budgets and audit history are retained. | Migration dependency guards | Synthetic budget lifecycle not run |
| Financial corrections | Booking, finance, opening-balance and staff salary reversal RPCs check `financial.reverse`, remain linked/idempotent, and preserve period guards. The UI displays original INR value and correction effect. | Permission unit test; source and SQL review | Ledger reconciliation and closed-period tests not run |
| Bulk cleanup | Explicit IDs only, maximum 100, per-record preview, atomic operation, recent AAL2 verification and typed `DELETE` for permanent deletion. | Source and migration review | Hosted MFA and mixed-dependency tests not run |
| Audit and storage retention | Audit rows cannot be updated/deleted through ordinary controls. Lifecycle does not purge evidence. Existing seven-day orphan cleanup retains all referenced objects. | Migration review; read-only verifier | Owner-supplied verifier reports the audit immutability check passed; worker deployment/schedule and cleanup behavior remain unverified |

Owner-supplied preflight count output: 0 archived customers to backfill, 11 existing audit events, and 0 private bill objects referenced by records. These counts do not substitute for the full prerequisite readiness output.

## Route integration

- `/customers` and customer detail
- `/bookings`, booking detail, Outside Vanta directory/detail, meal sessions and staff assignments
- `/finance/expenses`, expense detail, `/finance/bills`, supplier list, and transaction detail
- `/documents` and document subtype lists
- Budget history
- `/settings/recycle-bin`

The shared Carbon record menu supports view, edit where the route exists, archive, move to Recycle Bin, restore, and eligible permanent deletion. Customer, supplier, expense and bill lists support scoped page selection. Recycle Bin supports type/date/search filters and restore/permanent deletion; bulk controls only submit selected rows of a single record type.

## Intentional retention rules

- Posted expenses, money movements, payment details, payment proof, bill records, issued document snapshots, inactive user/Auth identities, and audit events are not physically deleted by record management.
- Bill and payment objects remain in private Storage while referenced by attachment/payment tables. The existing orphan cleanup worker may delete only objects older than seven days that have no database reference. The worker has not been deployed or scheduled from this workspace.
- Duplicate customer merging is optional in the request and is not implemented. Deleting a customer with booking, payment or document dependencies is blocked; archive preserves settlement access.

## Verification matrix

| Check | Result |
|---|---|
| TypeScript | PASS — `tsc --noEmit` |
| ESLint | PASS — ESLint 10.17.0, no warnings |
| Unit tests | PASS — 116 passed; 31 hosted cases skipped |
| Integration tests | Local run skipped 31 hosted cases; owner separately supplied hosted read-only verifier output with 17 of 17 checks passing |
| Public Playwright E2E | PASS — 158 passed; 6 owner-only Phase 12 checks skipped |
| Isolated responsive UI audit | PASS — 238 full-suite checks plus 4 targeted record-action menu checks across Chromium/Firefox, both themes and the UI harness sizes |
| Production build | PASS — Next.js 16.5.3 webpack build |
| Hosted schema/security verification | Owner-supplied verifier output: migration marker 026 present; 17 of 17 read-only checks passed. The assistant did not independently connect to Supabase |
| Recycle Bin RPC definition | OWNER-SUPPLIED PASS — marker 027 present; wrapped `removed_at` ordering and grants returned |
| Recent owner MFA helper | OWNER-SUPPLIED PASS — marker 028 present; AAL2 and recent TOTP AMR timestamp; anon denied/authenticated granted |
| Synthetic list/delete runtime | PENDING — current page load and deletion outcome not supplied |
| Audit immutability trigger | OWNER-REPORTED PASS — `audit_logs_immutable` is enabled (`tgenabled = O`) |
| Hosted structural verifier | OWNER-SUPPLIED PASS for queried markers and function definitions; broader RLS/Storage/role checks remain separate |

## Owner verification steps

1. Structural checks are now owner-reported as passing. Keep the output with the acceptance record; the combined verifier can show only its final result set in the editor UI.
2. Do not rerun repair 027: its guarded P0001 result says it is already installed. Do not rerun migration 026. If marker/function output disagrees, stop and review the hosted schema before any write.
3. Confirm `GET /settings/recycle-bin` succeeds, then run `supabase/manual/verify_phase12_4.sql` and `supabase/tests/phase12_4_security_verification.sql`.
4. With an isolated synthetic owner record, reauthenticate with a fresh TOTP and verify permanent deletion; then test anonymous/non-owner denials, dependency rejection, audit preservation and unchanged financial reports.
5. Verify the existing private-object orphan cleanup worker and its seven-day/reference checks in an isolated environment. Do not use real business records for destructive acceptance.

The phase remains short of full acceptance until the verifier output, current RPC behavior, synthetic owner/non-owner workflows and cleanup-worker behavior are verified, and required owner review is recorded.
