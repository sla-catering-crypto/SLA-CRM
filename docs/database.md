# Database Design Baseline

The logical model below records the intended booking and finance relationships. Supabase Cloud migrations 001–010 prepare the Phase 2 security foundation; migration 011 creates Phase 3 customer, booking, session, menu and payment-ledger tables; migration 012 adds versioned business policies and owner-only financial operations; migration 013 adds policy status/initialization, payment-account details and payment metadata. The owner supplied read-only hosted outputs reporting markers 011–015 and required counted objects present. This workspace did not freshly connect to Supabase; use the Phase 6 read-only scripts for a current independent check.

## Booking-to-session relationship

```mermaid
erDiagram
    CUSTOMER ||--o{ BOOKING : places
    BOOKING ||--|{ BOOKING_SESSION : contains
    BOOKING_SESSION ||--o{ BOOKING_MENU_ITEM : has
    BOOKING ||--o{ MONEY_MOVEMENT : receives
    BOOKING ||--o{ BOOKING_STAFF : assigns
    BOOKING ||--o{ QUOTE_VERSION : snapshots
    BOOKING ||--o{ EXPENSE_ALLOCATION : receives
    BOOKING_SESSION ||--o{ EXPENSE_ALLOCATION : matches

    CUSTOMER {
        uuid id PK
        text customer_code UK
        text name
        text normalized_mobile
    }
    BOOKING {
        uuid id PK
        uuid customer_id FK
        text booking_code UK
        text booking_type
        text default_venue
        numeric shared_vehicle_charge
        numeric shared_discount
        text status
        int revision
    }
    BOOKING_SESSION {
        uuid id PK
        uuid booking_id FK
        date service_date
        timestamptz starts_at
        timestamptz ends_at
        text meal_type
        text pricing_mode
        int expected_plates
        int billable_plates
        int served_plates
        numeric rate
        numeric fixed_fee
        numeric agreed_total_snapshot
        text completion_status
    }
    BOOKING_MENU_ITEM {
        uuid id PK
        uuid booking_session_id FK
        text item_name
    }
    MONEY_MOVEMENT {
        uuid id PK
        uuid booking_id FK
        text movement_type
        numeric amount
        date transaction_date
        uuid request_id UK
    }
    BOOKING_STAFF {
        uuid id PK
        uuid booking_id FK
        date work_date
        numeric agreed_salary
    }
    QUOTE_VERSION {
        uuid id PK
        uuid booking_id FK
        int revision
        jsonb calculation_snapshot
    }
    EXPENSE_ALLOCATION {
        uuid id PK
        uuid booking_id FK
        uuid booking_session_id FK
        numeric amount
    }
```

Booking owns customer identity, default venue and shared charges. Each session independently owns schedule, menu, plate counts, pricing and completion. Session-specific fields must not be copied to booking. Payments are booking-level ledger movements; a shared advance is not divided across sessions. All INR amounts are PostgreSQL `NUMERIC(16,2)`; APIs use decimal strings. Future allocations must validate that each allocated session belongs to the referenced booking.

## Phase 3 migration 011

The migration creates `customers`, `bookings`, `booking_sessions`, `booking_menu_items`, `accounts`, `money_movements`, `booking_status_history` and `booking_adjustments`. It reuses Phase 2 `profiles`, `audit_logs`, `mutation_requests` and `app_schema_versions`. It also creates private readable-code sequences and a legacy posting gate, initially `false`. Migration 012 leaves that legacy switch false; the new owner RPCs use versioned policy records instead.

All Phase 3 tables have RLS enabled. Authenticated direct mutation grants are revoked. Owner-only reads use `private.active_owner()`; customer and draft writes use owner-checked, audited RPCs. Posted movement/status/adjustment history has immutable update/delete triggers. `save_booking_draft` checks the request key/hash and optimistic booking revision, independently computes numeric pre-tax totals, stores session/menu data and returns overlap warnings atomically.

## Phase 3.12 migration 012

Migration 012 adds append-only `business_policy_versions`, effective-date lookup, policy audit history, `discount_type`, policy version/snapshot fields and owner-only RPCs for policy changes, receiving accounts, booking confirmation with optional advance, multiple payments, linked reversals, case-by-case cancellation/refund and session completion. The functions use `private.active_owner()` and the mutation-request table; direct financial writes remain revoked. New confirmation snapshots preserve the applied policy and pre-tax terms. GST collection and tax invoices are fixed off; activating GST is rejected until accountant-reviewed configuration and another migration exist.

`supabase/tests/phase3.12-preflight.sql` is read-only. Run it first and review schema versions, existing booking counts, columns, RLS and policies. Stop if a table/version state differs from the migration prerequisites. Do not rerun stages against an already-installed object set. The generator emits six ordered SQL Editor scripts: `install_phase3.sql`, `install_phase3_part2.sql`, then `install_phase3_part3.sql` through `install_phase3_part6.sql`. Parts 1–2 install migration 011; parts 3–6 install migration 012. Each script is below the observed SQL Editor cutoff. The 011 marker appears only in part 2 and the 012 marker only in part 6. Phase 3.13 adds the marker in part 9. If a stage fails after earlier stages committed, do not rerun prior stages; inspect the error and hosted state, then continue with the failed stage after review. `supabase/tests/phase3-policy-checks.sql` is the read-only security assertion for a completed Phase 3.13 installation; run it after installer part 9.

The owner confirmed percentage discounts apply to food, vehicle and additional charges together, with deterministic half-up paise rounding. Session-level earned-revenue allocation for shared charges and discounts remains unapproved. The SQL cancellation function rejects cancellation after a completed session when shared charges or a discount are present, because it cannot establish a correct retained amount without that allocation decision.

## Phase 3.13 migration 013

Migration 013 adds `bank_account_details` with no direct client grants, masked account-list responses, owner-only edit RPCs, payment-account defaults/status, one-time opening-balance movements, UPI configurations linked to actual bank accounts, and append-only `money_movement_payment_details`. Account balances and confirmation totals cross the JSON API as decimal strings, not JavaScript numbers. UPI has no ledger balance. UPI and bank receipts both post once to their selected bank account. Opening balances use `money_movements` with a null booking and type `opening_balance`; they are not revenue and cannot be entered twice. Corrections use linked reversals.

`confirm_booking_with_payment_details()` wraps draft/session/menu writes, confirmation, an optional initial advance and payment metadata in one transaction. Later receipts use `record_booking_payment_with_details()`. The methods validate active account type, linked active UPI account, payment date/time, transfer method, transaction reference, proof ownership and duplicate references. Legacy RPC grants are revoked from authenticated users after the wrappers are installed.

The read-only first step is `supabase/tests/phase3.13-preflight.sql`. Review it alongside `supabase/tests/phase3.12-preflight.sql` and the existing migration rows before choosing any installer stage. If both migrations 011 and 012 are absent and their prerequisites match, review and run parts 1–6 in order. If either is present, or objects and markers disagree, stop and map the exact missing stage before continuing; never rerun committed parts. Run Phase 3.13 parts 7, 8 and 9 in order only after 011/012 are present and the 013 objects are absent. Files are `supabase/install_phase3_part7.sql`, `...part8.sql` and `...part9.sql`. The migration marker is written only by part 9. Inspect hosted state after any error. No hosted stage was run by this workspace session.

After an authorized installation, rerun the read-only preflight and `supabase/tests/phase3-policy-checks.sql`. Then, in the MFA-complete owner application, verify the policy status, confirm that Cash/UPI/Bank Transfer are listed, and run only synthetic account/payment scenarios. The owner-only status RPC cannot be meaningfully checked from an anonymous SQL Editor session; use the application as the verified owner. The database SQL and HTTP upload route have not been exercised against hosted Supabase in this session.

## Phase 3.14 hosted repair and owner-reported status

An earlier hosted diagnostic reported `business_policy_versions`, business-policy RLS, policy/booking/payment RPCs, and `payment-artifacts` missing. Later owner-supplied results reported the Phase 3 requirements present, markers 011–013 reconciled, and subsequent Phase 4/5 object and marker checks present. Treat the earlier missing-object output as historical, not current. Do not rerun the repair/install scripts based only on that earlier error.

The latest owner-provided structural results do not prove that an authenticated owner can confirm and reload zero-advance or payment-enabled bookings. The Phase 6 SQL files are read-only and are prepared to recheck current object/marker parity. They have not been executed in this workspace. No hosted mutation or booking was performed here.

Generated Supabase TypeScript types remain pending because authenticated schema introspection is unavailable. Do not claim complete schema parity from the owner-shared output alone.
## Phase 5 migration 015

Migration `20261227001500_015_phase5_finance_expenses_and_reconciliation.sql` reuses the existing expense and movement ledgers. It adds supplier/category/item/attachment/allocation and account-reconciliation tables, extends expense and movement metadata/types, recalculates account balances, adds owner-only reads and private bill storage rules, and installs atomic idempotent RPCs for purchase, settlement, supplier, owner movements, transfers, reconciliation and reversal. It reuses the `private.feature_gates` table created by Phase 4 and adds the Phase 5 gate row as false without changing the Phase 4 row. A final database check verifies required tables, RPC signatures, table RLS, direct permissions and the private bill bucket before adding marker `20261227001500`.

The original SQL Editor install order was to verify/reconcile foundation migrations 001–010 and Phase 3/4 migrations 011–014, then run the four staged scripts in `supabase/manual/`. The owner reports marker 015 and supplied structural outputs for markers, object counts, RPC grants, RLS/policies, storage and constraints. Do not rerun installer stages. The Phase 6 scripts have not been run and this workspace did not change hosted records.

The Phase 5 and Phase 6 read-only verifiers check migration markers against objects, public RPC grants, RLS/direct table privileges, policies, bucket privacy, constraints, policy presence and both posting gates. Owner-only readiness and financial flows still require an MFA-complete isolated application test. Keep Phase 5 closed until Phase 3.14/4 acceptance and synthetic Phase 5 tests pass.

## Phase 4 hosted migration workflow

Migration `20261226001400_014_phase4_outside_vanta_staff_wages.sql` depends on Phase 3 objects and markers 011–013. The owner later reported marker 014, the staff/payment-detail tables and readiness/draft/confirmation/salary RPCs present, plus owner-read policies and direct-write denial results. The raw Phase 4 gate value was reported true. These are structural/grant outputs; owner-authenticated booking and wage acceptance and runtime non-owner denial remain unverified.

Do not rerun Phase 4 installer parts while marker 014 and their objects are reported present. Use `supabase/manual/verify_phase4.sql` and the Phase 6 read-only diagnostics for current structural state. Keep Phase 5 posting closed until Phase 3.14/Phase 4 acceptance passes and controlled Phase 5 synthetic workflows are reviewed. SQL Editor cannot impersonate the owner; application-level acceptance needs a separate MFA-complete isolated test session.
# Phase 7 hosted objects (prepared; not applied)

Migration `20261227001600_016_calendar_and_documents.sql` adds business identity and optional approved customer terms to `business_settings`, the append-only `schedule_conflict_acknowledgements` table, immutable `customer_documents` snapshots, owner-only RPCs, and private storage bucket `sla-private-documents`. It replaces the overlap condition inside `public.confirm_booking` only when the exact migration 012 source guard matches. All current schedule overlaps (including same-booking session overlaps) require an owner acknowledgement tied to the overlap hash. A changed schedule invalidates the acknowledgement.

The installer checks Phase 2–5 app markers and objects before creating anything and writes marker 016 only after the components install. No hosted SQL was executed by this workspace. Run the migration only after owner review/authorization, then run `supabase/manual/verify_phase7.sql` read-only. Do not alter the Phase 4 or Phase 5 finance gates.

# Phase 8 migration 017 and budget summary repairs 019-020

Migration 017 adds owner-scoped notifications/preferences/push devices/jobs/delivery records, monthly budgets, allocations, revision snapshots and deduplicated alert history. Direct client writes are revoked; narrowly granted RPCs cover owner actions and service-role worker tasks. The five SQL Editor stages write marker 017 only in the final stage. The owner reports markers 017–019 present and confirms the invalid interval was removed from the hosted function. Follow-up migration `20261227001900_019_fix_monthly_budget_summary.sql` replaces only the summary RPC with `((start_day + interval '1 month')::date - 1)`, preserves existing privileges, checks the definition/grants, writes marker 019, and reloads the PostgREST schema. The next owner-session call failed with SQLSTATE 42702 because category columns `allocated` and `paid` were unqualified against PL/pgSQL variables. Migration `20261227002000_020_fix_budget_summary_aggregation.sql` qualifies these fields with `category_row`, preserves the owner/MFA check and grants, writes marker 020 after verification, and reloads PostgREST. Its guarded manual copy is `supabase/manual/repair_phase8_budget_summary_aggregation.sql`. Do not rerun the 017 installer or 019 repair. `verify_phase8.sql` checks repair markers 019 and 020. See docs/background-jobs.md and docs/phase-8-acceptance.md.

# Phase 9 migration 018 (prepared only)

`20261227001800_018_multi_user_access.sql` adds profile email/contact/metadata and a generated profile code, descriptive role and permission registry fields, role defaults, explicit per-user grant/denial overrides, invitation records and verified worker-to-profile links. It preserves existing profile UUIDs and records. Permission checks read active profile and role status live; owner-only user administration requires `private.active_owner()` and therefore AAL2. The migration adds scoped Admin and Staff dashboard RPCs and read-only Accountant policies. It leaves all existing owner-only mutation RPCs and policies unchanged. `preflight_phase9.sql`, `install_phase9.sql`, and `verify_phase9.sql` are provided for the SQL Editor. The owner reports marker 018 present; runtime role acceptance is pending.
