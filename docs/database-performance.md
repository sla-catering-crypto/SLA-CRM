# Database Performance Review

## Evidence available

Repository query review found existing indexes for normalized customer mobile, booking/customer history, booking status, session date/status, movement by account/booking/expense/supplier, incurred expenses, expense allocations, notification feed, and document lists. Those indexes are visible in migrations 011–021, not proof of current hosted presence or usage.

Three ordered-list access paths do not have an obvious equivalent index in the repository migrations:

| Query pattern | Candidate index | Source use |
|---|---|---|
| Latest bookings | `(created_at DESC, id DESC)` | Dashboard recent booking list |
| Latest transactions | `(transaction_date DESC, id DESC)` | Payment and transaction history lists |
| Latest bills | `(uploaded_at DESC, id DESC)` | Bill attachment listing |

Migration 022 checks the live catalog for an equivalent valid non-partial B-tree before creating each candidate, so it avoids duplicate definitions under another name. It does not change RLS, permissions, data, or financial records. Index creation can hold write locks, so inspect table sizes and plans first and use an owner-approved low-traffic window.

## Dashboard summary RPC

Migration 023 adds `public.get_dashboard_finance_summary(date,date)`. It is `SECURITY DEFINER` with an empty search path and explicitly checks `private.active_owner()` (active Super Admin and AAL2) on each call. Execution is revoked from `PUBLIC` and `anon`, then granted to `authenticated`; the database check still rejects all users without an active AAL2 owner profile. It returns no customer names or detailed ledger rows.

The RPC is based on migrations 011, 014 and 015. It calls the existing `private.active_owner(boolean)` explicitly with `true`, preserving the owner MFA requirement. The owner supplied a hosted status result showing markers 022 and 023, the RPC present, anon execution denied, authenticated execution granted, the explicit MFA check present, SECURITY DEFINER enabled, and all three performance indexes valid/ready. This is structural verification only; an authenticated invocation and financial parity comparison have not been reported.

The supplied attachment-list `EXPLAIN` selected a sequential scan over an estimated 290 rows. That can be cheaper than using the valid `(uploaded_at DESC, id DESC)` index at this table size; do not force index use based on that plan alone.

## SQL Editor sequence

1. The owner-reported verification already confirms markers 022/023 and their expected structural objects. Do not rerun either installer.
2. If a concise confirmation is needed, run `supabase/manual/performance_status.sql` by itself. The full output is retained in `supabase/manual/performance_verify.sql`.
3. With an isolated authorized owner test identity and synthetic data, compare RPC values to the old read model for zero values, completed sessions, refunds/reversals, incurred expenses, session allocations and outstanding balances. Do not use production business records to fabricate a fixture.

## Rollback

The SQL scripts include an index rollback that drops only the three performance indexes and removes marker 022 in the same explicit transaction. For migration 023, revoke execute and drop only `public.get_dashboard_finance_summary(date,date)`, then delete marker 023, after confirming the dashboard is using the fallback or is reverted. This removes no table rows. Do not edit markers without rolling back the exact corresponding objects.

## Hosted requirements

Only the supplied attachment-list plan and table index listing are available. Full query plans, cardinalities, actual region, `pg_stat_statements` values, and index usage counts remain unavailable. The preflight script is read-only and includes `EXPLAIN` without `ANALYZE`; do not run production `EXPLAIN ANALYZE` without explicit owner review.
