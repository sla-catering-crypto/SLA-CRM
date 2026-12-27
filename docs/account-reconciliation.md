# Account Reconciliation

Cash and bank accounts share `public.accounts` and the existing ledger. UPI is a linked receiving/payment method against a bank account and has no independent balance. The account balance includes one opening-balance movement, valid inflows, valid outflows and the inverse effect of linked reversals. Paired internal transfers net to zero across all business accounts.

The reconciliation form records account, as-of date, current ledger balance through that date, actual count/statement balance, difference and notes. The RPC locks the account while capturing the snapshot. It does not post a correcting movement. Revising an existing account/date requires a reason and creates a row in `account_reconciliation_revisions` before updating the current observation; an audit log entry is added.

Owner-authenticated reconciliation, concurrent transfer, and account-history tests have not run against hosted Supabase. Read-only object and RLS checks are in `supabase/manual/verify_phase5.sql`.
