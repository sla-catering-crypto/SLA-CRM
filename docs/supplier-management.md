# Supplier Management

Supplier profiles are optional. Small one-off purchases may keep a supplier name/mobile snapshot without requiring a permanent profile. Supplier rows include readable code, shop/contact details, category, notes, active state, timestamps and revision. Search, category, due-state and purchase date filters are available; duplicate names/mobile details are suggestions, not a forced merge.

Each purchase remains one row in `public.expenses`. Initial and later settlements are `supplier_payment` rows in the existing `money_movements` ledger and link to that expense. Therefore a ₹10,000 purchase with ₹4,000 paid has ₹10,000 expense recognition, ₹4,000 cash outflow and ₹6,000 supplier due. Later settlement reduces due and funds without adding a second expense.

Payment RPCs lock the expense row, validate the active account and business policy, prevent overpayment, use idempotency keys and reject duplicate bank/UPI references. Corrections are linked reversals. A purchase amount correction requires an audit reason and may not fall below net settlements.

Supplier balances and payment screens require hosted Phase 5 migration 015, owner RLS access and the closed-gate acceptance workflow. No live supplier/payment data was created in this implementation session.
